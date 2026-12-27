import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Heart,
  Headphones,
  Clock,
  Globe,
  BookOpen,
  Edit3,
  Trash2,
  Download,
  Wand2,
  Check,
  X,
  Play,
  AlertCircle,
  Bookmark,
  WifiOff,
  Loader2,
  CheckCircle2,
  ImagePlus,
  FileDown,
  Highlighter,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useSubscription } from '../contexts/SubscriptionContext';
import { BookCover } from '../components/BookCover';
import { ChapterListSkeleton } from '../components/PageSkeleton';
import {
  ApiError,
  downloadFullAudiobook,
  signChapterAudioUrl,
  signOriginalDocumentUrl,
  uploadCoverImage,
} from '../services/api';
import {
  deleteBookmark,
  deleteReadingAnnotation,
  listBookAnnotations,
  listBookBookmarks,
  updateBookmarkNote,
} from '../services/libraryService';
import {
  downloadBookForOffline,
  getCachedChapterIdsForBook,
  removeCachedBookAudio,
} from '../services/offlineStore';
import { estimateReadingTimeSec, formatReadingTimeCompact } from '../services/readingContentService';
import {
  AMBIENCE_LABELS,
  COVER_PRESETS,
  formatBytes,
  formatDuration,
  formatDurationHuman,
  type BookChapterRecord,
  type BookmarkRecord,
  type BookRecord,
  type ReadingAnnotationRecord,
} from '../types/audiory';

interface BookDetailPageProps {
  book: BookRecord;
  chapters: BookChapterRecord[];
  loadingChapters: boolean;
  onBack: () => void;
  onRead: (chapterIndex?: number, blockIndex?: number) => void;
  onListen: (chapterIndex?: number, positionSec?: number) => void;
  onOpenGenerate: () => void;
  onToggleLike: () => void;
  onSaveMeta: (updates: {
    title: string;
    author: string;
    category: string;
    description: string;
    coverUrl: string;
  }) => Promise<void>;
  onRenameChapter: (chapterId: string, title: string) => Promise<void>;
  onDeleteAudioOnly: () => Promise<void>;
  onDeleteReadingOnly: () => Promise<void>;
  onDelete: () => void;
}

export const BookDetailPage: React.FC<BookDetailPageProps> = ({
  book,
  chapters,
  loadingChapters,
  onBack,
  onRead,
  onListen,
  onOpenGenerate,
  onToggleLike,
  onSaveMeta,
  onRenameChapter,
  onDeleteAudioOnly,
  onDeleteReadingOnly,
  onDelete,
}) => {
  const { user } = useAuth();
  const { refreshSubscription } = useSubscription();
  const [expandedDesc, setExpandedDesc] = useState(false);
  const [editingMeta, setEditingMeta] = useState(false);
  const [draftTitle, setDraftTitle] = useState(book.title);
  const [draftAuthor, setDraftAuthor] = useState(book.author);
  const [draftCategory, setDraftCategory] = useState(book.category);
  const [draftDesc, setDraftDesc] = useState(book.description);
  const [draftCover, setDraftCover] = useState(book.coverUrl);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [coverError, setCoverError] = useState('');
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const [savingMeta, setSavingMeta] = useState(false);
  const [editingChId, setEditingChId] = useState<string | null>(null);
  const [editingChTitle, setEditingChTitle] = useState('');
  const [confirmDeleteMode, setConfirmDeleteMode] = useState<null | 'choose' | 'audio' | 'reading' | 'book'>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Offline download state
  const [cachedIds, setCachedIds] = useState<Set<string>>(new Set());
  const [offlineBusy, setOfflineBusy] = useState(false);
  const [offlineProgress, setOfflineProgress] = useState<{ done: number; total: number; label: string } | null>(null);
  const [offlineNotice, setOfflineNotice] = useState('');
  const [downloadingFull, setDownloadingFull] = useState(false);
  const [downloadingOriginal, setDownloadingOriginal] = useState(false);

  // Bookmarks & reading annotations state
  const [bookmarks, setBookmarks] = useState<BookmarkRecord[]>([]);
  const [annotations, setAnnotations] = useState<ReadingAnnotationRecord[]>([]);
  const [editingBmId, setEditingBmId] = useState<string | null>(null);
  const [editingBmNote, setEditingBmNote] = useState('');

  const hasReadingContent =
    book.hasReadingContent !== false &&
    book.readingStatus !== 'none' &&
    chapters.some((c) => Boolean(c.contentText && c.contentText.trim()));
  const isAudioReady = book.audioStatus === 'ready' && chapters.some((c) => c.audioReady);
  const readyChapters = chapters.filter((c) => c.audioReady);
  const readyChaptersCount = readyChapters.length;
  const cachedReadyCount = readyChapters.filter((c) => cachedIds.has(c.id)).length;
  const isFullySavedOffline = readyChaptersCount > 0 && cachedReadyCount >= readyChaptersCount;
  const savedBytesEstimate = readyChapters
    .filter((c) => cachedIds.has(c.id))
    .reduce((sum, c) => sum + (c.audioSizeBytes || 0), 0);

  useEffect(() => {
    getCachedChapterIdsForBook(book.id).then(setCachedIds).catch(() => undefined);
  }, [book.id, chapters.length]);

  useEffect(() => {
    if (!user) return;
    listBookBookmarks(user.uid, book.id).then(setBookmarks).catch(() => undefined);
    listBookAnnotations(user.uid, book.id).then(setAnnotations).catch(() => undefined);
  }, [user, book.id]);

  const readingStatusLabel = !hasReadingContent
    ? 'Reading text removed'
    : book.readingFinished
    ? 'Finished reading'
    : (book.readingProgressPercent || 0) > 0
    ? `Reading (${Math.round(book.readingProgressPercent || 0)}%)`
    : 'Ready to read';

  const listeningStatus = !isAudioReady
    ? book.audioStatus === 'error'
      ? 'Needs retry'
      : 'Not narrated yet'
    : book.isFinished
    ? 'Finished listening'
    : book.progressPercent > 0 || book.currentPositionSec > 5
    ? `Listening (${Math.round(book.progressPercent || 0)}%)`
    : 'Ready to listen';

  const handleCoverUpload = async (file: File) => {
    setCoverError('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setCoverError('Please choose a PNG, JPEG, or WebP image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setCoverError('Cover image must be 5 MB or smaller.');
      return;
    }
    setUploadingCover(true);
    try {
      const res = await uploadCoverImage(file);
      setDraftCover(res.coverUrl);
    } catch (err) {
      setCoverError(err instanceof Error ? err.message : 'Cover upload failed.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSaveMeta = async () => {
    setSavingMeta(true);
    try {
      await onSaveMeta({
        title: draftTitle.trim() || book.title,
        author: draftAuthor.trim() || book.author,
        category: draftCategory.trim() || book.category,
        description: draftDesc.trim(),
        coverUrl: draftCover,
      });
      setEditingMeta(false);
    } finally {
      setSavingMeta(false);
    }
  };

  const handleSaveOffline = async () => {
    setOfflineBusy(true);
    setOfflineNotice('');
    try {
      const result = await downloadBookForOffline(book, chapters, (done, total, title) => {
        setOfflineProgress({ done, total, label: title });
      });
      const updatedIds = await getCachedChapterIdsForBook(book.id);
      setCachedIds(updatedIds);
      setOfflineNotice(`Saved ${result.downloadedCount} chapter(s) (${formatBytes(result.totalBytes)}) for offline listening.`);
    } catch (err) {
      setOfflineNotice(err instanceof Error ? err.message : 'Unable to save audio for offline listening.');
    } finally {
      setOfflineBusy(false);
      setOfflineProgress(null);
    }
  };

  const handleRemoveOffline = async () => {
    setOfflineBusy(true);
    setOfflineNotice('');
    try {
      await removeCachedBookAudio(book.id);
      setCachedIds(new Set());
      setOfflineNotice('Local offline copy removed. Your book remains safe in your cloud library.');
    } finally {
      setOfflineBusy(false);
    }
  };

  const handleDownloadFull = async () => {
    if (readyChapters.length === 0) return;
    setDownloadingFull(true);
    setOfflineNotice('');
    try {
      const blob = await downloadFullAudiobook(
        book.id,
        book.title,
        readyChapters.map((c) => c.id),
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${book.title.replace(/[^a-z0-9]/gi, '_')}.wav`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'SUBSCRIPTION_REQUIRED') {
        refreshSubscription().catch(() => undefined);
      }
      setOfflineNotice(err instanceof Error ? err.message : 'Could not download complete audiobook.');
    } finally {
      setDownloadingFull(false);
    }
  };

  const handleDownloadChapter = async (ch: BookChapterRecord) => {
    try {
      const url = await signChapterAudioUrl(book.id, ch.id);
      const a = document.createElement('a');
      a.href = `${url}&download=1`;
      a.download = `${book.title.replace(/[^a-z0-9]/gi, '_')}-${ch.title.replace(/[^a-z0-9]/gi, '_')}.wav`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      setOfflineNotice('Download unavailable while offline.');
    }
  };

  const handleSaveBookmarkNote = async (bmId: string) => {
    const cleaned = editingBmNote.trim();
    if (!cleaned) return;
    await updateBookmarkNote(book.id, bmId, cleaned);
    setBookmarks((prev) => prev.map((b) => (b.id === bmId ? { ...b, note: cleaned } : b)));
    setEditingBmId(null);
    setEditingBmNote('');
  };

  const handleDeleteBookmark = async (bmId: string) => {
    await deleteBookmark(book.id, bmId);
    setBookmarks((prev) => prev.filter((b) => b.id !== bmId));
  };

  const handleDeleteAnnotation = async (annId: string) => {
    await deleteReadingAnnotation(book.id, annId);
    setAnnotations((prev) => prev.filter((a) => a.id !== annId));
  };

  const handleDownloadOriginal = async () => {
    if (!book.originalFileId || !book.originalFileExt) return;
    setDownloadingOriginal(true);
    setOfflineNotice('');
    try {
      const url = await signOriginalDocumentUrl(
        book.originalFileId,
        book.originalFileExt,
        book.originalFilename,
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = book.originalFilename || `${book.title}.${book.originalFileExt}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      setOfflineNotice(
        err instanceof Error ? err.message : 'Original file download is currently unavailable.',
      );
    } finally {
      setDownloadingOriginal(false);
    }
  };

  const desc = book.description || 'No description added yet. You can edit this book’s details anytime.';
  const isLongDesc = desc.length > 180;

  return (
    <div className="max-w-3xl mx-auto pb-8">
      {/* Top Action Bar matching reference screen 2 */}
      <div className="flex items-center justify-between mb-6">
        <button
          onClick={onBack}
          className="w-11 h-11 rounded-full flex items-center justify-center text-[#1E1B18] dark:text-[#F5F0EA] hover:bg-[#EFE8DE] dark:hover:bg-[#24201C] transition-colors cursor-pointer"
          aria-label="Back to library"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5">
          <button
            onClick={onToggleLike}
            aria-label={book.isLiked ? 'Remove from liked' : 'Like book'}
            className={`w-11 h-11 rounded-full flex items-center justify-center transition-all cursor-pointer shadow-sm ${
              book.isLiked
                ? 'bg-[#DC624C] text-white'
                : 'bg-white dark:bg-[#24201C] text-[#6F675E] dark:text-[#A89F95] hover:text-[#DC624C]'
            }`}
          >
            <Heart className={`w-5 h-5 ${book.isLiked ? 'fill-current' : ''}`} />
          </button>

          {isAudioReady && (
            <button
              onClick={handleDownloadFull}
              disabled={downloadingFull}
              aria-label="Download full audiobook"
              title="Download full audiobook (WAV)"
              className="w-11 h-11 rounded-full bg-white dark:bg-[#24201C] text-[#6F675E] dark:text-[#A89F95] hover:text-[#1E1B18] dark:hover:text-[#F5F0EA] flex items-center justify-center shadow-sm transition-colors cursor-pointer disabled:opacity-60"
            >
              {downloadingFull ? <Loader2 className="w-5 h-5 animate-spin" /> : <Download className="w-5 h-5" />}
            </button>
          )}
        </div>
      </div>

      {/* Overlapping Cover + White Rounded Surface Card matching reference screen 2 */}
      <div className="relative pt-16 sm:pt-20">
        <div className="relative z-10 flex justify-center -mb-24 sm:-mb-28">
          <BookCover
            src={book.coverUrl}
            title={book.title}
            className="w-44 h-60 sm:w-52 sm:h-72"
            roundedClass="rounded-[24px]"
          />
        </div>

        <div className="bg-white dark:bg-[#1E1B18] rounded-[32px] pt-30 sm:pt-36 px-6 sm:px-10 pb-8 shadow-[0_14px_40px_-20px_rgba(30,27,24,0.16)]">
          {/* Title & Author */}
          <div className="text-center max-w-lg mx-auto">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA] leading-tight">
              {book.title}
            </h1>
            <p className="text-sm sm:text-base text-[#6F675E] dark:text-[#A89F95] mt-2">
              {book.author}
            </p>

            {/* Reference metadata strip */}
            <div className="mt-5 inline-flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 px-5 py-2.5 rounded-full bg-[#F5EFE7] dark:bg-[#28231E] text-xs font-medium text-[#6F675E] dark:text-[#C0B7AD]">
              <span className="inline-flex items-center gap-1.5">
                <Headphones className="w-3.5 h-3.5 text-[#DC624C] dark:text-[#F07F68]" />
                {book.fileType.toUpperCase()} Book
              </span>
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Clock className="w-3.5 h-3.5 text-[#DC624C] dark:text-[#F07F68]" />
                {formatDurationHuman(book.actualDurationSec || book.estimatedDurationSec)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-[#DC624C] dark:text-[#F07F68]" />
                {book.language}
              </span>
            </div>
          </div>

          {/* Description */}
          <div className="mt-7 max-w-xl mx-auto">
            <p className="text-sm text-[#4A443E] dark:text-[#CFC6BC] leading-relaxed">
              {expandedDesc || !isLongDesc ? desc : `${desc.slice(0, 180)}...`}{' '}
              {isLongDesc && (
                <button
                  onClick={() => setExpandedDesc(!expandedDesc)}
                  className="text-[#DC624C] dark:text-[#F07F68] font-medium hover:underline cursor-pointer"
                >
                  {expandedDesc ? 'Less' : 'More'}
                </button>
              )}
            </p>
          </div>

          {/* Details Key-Value List */}
          <dl className="mt-7 pt-6 border-t border-[#EFE7DC] dark:border-[#2C2621] space-y-3 text-sm max-w-xl mx-auto">
            <div className="flex justify-between gap-4">
              <dt className="text-[#6F675E] dark:text-[#A89F95] shrink-0">Category</dt>
              <dd className="text-[#1E1B18] dark:text-[#F5F0EA] font-medium text-right">{book.category}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#6F675E] dark:text-[#A89F95] shrink-0">Narrator</dt>
              <dd className="text-[#1E1B18] dark:text-[#F5F0EA] font-medium text-right">
                {book.voiceName}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#6F675E] dark:text-[#A89F95] shrink-0">Experience</dt>
              <dd className="text-[#1E1B18] dark:text-[#F5F0EA] font-medium text-right">
                {book.audioMode === 'immersive'
                  ? `Immersive · ${
                      book.ambiencePreset === 'custom' && book.customAmbienceName
                        ? book.customAmbienceName
                        : AMBIENCE_LABELS[book.ambiencePreset]?.label || 'Ambience'
                    }`
                  : 'Natural Narration'}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#6F675E] dark:text-[#A89F95] shrink-0">Chapters</dt>
              <dd className="text-[#1E1B18] dark:text-[#F5F0EA] font-medium text-right tabular-nums">
                {book.hasChapters ? `${chapters.length || book.chapterCount} detected` : 'Continuous book'}
                {book.totalPages ? ` · ${book.totalPages} pages` : ''}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#6F675E] dark:text-[#A89F95] shrink-0">Reading status</dt>
              <dd className="text-[#1E1B18] dark:text-[#F5F0EA] font-medium text-right tabular-nums">
                {readingStatusLabel}
                {book.totalReadingTimeSec
                  ? ` · ${formatReadingTimeCompact(book.totalReadingTimeSec)} read`
                  : book.totalWordCount
                  ? ` · ~${formatReadingTimeCompact(estimateReadingTimeSec(book.totalWordCount))} est.`
                  : ''}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#6F675E] dark:text-[#A89F95] shrink-0">Listening status</dt>
              <dd className="text-[#1E1B18] dark:text-[#F5F0EA] font-medium text-right tabular-nums">
                {listeningStatus}
              </dd>
            </div>
            {isAudioReady && (
              <div className="flex justify-between gap-4">
                <dt className="text-[#6F675E] dark:text-[#A89F95] shrink-0">Offline copy</dt>
                <dd className="text-[#1E1B18] dark:text-[#F5F0EA] font-medium text-right tabular-nums">
                  {cachedReadyCount > 0
                    ? `${cachedReadyCount}/${readyChaptersCount} chapters saved${savedBytesEstimate > 0 ? ` · ${formatBytes(savedBytesEstimate)}` : ''}`
                    : 'Not saved on this device'}
                </dd>
              </div>
            )}
          </dl>

          {book.errorMessage && (
            <div className="mt-5 max-w-xl mx-auto p-3.5 rounded-2xl bg-[#FBE9E5] dark:bg-[#3A221E] text-[#A23B29] dark:text-[#F7A394] text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{book.errorMessage}</span>
            </div>
          )}

          {offlineNotice && (
            <div className="mt-5 max-w-xl mx-auto p-3.5 rounded-2xl bg-[#F5EFE7] dark:bg-[#28231E] text-[#4A443E] dark:text-[#D5CCC3] text-xs text-center">
              {offlineNotice}
            </div>
          )}

          {/* Dual Primary Actions: READ & LISTEN side-by-side */}
          <div className="mt-8 max-w-xl mx-auto space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                onClick={() => onRead(book.readingChapterIndex || 0, book.readingBlockIndex || 0)}
                disabled={!hasReadingContent && !loadingChapters}
                className="w-full py-4 rounded-2xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-base font-semibold inline-flex items-center justify-center gap-2.5 shadow-[0_12px_28px_-10px_rgba(220,98,76,0.55)] transition-all active:scale-[0.99] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <BookOpen className="w-5 h-5" />
                {book.readingProgressPercent && book.readingProgressPercent > 0 && !book.readingFinished
                  ? 'Continue Reading'
                  : 'Read'}
              </button>

              {isAudioReady ? (
                <button
                  onClick={() => onListen(book.currentChapterIndex || 0)}
                  className="w-full py-4 rounded-2xl bg-[#1E1B18] dark:bg-[#F5F0EA] text-white dark:text-[#141210] text-base font-semibold inline-flex items-center justify-center gap-2.5 hover:opacity-90 transition-all active:scale-[0.99] cursor-pointer"
                >
                  <Headphones className="w-5 h-5" />
                  {book.progressPercent > 0 && !book.isFinished ? 'Continue Listening' : 'Listen'}
                </button>
              ) : (
                <button
                  onClick={onOpenGenerate}
                  className="w-full py-4 rounded-2xl bg-[#F5EFE7] dark:bg-[#28231E] text-[#1E1B18] dark:text-[#F5F0EA] text-base font-semibold inline-flex items-center justify-center gap-2.5 hover:bg-[#EFE7DC] dark:hover:bg-[#322C26] transition-all cursor-pointer"
                >
                  <Wand2 className="w-5 h-5 text-[#DC624C]" />
                  {book.audioStatus === 'error' ? 'Retry Audio' : 'Generate Audio'}
                </button>
              )}
            </div>

            {/* Offline Save & Full Download Secondary Row */}
            {isAudioReady && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                {isFullySavedOffline ? (
                  <button
                    onClick={handleRemoveOffline}
                    disabled={offlineBusy}
                    className="py-2.5 px-4 rounded-2xl bg-[#F5EFE7] dark:bg-[#28231E] text-[#4A443E] dark:text-[#D5CCC3] text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#EFE7DC] dark:hover:bg-[#322C26] cursor-pointer disabled:opacity-60"
                  >
                    {offlineBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#2F7A4A]" />
                    )}
                    Remove offline copy
                  </button>
                ) : (
                  <button
                    onClick={handleSaveOffline}
                    disabled={offlineBusy}
                    className="py-2.5 px-4 rounded-2xl bg-[#F5EFE7] dark:bg-[#28231E] text-[#1E1B18] dark:text-[#F5F0EA] text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#EFE7DC] dark:hover:bg-[#322C26] cursor-pointer disabled:opacity-60"
                  >
                    {offlineBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <WifiOff className="w-3.5 h-3.5 text-[#DC624C]" />
                    )}
                    {offlineProgress
                      ? `Saving ${offlineProgress.done}/${offlineProgress.total}`
                      : 'Save for offline'}
                  </button>
                )}

                <button
                  onClick={handleDownloadFull}
                  disabled={downloadingFull}
                  className="py-2.5 px-4 rounded-2xl bg-[#F5EFE7] dark:bg-[#28231E] text-[#1E1B18] dark:text-[#F5F0EA] text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#EFE7DC] dark:hover:bg-[#322C26] cursor-pointer disabled:opacity-60"
                >
                  {downloadingFull ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5 text-[#DC624C]" />
                  )}
                  {downloadingFull ? 'Preparing WAV...' : 'Download full audiobook'}
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pt-2 text-xs font-medium text-[#6F675E] dark:text-[#A89F95]">
              {isAudioReady && (
                <button onClick={onOpenGenerate} className="hover:text-[#DC624C] inline-flex items-center gap-1.5 cursor-pointer">
                  <Wand2 className="w-3.5 h-3.5" />
                  Voice & mode settings
                </button>
              )}
              {book.hasOriginalFile && book.originalFileId && book.originalFileExt && (
                <button
                  onClick={handleDownloadOriginal}
                  disabled={downloadingOriginal}
                  className="hover:text-[#1E1B18] dark:hover:text-[#F5F0EA] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  {downloadingOriginal ? 'Preparing file…' : `Original ${book.originalFileExt.toUpperCase()}`}
                </button>
              )}
              <button onClick={() => setEditingMeta(!editingMeta)} className="hover:text-[#1E1B18] dark:hover:text-[#F5F0EA] inline-flex items-center gap-1.5 cursor-pointer">
                <Edit3 className="w-3.5 h-3.5" />
                Edit details
              </button>
              <button onClick={() => setConfirmDeleteMode('choose')} className="hover:text-[#B43726] inline-flex items-center gap-1.5 cursor-pointer">
                <Trash2 className="w-3.5 h-3.5" />
                Remove / Delete
              </button>
            </div>
          </div>

          {/* Inline Metadata Editor */}
          {editingMeta && (
            <div className="mt-7 max-w-xl mx-auto p-5 rounded-3xl bg-[#FAF6F1] dark:bg-[#26211C] space-y-4">
              <h3 className="text-sm font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">Edit book details</h3>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs text-[#6F675E] dark:text-[#A89F95] mb-1">Book title</label>
                  <input
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#342E28] text-sm focus:outline-none focus:ring-2 focus:ring-[#DC624C]/25"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-[#6F675E] dark:text-[#A89F95] mb-1">Author</label>
                    <input
                      value={draftAuthor}
                      onChange={(e) => setDraftAuthor(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#342E28] text-sm focus:outline-none focus:ring-2 focus:ring-[#DC624C]/25"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#6F675E] dark:text-[#A89F95] mb-1">Category</label>
                    <input
                      value={draftCategory}
                      onChange={(e) => setDraftCategory(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#342E28] text-sm focus:outline-none focus:ring-2 focus:ring-[#DC624C]/25"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-[#6F675E] dark:text-[#A89F95] mb-1">Description</label>
                  <textarea
                    rows={3}
                    value={draftDesc}
                    onChange={(e) => setDraftDesc(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#342E28] text-sm focus:outline-none focus:ring-2 focus:ring-[#DC624C]/25"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#6F675E] dark:text-[#A89F95] mb-2">Cover artwork</label>
                  <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                    {COVER_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setDraftCover(p.url)}
                        className={`rounded-xl p-0.5 border-2 shrink-0 cursor-pointer transition-colors ${
                          draftCover === p.url ? 'border-[#DC624C]' : 'border-transparent'
                        }`}
                      >
                        <BookCover src={p.url} title={p.label} className="w-12 h-16" roundedClass="rounded-lg" shadow={false} />
                      </button>
                    ))}
                    <input
                      ref={coverInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleCoverUpload(f);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      disabled={uploadingCover}
                      onClick={() => coverInputRef.current?.click()}
                      className="w-12 h-16 rounded-xl border-2 border-dashed border-[#CFC6BC] dark:border-[#4A433C] flex flex-col items-center justify-center gap-1 text-[10px] font-medium text-[#6F675E] dark:text-[#A89F95] hover:border-[#DC624C] hover:text-[#DC624C] shrink-0 cursor-pointer disabled:opacity-60"
                      title="Upload custom cover image"
                    >
                      {uploadingCover ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <>
                          <ImagePlus className="w-4 h-4" />
                          <span>Upload</span>
                        </>
                      )}
                    </button>
                  </div>
                  {draftCover && !COVER_PRESETS.some((p) => p.url === draftCover) && (
                    <div className="mt-2 inline-flex items-center gap-2 text-[11px] text-[#6F675E] dark:text-[#A89F95]">
                      <BookCover src={draftCover} title="Custom cover" className="w-7 h-9" roundedClass="rounded" shadow={false} />
                      <span>Custom uploaded cover selected</span>
                    </div>
                  )}
                  {coverError && (
                    <p className="mt-1.5 text-[11px] text-[#B43726] dark:text-[#F7A394]">{coverError}</p>
                  )}
                </div>
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  onClick={() => setEditingMeta(false)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-[#6F675E] hover:bg-[#EFE7DC] dark:hover:bg-[#322C26] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveMeta}
                  disabled={savingMeta}
                  className="px-5 py-2 rounded-xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {savingMeta ? 'Saving...' : 'Save changes'}
                </button>
              </div>
            </div>
          )}

          {/* Independent Deletion Options inline */}
          {confirmDeleteMode && (
            <div className="mt-6 max-w-xl mx-auto p-5 rounded-3xl bg-[#FBE9E5] dark:bg-[#3A221E] text-center space-y-3">
              {confirmDeleteMode === 'choose' && (
                <>
                  <p className="text-sm font-medium text-[#7D291C] dark:text-[#F8B7AB]">
                    What would you like to remove from “{book.title}”?
                  </p>
                  <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                    {isAudioReady && (
                      <button
                        onClick={() => setConfirmDeleteMode('audio')}
                        className="px-4 py-2 rounded-xl bg-white dark:bg-[#24201C] text-xs font-semibold text-[#1E1B18] dark:text-[#F5F0EA] cursor-pointer"
                      >
                        Delete audiobook only
                      </button>
                    )}
                    {hasReadingContent && (
                      <button
                        onClick={() => setConfirmDeleteMode('reading')}
                        className="px-4 py-2 rounded-xl bg-white dark:bg-[#24201C] text-xs font-semibold text-[#1E1B18] dark:text-[#F5F0EA] cursor-pointer"
                      >
                        Delete reading content only
                      </button>
                    )}
                    <button
                      onClick={() => setConfirmDeleteMode('book')}
                      className="px-4 py-2 rounded-xl bg-[#B43726] text-white text-xs font-semibold cursor-pointer"
                    >
                      Delete entire book
                    </button>
                    <button
                      onClick={() => setConfirmDeleteMode(null)}
                      className="px-4 py-2 rounded-xl text-xs font-medium text-[#7D291C] dark:text-[#F8B7AB] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </>
              )}

              {confirmDeleteMode !== 'choose' && (
                <>
                  <p className="text-sm font-medium text-[#7D291C] dark:text-[#F8B7AB]">
                    {confirmDeleteMode === 'audio' &&
                      'Remove all generated audio and listening progress for this book? Your reading text, highlights, and notes stay intact.'}
                    {confirmDeleteMode === 'reading' &&
                      'Remove reading annotations, reading progress, and the preserved original file? Your generated audiobook stays playable.'}
                    {confirmDeleteMode === 'book' &&
                      `Delete “${book.title}” completely along with its reading content, annotations, original file, and generated audio? This cannot be undone.`}
                  </p>
                  <div className="flex justify-center gap-3">
                    <button
                      disabled={deleteBusy}
                      onClick={() => setConfirmDeleteMode(null)}
                      className="px-4 py-2 rounded-xl bg-white dark:bg-[#24201C] text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      disabled={deleteBusy}
                      onClick={async () => {
                        setDeleteBusy(true);
                        try {
                          if (confirmDeleteMode === 'audio') {
                            await onDeleteAudioOnly();
                          } else if (confirmDeleteMode === 'reading') {
                            await onDeleteReadingOnly();
                          } else {
                            onDelete();
                          }
                          setConfirmDeleteMode(null);
                        } finally {
                          setDeleteBusy(false);
                        }
                      }}
                      className="px-5 py-2 rounded-xl bg-[#B43726] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {deleteBusy ? 'Removing…' : 'Confirm delete'}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bookmarks Section */}
      {bookmarks.length > 0 && (
        <section className="mt-8 space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-display text-xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA] inline-flex items-center gap-2">
              <Bookmark className="w-4 h-4 text-[#DC624C]" />
              Bookmarks
            </h2>
            <span className="text-xs text-[#6F675E] dark:text-[#A89F95] tabular-nums">
              {bookmarks.length} saved
            </span>
          </div>

          <div className="bg-white dark:bg-[#1E1B18] rounded-3xl divide-y divide-[#EFE7DC] dark:divide-[#2A2520] overflow-hidden shadow-[0_8px_24px_-16px_rgba(30,27,24,0.12)]">
            {bookmarks.map((bm) => (
              <div key={bm.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                {editingBmId === bm.id ? (
                  <div className="flex-1 flex items-center gap-2">
                    <input
                      value={editingBmNote}
                      onChange={(e) => setEditingBmNote(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#FAF6F1] dark:bg-[#2A2520] text-sm border border-[#E7DFD5] dark:border-[#3A332C]"
                      autoFocus
                    />
                    <button
                      onClick={() => handleSaveBookmarkNote(bm.id)}
                      className="p-1.5 text-[#DC624C] cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button onClick={() => setEditingBmId(null)} className="p-1.5 text-[#6F675E] cursor-pointer">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      onClick={() => onListen(bm.chapterIndex, bm.positionSec)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <p className="text-sm font-medium text-[#1E1B18] dark:text-[#F5F0EA] truncate">
                        {bm.note}
                      </p>
                      <p className="text-xs text-[#6F675E] dark:text-[#A89F95] tabular-nums">
                        {book.hasChapters ? `${bm.chapterTitle} · ` : ''}
                        {formatDuration(bm.positionSec)}
                      </p>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => {
                          setEditingBmId(bm.id);
                          setEditingBmNote(bm.note);
                        }}
                        aria-label="Edit bookmark"
                        className="w-9 h-9 rounded-full flex items-center justify-center text-[#8E857B] hover:bg-[#FAF6F1] dark:hover:bg-[#2A2520] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteBookmark(bm.id)}
                        aria-label="Delete bookmark"
                        className="w-9 h-9 rounded-full flex items-center justify-center text-[#8E857B] hover:text-[#B43726] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Reading Highlights & Notes Section */}
      {annotations.length > 0 && (
        <section className="mt-8 space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-display text-xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA] inline-flex items-center gap-2">
              <Highlighter className="w-4 h-4 text-[#DC624C]" />
              Highlights & Notes
            </h2>
            <span className="text-xs text-[#6F675E] dark:text-[#A89F95] tabular-nums">
              {annotations.length} saved
            </span>
          </div>

          <div className="bg-white dark:bg-[#1E1B18] rounded-3xl divide-y divide-[#EFE7DC] dark:divide-[#2A2520] overflow-hidden shadow-[0_8px_24px_-16px_rgba(30,27,24,0.12)]">
            {annotations.slice(0, 8).map((ann) => (
              <div key={ann.id} className="px-5 py-3.5 flex items-start justify-between gap-3">
                <button
                  onClick={() => onRead(ann.chapterIndex, ann.blockIndex)}
                  className="flex-1 min-w-0 text-left cursor-pointer space-y-1"
                >
                  <p className="text-[11px] font-medium text-[#DC624C] dark:text-[#F07F68]">
                    {ann.chapterTitle} · {ann.type}
                  </p>
                  {ann.selectedText && (
                    <p className="text-sm text-[#1E1B18] dark:text-[#F5F0EA] italic line-clamp-2">
                      “{ann.selectedText}”
                    </p>
                  )}
                  {ann.note && (
                    <p className="text-xs text-[#6F675E] dark:text-[#A89F95] line-clamp-2">
                      {ann.note}
                    </p>
                  )}
                </button>
                <button
                  onClick={() => handleDeleteAnnotation(ann.id)}
                  aria-label="Delete annotation"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#8E857B] hover:text-[#B43726] shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            {annotations.length > 8 && (
              <button
                onClick={() => onRead(book.readingChapterIndex || 0, book.readingBlockIndex || 0)}
                className="w-full py-3 text-xs font-semibold text-[#DC624C] hover:bg-[#FAF6F1] dark:hover:bg-[#26211C] cursor-pointer"
              >
                Open reader to view all {annotations.length} annotations
              </button>
            )}
          </div>
        </section>
      )}

      {/* Chapters Section */}
      <section className="mt-8 space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="font-display text-xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
            Chapters
          </h2>
          {!book.hasChapters && (
            <span className="text-xs text-[#6F675E] dark:text-[#A89F95]">
              Continuous audiobook (chapter navigation unavailable)
            </span>
          )}
        </div>

        {loadingChapters ? (
          <ChapterListSkeleton />
        ) : chapters.length === 0 ? (
          <div className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 text-center text-sm text-[#6F675E] dark:text-[#A89F95]">
            <BookOpen className="w-5 h-5 mx-auto mb-2 opacity-70" />
            No extracted chapters yet.
          </div>
        ) : (
          <div className="bg-white dark:bg-[#1E1B18] rounded-3xl divide-y divide-[#EFE7DC] dark:divide-[#2A2520] overflow-hidden shadow-[0_8px_24px_-16px_rgba(30,27,24,0.12)]">
            {chapters.map((ch) => (
              <div key={ch.id} className="px-5 py-3.5 flex items-center gap-3">
                <span className="text-xs font-mono tabular-nums text-[#8E857B] w-6 shrink-0">
                  {String(ch.index + 1).padStart(2, '0')}
                </span>

                <div className="flex-1 min-w-0">
                  {editingChId === ch.id ? (
                    <div className="flex items-center gap-2">
                      <input
                        value={editingChTitle}
                        onChange={(e) => setEditingChTitle(e.target.value)}
                        className="flex-1 px-2.5 py-1 rounded-lg bg-[#FAF6F1] dark:bg-[#2A2520] text-sm border border-[#E7DFD5] dark:border-[#3A332C]"
                        autoFocus
                      />
                      <button
                        onClick={async () => {
                          await onRenameChapter(ch.id, editingChTitle.trim() || ch.title);
                          setEditingChId(null);
                        }}
                        className="p-1.5 text-[#DC624C] cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button onClick={() => setEditingChId(null)} className="p-1.5 text-[#6F675E] cursor-pointer">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <p className="text-sm font-medium text-[#1E1B18] dark:text-[#F5F0EA] truncate">
                        {ch.title}
                      </p>
                      <p className="text-xs text-[#6F675E] dark:text-[#A89F95] tabular-nums">
                        {ch.wordCount.toLocaleString()} words · {formatDurationHuman(ch.actualDurationSec || ch.estimatedDurationSec)}
                        {ch.audioReady ? ' · Narrated' : ''}
                        {cachedIds.has(ch.id) ? ' · Saved offline' : ''}
                      </p>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {ch.audioReady && (
                    <button
                      onClick={() => handleDownloadChapter(ch)}
                      aria-label={`Download ${ch.title}`}
                      className="w-9 h-9 rounded-full flex items-center justify-center text-[#8E857B] hover:bg-[#FAF6F1] dark:hover:bg-[#2A2520] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setEditingChId(ch.id);
                      setEditingChTitle(ch.title);
                    }}
                    aria-label="Edit chapter title"
                    className="w-9 h-9 rounded-full flex items-center justify-center text-[#8E857B] hover:bg-[#FAF6F1] dark:hover:bg-[#2A2520] cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  {hasReadingContent && (
                    <button
                      onClick={() => onRead(ch.index, 0)}
                      aria-label={`Read ${ch.title}`}
                      title="Read chapter"
                      className="w-9 h-9 rounded-full flex items-center justify-center text-[#6F675E] dark:text-[#A89F95] hover:bg-[#FAF6F1] dark:hover:bg-[#2A2520] hover:text-[#DC624C] cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {ch.audioReady && (
                    <button
                      onClick={() => onListen(ch.index)}
                      aria-label={`Play ${ch.title}`}
                      title="Listen to chapter"
                      className="w-9 h-9 rounded-full bg-[#FBE9E5] dark:bg-[#35221E] text-[#DC624C] dark:text-[#F07F68] flex items-center justify-center hover:scale-105 transition-transform cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
