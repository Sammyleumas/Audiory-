import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { deleteBookServerAudio, deleteOriginalDocumentFile } from './api';
import { removeCachedBookAudio } from './offlineStore';
import { removeCachedBookBlocks } from './readingContentService';
import type {
  AdminAuditLogRecord,
  AmbiencePreset,
  AnnotationType,
  AudioJobRecord,
  AudioMode,
  BookChapterRecord,
  BookmarkRecord,
  BookRecord,
  FileFormat,
  HighlightColor,
  ReadingAnnotationRecord,
  ReadingPreferences,
  UserProfile,
  VoiceId,
} from '../types/audiory';

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function clampString(val: string, max: number): string {
  return (val || '').trim().slice(0, max);
}

export async function getOrCreateUserProfile(params: {
  uid: string;
  email: string;
  displayName: string;
  photoUrl?: string;
}): Promise<UserProfile> {
  const ref = doc(db, 'users', params.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const baseProfile = {
      uid: params.uid,
      email: clampString(params.email || 'user@audiory.app', 160),
      displayName: clampString(params.displayName || 'Reader', 100),
      ...(params.photoUrl ? { photoUrl: clampString(params.photoUrl, 500) } : {}),
      theme: 'light' as const,
      defaultVoice: 'Kore' as VoiceId,
      defaultMode: 'natural' as AudioMode,
      defaultSpeed: 1.0,
      defaultNarrationVolume: 1.0,
      defaultAmbienceVolume: 0.22,
      defaultAmbienceEnabled: true,
      copyrightAcknowledged: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, baseProfile);
    const fresh = await getDoc(ref);
    return (fresh.data() || baseProfile) as UserProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${params.uid}`);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      | 'displayName'
      | 'photoUrl'
      | 'theme'
      | 'defaultVoice'
      | 'defaultMode'
      | 'defaultSpeed'
      | 'defaultNarrationVolume'
      | 'defaultAmbienceVolume'
      | 'defaultAmbienceEnabled'
      | 'copyrightAcknowledged'
      | 'readingPreferences'
      | 'notificationPreferences'
    >
  >,
): Promise<void> {
  const ref = doc(db, 'users', uid);
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.displayName !== undefined) payload.displayName = clampString(updates.displayName, 100) || 'Reader';
  if (updates.photoUrl !== undefined) payload.photoUrl = clampString(updates.photoUrl, 500);
  if (updates.theme !== undefined) payload.theme = updates.theme;
  if (updates.defaultVoice !== undefined) payload.defaultVoice = updates.defaultVoice;
  if (updates.defaultMode !== undefined) payload.defaultMode = updates.defaultMode;
  if (updates.defaultSpeed !== undefined) {
    payload.defaultSpeed = Math.max(0.5, Math.min(2.5, Number(updates.defaultSpeed)));
  }
  if (updates.defaultNarrationVolume !== undefined) {
    payload.defaultNarrationVolume = Math.max(0, Math.min(1, Number(updates.defaultNarrationVolume)));
  }
  if (updates.defaultAmbienceVolume !== undefined) {
    payload.defaultAmbienceVolume = Math.max(0, Math.min(1, Number(updates.defaultAmbienceVolume)));
  }
  if (updates.defaultAmbienceEnabled !== undefined) {
    payload.defaultAmbienceEnabled = Boolean(updates.defaultAmbienceEnabled);
  }
  if (updates.copyrightAcknowledged !== undefined) {
    payload.copyrightAcknowledged = Boolean(updates.copyrightAcknowledged);
  }
  if (updates.readingPreferences !== undefined) {
    const rp: ReadingPreferences = updates.readingPreferences;
    payload.readingPreferences = {
      theme: rp.theme,
      fontFamily: rp.fontFamily,
      fontSize: Math.max(14, Math.min(28, Math.round(Number(rp.fontSize) || 18))),
      lineHeight: Math.max(1.35, Math.min(2.2, Math.round(Number(rp.lineHeight || 1.75) * 100) / 100)),
      paragraphSpacing: Math.max(0.5, Math.min(2.0, Math.round(Number(rp.paragraphSpacing || 1.0) * 100) / 100)),
      readingWidth: rp.readingWidth,
      textAlign: rp.textAlign,
    };
  }
  if (updates.notificationPreferences !== undefined) {
    const np = updates.notificationPreferences;
    payload.notificationPreferences = {
      follows: Boolean(np.follows),
      likes: Boolean(np.likes),
      comments: Boolean(np.comments),
      reshares: Boolean(np.reshares),
      publications: Boolean(np.publications),
      newPosts: Boolean(np.newPosts),
    };
  }

  try {
    await updateDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function listUserBooks(uid: string): Promise<BookRecord[]> {
  try {
    const q = query(collection(db, 'books'), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BookRecord, 'id'>) }));
    return items.sort((a, b) => {
      const aTime = a.createdAt?.toMillis?.() || 0;
      const bTime = b.createdAt?.toMillis?.() || 0;
      return bTime - aTime;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'books');
  }
}

export async function createProcessingBookRecord(params: {
  ownerId: string;
  title: string;
  author: string;
  originalFilename: string;
  fileType: FileFormat;
  fileSizeBytes: number;
  coverUrl: string;
  voiceName: VoiceId;
  audioMode: AudioMode;
}): Promise<string> {
  const bookId = makeSafeId('book');
  const ref = doc(db, 'books', bookId);
  try {
    await setDoc(ref, {
      ownerId: params.ownerId,
      title: clampString(params.title || 'Processing Book', 200),
      author: clampString(params.author || 'Identifying author...', 150),
      originalFilename: clampString(params.originalFilename, 260),
      fileType: params.fileType,
      fileSizeBytes: Math.max(0, Math.min(52428800, params.fileSizeBytes)),
      category: 'General',
      description: '',
      language: 'English',
      coverUrl: clampString(params.coverUrl, 500),
      processingStatus: 'processing',
      audioStatus: 'none',
      errorMessage: '',
      audioMode: params.audioMode,
      voiceName: params.voiceName,
      ambiencePreset: params.audioMode === 'immersive' ? 'warm-library' : 'none',
      chapterCount: 0,
      hasChapters: false,
      totalWordCount: 0,
      estimatedDurationSec: 0,
      actualDurationSec: 0,
      isLiked: false,
      isFinished: false,
      currentChapterIndex: 0,
      currentPositionSec: 0,
      progressPercent: 0,
      lastPlayedAtMs: 0,
      isSample: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return bookId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `books/${bookId}`);
  }
}

export async function finalizeBookExtraction(params: {
  bookId: string;
  ownerId: string;
  title: string;
  author: string;
  category: string;
  description: string;
  coverUrl: string;
  ambiencePreset: AmbiencePreset;
  hasChapters: boolean;
  originalFileId?: string;
  originalFileExt?: FileFormat;
  totalPages?: number;
  chapters: Array<{
    index: number;
    title: string;
    contentText: string;
    wordCount: number;
    estimatedDurationSec: number;
  }>;
}): Promise<void> {
  const bookRef = doc(db, 'books', params.bookId);
  const totalWordCount = params.chapters.reduce((acc, ch) => acc + ch.wordCount, 0);
  const estimatedDurationSec = params.chapters.reduce((acc, ch) => acc + ch.estimatedDurationSec, 0);

  try {
    // Delete any previous chapters if retrying
    const existingSnap = await getDocs(
      query(collection(db, 'books', params.bookId, 'chapters'), where('ownerId', '==', params.ownerId), limit(100)),
    );
    if (!existingSnap.empty) {
      const delBatch = writeBatch(db);
      existingSnap.docs.forEach((d) => delBatch.delete(d.ref));
      await delBatch.commit();
    }

    // Write chapters in safe batches (Firestore max 500 ops/batch)
    const slice = params.chapters.slice(0, 60);
    for (let i = 0; i < slice.length; i += 20) {
      const batch = writeBatch(db);
      slice.slice(i, i + 20).forEach((ch) => {
        const chId = `ch_${String(ch.index).padStart(3, '0')}`;
        const chRef = doc(db, 'books', params.bookId, 'chapters', chId);
        batch.set(chRef, {
          ownerId: params.ownerId,
          bookId: params.bookId,
          index: ch.index,
          title: clampString(ch.title || `Chapter ${ch.index + 1}`, 200),
          contentText: (ch.contentText || '').slice(0, 175000),
          wordCount: Math.max(0, ch.wordCount),
          estimatedDurationSec: Math.max(1, ch.estimatedDurationSec),
          actualDurationSec: 0,
          audioStatus: 'none',
          audioReady: false,
          audioSizeBytes: 0,
          errorMessage: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
    }

    const updatePayload: Record<string, unknown> = {
      title: clampString(params.title || 'Untitled Book', 200),
      author: clampString(params.author || 'Unknown Author', 150),
      category: clampString(params.category || 'General', 60),
      description: clampString(params.description || '', 1500),
      coverUrl: clampString(params.coverUrl || '', 500),
      processingStatus: 'ready',
      hasReadingContent: slice.length > 0,
      readingStatus: slice.length > 0 ? 'ready' : 'none',
      hasOriginalFile: Boolean(params.originalFileId && params.originalFileExt),
      errorMessage: '',
      chapterCount: slice.length,
      hasChapters: params.hasChapters,
      totalWordCount,
      estimatedDurationSec,
      updatedAt: serverTimestamp(),
    };
    if (params.originalFileId) updatePayload.originalFileId = clampString(params.originalFileId, 128);
    if (params.originalFileExt) updatePayload.originalFileExt = params.originalFileExt;
    if (typeof params.totalPages === 'number' && params.totalPages > 0) {
      updatePayload.totalPages = Math.floor(params.totalPages);
    }

    await updateDoc(bookRef, updatePayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `books/${params.bookId}`);
  }
}

export async function markBookProcessingError(bookId: string, errorMessage: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'books', bookId), {
      processingStatus: 'error',
      errorMessage: clampString(errorMessage, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `books/${bookId}`);
  }
}

export async function updateBookMetadata(
  bookId: string,
  updates: {
    title: string;
    author: string;
    category: string;
    description: string;
    coverUrl: string;
  },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'books', bookId), {
      title: clampString(updates.title || 'Untitled Book', 200),
      author: clampString(updates.author || 'Unknown Author', 150),
      category: clampString(updates.category || 'General', 60),
      description: clampString(updates.description || '', 1500),
      coverUrl: clampString(updates.coverUrl || '', 500),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `books/${bookId}`);
  }
}

export async function updateBookChapterTitle(bookId: string, chapterId: string, title: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'books', bookId, 'chapters', chapterId), {
      title: clampString(title || 'Chapter', 200),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `books/${bookId}/chapters/${chapterId}`);
  }
}

export async function updateBookAudioConfig(
  bookId: string,
  updates: {
    audioStatus?: BookRecord['audioStatus'];
    audioMode?: AudioMode;
    voiceName?: VoiceId;
    ambiencePreset?: AmbiencePreset;
    customAmbienceId?: string;
    customAmbienceName?: string;
    actualDurationSec?: number;
    errorMessage?: string;
  },
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.audioStatus !== undefined) payload.audioStatus = updates.audioStatus;
  if (updates.audioMode !== undefined) payload.audioMode = updates.audioMode;
  if (updates.voiceName !== undefined) payload.voiceName = updates.voiceName;
  if (updates.ambiencePreset !== undefined) payload.ambiencePreset = updates.ambiencePreset;
  if (updates.customAmbienceId !== undefined) {
    payload.customAmbienceId = clampString(updates.customAmbienceId, 128);
  }
  if (updates.customAmbienceName !== undefined) {
    payload.customAmbienceName = clampString(updates.customAmbienceName, 160);
  }
  if (updates.actualDurationSec !== undefined) payload.actualDurationSec = Math.max(0, updates.actualDurationSec);
  if (updates.errorMessage !== undefined) payload.errorMessage = clampString(updates.errorMessage, 500);

  try {
    await updateDoc(doc(db, 'books', bookId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `books/${bookId}`);
  }
}

export async function updateBookPlaybackState(
  bookId: string,
  updates: {
    isLiked?: boolean;
    isFinished?: boolean;
    currentChapterIndex?: number;
    currentPositionSec?: number;
    progressPercent?: number;
    lastPlayedAtMs?: number;
  },
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.isLiked !== undefined) payload.isLiked = Boolean(updates.isLiked);
  if (updates.isFinished !== undefined) payload.isFinished = Boolean(updates.isFinished);
  if (updates.currentChapterIndex !== undefined) {
    payload.currentChapterIndex = Math.max(0, Math.floor(updates.currentChapterIndex));
  }
  if (updates.currentPositionSec !== undefined) {
    payload.currentPositionSec = Math.max(0, Math.round(updates.currentPositionSec * 10) / 10);
  }
  if (updates.progressPercent !== undefined) {
    payload.progressPercent = Math.max(0, Math.min(100, Math.round(updates.progressPercent)));
  }
  if (updates.lastPlayedAtMs !== undefined) {
    payload.lastPlayedAtMs = Math.max(0, Math.floor(updates.lastPlayedAtMs));
  }

  try {
    await updateDoc(doc(db, 'books', bookId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `books/${bookId}`);
  }
}

export async function updateBookReadingState(
  bookId: string,
  updates: {
    readingChapterIndex?: number;
    readingBlockIndex?: number;
    readingProgressPercent?: number;
    readingFinished?: boolean;
    lastReadAtMs?: number;
    totalReadingTimeSec?: number;
    isLiked?: boolean;
  },
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.readingChapterIndex !== undefined) {
    payload.readingChapterIndex = Math.max(0, Math.floor(updates.readingChapterIndex));
  }
  if (updates.readingBlockIndex !== undefined) {
    payload.readingBlockIndex = Math.max(0, Math.floor(updates.readingBlockIndex));
  }
  if (updates.readingProgressPercent !== undefined) {
    payload.readingProgressPercent = Math.max(0, Math.min(100, Math.round(updates.readingProgressPercent)));
  }
  if (updates.readingFinished !== undefined) {
    payload.readingFinished = Boolean(updates.readingFinished);
  }
  if (updates.lastReadAtMs !== undefined) {
    payload.lastReadAtMs = Math.max(0, Math.floor(updates.lastReadAtMs));
  }
  if (updates.totalReadingTimeSec !== undefined) {
    payload.totalReadingTimeSec = Math.max(0, Math.floor(updates.totalReadingTimeSec));
  }
  if (updates.isLiked !== undefined) {
    payload.isLiked = Boolean(updates.isLiked);
  }

  try {
    await updateDoc(doc(db, 'books', bookId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `books/${bookId}`);
  }
}

export async function listBookChapters(uid: string, bookId: string): Promise<BookChapterRecord[]> {
  try {
    const q = query(
      collection(db, 'books', bookId, 'chapters'),
      where('ownerId', '==', uid),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<BookChapterRecord, 'id'>) }))
      .sort((a, b) => a.index - b.index);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `books/${bookId}/chapters`);
  }
}

export async function updateChapterAudioState(
  bookId: string,
  chapterId: string,
  updates: {
    audioStatus: BookChapterRecord['audioStatus'];
    audioReady: boolean;
    audioSizeBytes: number;
    actualDurationSec: number;
    errorMessage: string;
  },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'books', bookId, 'chapters', chapterId), {
      audioStatus: updates.audioStatus,
      audioReady: updates.audioReady,
      audioSizeBytes: Math.max(0, updates.audioSizeBytes),
      actualDurationSec: Math.max(0, updates.actualDurationSec),
      errorMessage: clampString(updates.errorMessage, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `books/${bookId}/chapters/${chapterId}`);
  }
}

export async function listBookBookmarks(uid: string, bookId: string): Promise<BookmarkRecord[]> {
  try {
    const q = query(
      collection(db, 'books', bookId, 'bookmarks'),
      where('ownerId', '==', uid),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<BookmarkRecord, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `books/${bookId}/bookmarks`);
  }
}

export async function createBookmark(params: {
  ownerId: string;
  bookId: string;
  chapterId: string;
  chapterIndex: number;
  chapterTitle: string;
  positionSec: number;
  note: string;
}): Promise<string> {
  const bookmarkId = makeSafeId('bm');
  try {
    await setDoc(doc(db, 'books', params.bookId, 'bookmarks', bookmarkId), {
      ownerId: params.ownerId,
      bookId: params.bookId,
      chapterId: params.chapterId,
      chapterIndex: Math.max(0, Math.floor(params.chapterIndex)),
      chapterTitle: clampString(params.chapterTitle, 200),
      positionSec: Math.max(0, Math.round(params.positionSec)),
      note: clampString(params.note, 400),
      createdAt: serverTimestamp(),
    });
    return bookmarkId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `books/${params.bookId}/bookmarks/${bookmarkId}`);
  }
}

export async function updateBookmarkNote(
  bookId: string,
  bookmarkId: string,
  note: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'books', bookId, 'bookmarks', bookmarkId), {
      note: clampString(note, 400),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `books/${bookId}/bookmarks/${bookmarkId}`);
  }
}

export async function deleteBookmark(bookId: string, bookmarkId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'books', bookId, 'bookmarks', bookmarkId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `books/${bookId}/bookmarks/${bookmarkId}`);
  }
}

export async function listBookAnnotations(
  uid: string,
  bookId: string,
): Promise<ReadingAnnotationRecord[]> {
  try {
    const q = query(
      collection(db, 'books', bookId, 'annotations'),
      where('ownerId', '==', uid),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ReadingAnnotationRecord, 'id'>) }))
      .sort((a, b) => {
        if (a.chapterIndex !== b.chapterIndex) return a.chapterIndex - b.chapterIndex;
        if (a.blockIndex !== b.blockIndex) return a.blockIndex - b.blockIndex;
        return a.startOffset - b.startOffset;
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `books/${bookId}/annotations`);
  }
}

export async function createReadingAnnotation(params: {
  ownerId: string;
  bookId: string;
  chapterId: string;
  chapterIndex: number;
  chapterTitle: string;
  blockIndex: number;
  startOffset: number;
  endOffset: number;
  type: AnnotationType;
  color: HighlightColor;
  selectedText: string;
  note: string;
}): Promise<string> {
  const annotationId = makeSafeId('ann');
  try {
    await setDoc(doc(db, 'books', params.bookId, 'annotations', annotationId), {
      ownerId: params.ownerId,
      bookId: params.bookId,
      chapterId: params.chapterId,
      chapterIndex: Math.max(0, Math.floor(params.chapterIndex)),
      chapterTitle: clampString(params.chapterTitle, 200),
      blockIndex: Math.max(0, Math.floor(params.blockIndex)),
      startOffset: Math.max(0, Math.floor(params.startOffset)),
      endOffset: Math.max(0, Math.floor(params.endOffset)),
      type: params.type,
      color: params.color,
      selectedText: clampString(params.selectedText, 1000),
      note: clampString(params.note, 1200),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return annotationId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `books/${params.bookId}/annotations/${annotationId}`);
  }
}

export async function updateReadingAnnotation(
  bookId: string,
  annotationId: string,
  updates: { color?: HighlightColor; note?: string },
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.color !== undefined) payload.color = updates.color;
  if (updates.note !== undefined) payload.note = clampString(updates.note, 1200);
  try {
    await updateDoc(doc(db, 'books', bookId, 'annotations', annotationId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `books/${bookId}/annotations/${annotationId}`);
  }
}

export async function deleteReadingAnnotation(bookId: string, annotationId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'books', bookId, 'annotations', annotationId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `books/${bookId}/annotations/${annotationId}`);
  }
}

export async function createAudioJob(params: {
  ownerId: string;
  bookId: string;
  bookTitle: string;
  audioMode: AudioMode;
  voiceName: VoiceId;
  ambiencePreset: AmbiencePreset;
  totalChapters: number;
  totalChunks: number;
}): Promise<string> {
  const jobId = makeSafeId('job');
  try {
    await setDoc(doc(db, 'audioJobs', jobId), {
      ownerId: params.ownerId,
      bookId: params.bookId,
      bookTitle: clampString(params.bookTitle, 200),
      audioMode: params.audioMode,
      voiceName: params.voiceName,
      ambiencePreset: params.ambiencePreset,
      status: 'running',
      totalChapters: Math.max(0, params.totalChapters),
      completedChapters: 0,
      totalChunks: Math.max(0, params.totalChunks),
      completedChunks: 0,
      currentStep: 'Preparing narration queue...',
      errorMessage: '',
      retryCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return jobId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `audioJobs/${jobId}`);
  }
}

export async function updateAudioJob(
  jobId: string,
  updates: {
    status?: AudioJobRecord['status'];
    completedChapters?: number;
    completedChunks?: number;
    currentStep?: string;
    errorMessage?: string;
    retryCount?: number;
  },
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.completedChapters !== undefined) payload.completedChapters = updates.completedChapters;
  if (updates.completedChunks !== undefined) payload.completedChunks = updates.completedChunks;
  if (updates.currentStep !== undefined) payload.currentStep = clampString(updates.currentStep, 200);
  if (updates.errorMessage !== undefined) payload.errorMessage = clampString(updates.errorMessage, 500);
  if (updates.retryCount !== undefined) payload.retryCount = Math.min(10, updates.retryCount);

  try {
    await updateDoc(doc(db, 'audioJobs', jobId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `audioJobs/${jobId}`);
  }
}

export async function listUserAudioJobs(uid: string): Promise<AudioJobRecord[]> {
  try {
    const q = query(collection(db, 'audioJobs'), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<AudioJobRecord, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'audioJobs');
  }
}

export async function deleteBookAudioOnly(uid: string, bookId: string): Promise<void> {
  try {
    const chaptersSnap = await getDocs(
      query(collection(db, 'books', bookId, 'chapters'), where('ownerId', '==', uid), limit(100)),
    );
    const jobsSnap = await getDocs(
      query(collection(db, 'audioJobs'), where('ownerId', '==', uid), where('bookId', '==', bookId), limit(50)),
    );

    const batch = writeBatch(db);
    chaptersSnap.docs.forEach((d) => {
      batch.update(d.ref, {
        audioStatus: 'none',
        audioReady: false,
        audioSizeBytes: 0,
        actualDurationSec: 0,
        errorMessage: '',
        updatedAt: serverTimestamp(),
      });
    });
    jobsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.update(doc(db, 'books', bookId), {
      audioStatus: 'none',
      actualDurationSec: 0,
      currentChapterIndex: 0,
      currentPositionSec: 0,
      progressPercent: 0,
      isFinished: false,
      lastPlayedAtMs: 0,
      errorMessage: '',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    await Promise.all([
      deleteBookServerAudio(bookId),
      removeCachedBookAudio(bookId),
    ]);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `books/${bookId}`);
  }
}

export async function deleteBookReadingContentOnly(
  uid: string,
  bookId: string,
  originalFileId?: string,
  originalFileExt?: string,
): Promise<void> {
  try {
    const annotationsSnap = await getDocs(
      query(collection(db, 'books', bookId, 'annotations'), where('ownerId', '==', uid), limit(200)),
    );
    const batch = writeBatch(db);
    annotationsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.update(doc(db, 'books', bookId), {
      hasReadingContent: false,
      readingStatus: 'none',
      readingChapterIndex: 0,
      readingBlockIndex: 0,
      readingProgressPercent: 0,
      readingFinished: false,
      lastReadAtMs: 0,
      hasOriginalFile: false,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    await removeCachedBookBlocks(bookId);
    if (originalFileId && originalFileExt) {
      await deleteOriginalDocumentFile(originalFileId, originalFileExt);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `books/${bookId}`);
  }
}

export async function deleteBookCompletely(
  uid: string,
  bookId: string,
  originalFileId?: string,
  originalFileExt?: string,
): Promise<void> {
  try {
    const chaptersSnap = await getDocs(
      query(collection(db, 'books', bookId, 'chapters'), where('ownerId', '==', uid), limit(100)),
    );
    const bookmarksSnap = await getDocs(
      query(collection(db, 'books', bookId, 'bookmarks'), where('ownerId', '==', uid), limit(100)),
    );
    const annotationsSnap = await getDocs(
      query(collection(db, 'books', bookId, 'annotations'), where('ownerId', '==', uid), limit(200)),
    );
    const jobsSnap = await getDocs(
      query(collection(db, 'audioJobs'), where('ownerId', '==', uid), where('bookId', '==', bookId), limit(50)),
    );

    const batch = writeBatch(db);
    chaptersSnap.docs.forEach((d) => batch.delete(d.ref));
    bookmarksSnap.docs.forEach((d) => batch.delete(d.ref));
    annotationsSnap.docs.forEach((d) => batch.delete(d.ref));
    jobsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'books', bookId));
    await batch.commit();

    const cleanup: Promise<unknown>[] = [
      deleteBookServerAudio(bookId),
      removeCachedBookAudio(bookId),
      removeCachedBookBlocks(bookId),
    ];
    if (originalFileId && originalFileExt) {
      cleanup.push(deleteOriginalDocumentFile(originalFileId, originalFileExt));
    }
    await Promise.all(cleanup);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `books/${bookId}`);
  }
}

// Admin queries (protected by Firestore isAdmin() rule)
export async function adminListAllUsers(): Promise<UserProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(50)));
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function adminListAllJobs(): Promise<AudioJobRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'audioJobs'), limit(50)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<AudioJobRecord, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'audioJobs');
  }
}

export async function adminListAllBooks(): Promise<BookRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'books'), limit(50)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BookRecord, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'books');
  }
}

export async function writeAdminAuditLog(params: {
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: AdminAuditLogRecord['targetType'];
  targetId: string;
  detail: string;
}): Promise<void> {
  const logId = makeSafeId('audit');
  try {
    await setDoc(doc(db, 'adminAuditLogs', logId), {
      actorUid: params.actorUid,
      actorEmail: clampString(params.actorEmail, 160),
      action: clampString(params.action, 80),
      targetType: params.targetType,
      targetId: clampString(params.targetId, 128),
      detail: clampString(params.detail, 400),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `adminAuditLogs/${logId}`);
  }
}

export async function listAdminAuditLogs(): Promise<AdminAuditLogRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'adminAuditLogs'), limit(100)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<AdminAuditLogRecord, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'adminAuditLogs');
  }
}

export async function adminSetUserDisabled(params: {
  actorUid: string;
  actorEmail: string;
  targetUid: string;
  targetEmail: string;
  isDisabled: boolean;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', params.targetUid), {
      isDisabled: params.isDisabled,
      updatedAt: serverTimestamp(),
    });
    await writeAdminAuditLog({
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: params.isDisabled ? 'user.disabled' : 'user.enabled',
      targetType: 'user',
      targetId: params.targetUid,
      detail: `${params.isDisabled ? 'Disabled' : 'Re-enabled'} account ${params.targetEmail}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${params.targetUid}`);
  }
}

export async function adminResetJobForRetry(params: {
  actorUid: string;
  actorEmail: string;
  jobId: string;
}): Promise<void> {
  const ref = doc(db, 'audioJobs', params.jobId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      throw new Error('Job record not found.');
    }
    const data = snap.data() as AudioJobRecord;
    if (data.status !== 'failed') {
      throw new Error('Only failed jobs can be reset for retry.');
    }
    const nextRetry = Math.min(10, (data.retryCount || 0) + 1);
    await updateDoc(ref, {
      status: 'queued',
      currentStep: 'Queued for retry by administrator',
      errorMessage: '',
      retryCount: nextRetry,
      updatedAt: serverTimestamp(),
    });
    await writeAdminAuditLog({
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'job.reset_for_retry',
      targetType: 'job',
      targetId: params.jobId,
      detail: `Reset failed job for "${data.bookTitle}" (retry #${nextRetry})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `audioJobs/${params.jobId}`);
  }
}
