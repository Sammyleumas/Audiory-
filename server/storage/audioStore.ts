import fs from 'fs';
import path from 'path';
import { isValidResourceId } from '../auth.ts';
import { getDataRoot } from './dataRoot.ts';

const AUDIO_ROOT = path.resolve(getDataRoot(), 'audio');

function resolveChapterPath(uid: string, bookId: string, chapterId: string): string {
  if (!isValidResourceId(uid) || !isValidResourceId(bookId) || !isValidResourceId(chapterId)) {
    throw new Error('Invalid storage identifier.');
  }
  const resolved = path.resolve(AUDIO_ROOT, uid, bookId, `${chapterId}.wav`);
  if (!resolved.startsWith(AUDIO_ROOT + path.sep)) {
    throw new Error('Storage path escapes allowed directory.');
  }
  return resolved;
}

function resolveBookDir(uid: string, bookId: string): string {
  if (!isValidResourceId(uid) || !isValidResourceId(bookId)) {
    throw new Error('Invalid storage identifier.');
  }
  const resolved = path.resolve(AUDIO_ROOT, uid, bookId);
  if (!resolved.startsWith(AUDIO_ROOT + path.sep)) {
    throw new Error('Storage path escapes allowed directory.');
  }
  return resolved;
}

export async function saveChapterAudio(
  uid: string,
  bookId: string,
  chapterId: string,
  wavBuffer: Buffer,
): Promise<{ sizeBytes: number }> {
  const filePath = resolveChapterPath(uid, bookId, chapterId);
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  await fs.promises.writeFile(filePath, wavBuffer);
  return { sizeBytes: wavBuffer.length };
}

export function getChapterAudioFilePath(uid: string, bookId: string, chapterId: string): string | null {
  const filePath = resolveChapterPath(uid, bookId, chapterId);
  if (!fs.existsSync(filePath)) return null;
  return filePath;
}

export async function deleteBookAudio(uid: string, bookId: string): Promise<void> {
  const dir = resolveBookDir(uid, bookId);
  if (fs.existsSync(dir)) {
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
}

export async function getUserStorageBytes(uid: string): Promise<number> {
  if (!isValidResourceId(uid)) return 0;
  const userDir = path.resolve(AUDIO_ROOT, uid);
  if (!userDir.startsWith(AUDIO_ROOT + path.sep) || !fs.existsSync(userDir)) {
    return 0;
  }

  let total = 0;
  const walk = async (dir: string) => {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else {
        const stat = await fs.promises.stat(full);
        total += stat.size;
      }
    }
  };
  await walk(userDir);
  return total;
}

export async function getAdminStorageSummary(): Promise<{
  totalBytes: number;
  fileCount: number;
  userCountWithAudio: number;
}> {
  if (!fs.existsSync(AUDIO_ROOT)) {
    return { totalBytes: 0, fileCount: 0, userCountWithAudio: 0 };
  }
  let totalBytes = 0;
  let fileCount = 0;
  const userDirs = await fs.promises.readdir(AUDIO_ROOT, { withFileTypes: true });
  let userCountWithAudio = 0;

  const walk = async (dir: string): Promise<number> => {
    let dirFiles = 0;
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        dirFiles += await walk(full);
      } else if (entry.name.endsWith('.wav')) {
        const stat = await fs.promises.stat(full);
        totalBytes += stat.size;
        fileCount += 1;
        dirFiles += 1;
      }
    }
    return dirFiles;
  };

  for (const d of userDirs) {
    if (d.isDirectory()) {
      const c = await walk(path.join(AUDIO_ROOT, d.name));
      if (c > 0) userCountWithAudio += 1;
    }
  }
  return { totalBytes, fileCount, userCountWithAudio };
}

// ---------- Custom Book Cover Images ----------
const COVERS_ROOT = path.resolve(getDataRoot(), 'covers');
const ALLOWED_COVER_EXTS = new Set(['png', 'jpg', 'webp']);

function resolveCoverPath(uid: string, coverId: string, ext: string): string {
  if (!isValidResourceId(uid) || !isValidResourceId(coverId) || !ALLOWED_COVER_EXTS.has(ext)) {
    throw new Error('Invalid cover storage identifier.');
  }
  const resolved = path.resolve(COVERS_ROOT, uid, `${coverId}.${ext}`);
  if (!resolved.startsWith(COVERS_ROOT + path.sep)) {
    throw new Error('Cover storage path escapes allowed directory.');
  }
  return resolved;
}

export async function saveCoverImage(
  uid: string,
  coverId: string,
  ext: 'png' | 'jpg' | 'webp',
  buffer: Buffer,
): Promise<{ sizeBytes: number }> {
  const filePath = resolveCoverPath(uid, coverId, ext);
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  await fs.promises.writeFile(filePath, buffer);
  return { sizeBytes: buffer.length };
}

export function getCoverImageFilePath(uid: string, coverId: string, ext: string): string | null {
  try {
    const filePath = resolveCoverPath(uid, coverId, ext);
    return fs.existsSync(filePath) ? filePath : null;
  } catch {
    return null;
  }
}

// ---------- Custom Immersive Ambience Audio ----------
const AMBIENCE_ROOT = path.resolve(getDataRoot(), 'ambience');
const ALLOWED_AMBIENCE_EXTS = new Set(['mp3', 'wav', 'ogg', 'm4a']);

export interface StoredAmbienceMeta {
  id: string;
  name: string;
  ext: 'mp3' | 'wav' | 'ogg' | 'm4a';
  mimeType: string;
  sizeBytes: number;
  createdAtMs: number;
}

function resolveAmbienceUserDir(uid: string): string {
  if (!isValidResourceId(uid)) {
    throw new Error('Invalid ambience storage identifier.');
  }
  const resolved = path.resolve(AMBIENCE_ROOT, uid);
  if (!resolved.startsWith(AMBIENCE_ROOT + path.sep)) {
    throw new Error('Ambience directory escapes allowed root.');
  }
  return resolved;
}

function resolveAmbienceFilePath(uid: string, ambienceId: string, ext: string): string {
  if (!isValidResourceId(uid) || !isValidResourceId(ambienceId) || !ALLOWED_AMBIENCE_EXTS.has(ext)) {
    throw new Error('Invalid ambience file identifier.');
  }
  const resolved = path.resolve(AMBIENCE_ROOT, uid, `${ambienceId}.${ext}`);
  if (!resolved.startsWith(AMBIENCE_ROOT + path.sep)) {
    throw new Error('Ambience file escapes allowed directory.');
  }
  return resolved;
}

async function readAmbienceMetaList(uid: string): Promise<StoredAmbienceMeta[]> {
  const dir = resolveAmbienceUserDir(uid);
  const metaPath = path.join(dir, 'meta.json');
  if (!fs.existsSync(metaPath)) return [];
  try {
    const raw = await fs.promises.readFile(metaPath, 'utf8');
    const parsed = JSON.parse(raw) as StoredAmbienceMeta[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((m) => {
      try {
        return fs.existsSync(resolveAmbienceFilePath(uid, m.id, m.ext));
      } catch {
        return false;
      }
    });
  } catch {
    return [];
  }
}

async function writeAmbienceMetaList(uid: string, list: StoredAmbienceMeta[]): Promise<void> {
  const dir = resolveAmbienceUserDir(uid);
  await fs.promises.mkdir(dir, { recursive: true });
  await fs.promises.writeFile(path.join(dir, 'meta.json'), JSON.stringify(list, null, 2), 'utf8');
}

export async function saveAmbienceSound(
  uid: string,
  meta: StoredAmbienceMeta,
  buffer: Buffer,
): Promise<StoredAmbienceMeta> {
  const filePath = resolveAmbienceFilePath(uid, meta.id, meta.ext);
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  await fs.promises.writeFile(filePath, buffer);
  const existing = await readAmbienceMetaList(uid);
  const next = [meta, ...existing.filter((item) => item.id !== meta.id)];
  await writeAmbienceMetaList(uid, next);
  return meta;
}

export async function listUserAmbienceSounds(uid: string): Promise<StoredAmbienceMeta[]> {
  const list = await readAmbienceMetaList(uid);
  return list.sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export async function getAmbienceSoundFile(
  uid: string,
  ambienceId: string,
): Promise<{ filePath: string; meta: StoredAmbienceMeta } | null> {
  const list = await readAmbienceMetaList(uid);
  const meta = list.find((item) => item.id === ambienceId);
  if (!meta) return null;
  const filePath = resolveAmbienceFilePath(uid, meta.id, meta.ext);
  if (!fs.existsSync(filePath)) return null;
  return { filePath, meta };
}

export async function deleteAmbienceSound(uid: string, ambienceId: string): Promise<boolean> {
  const list = await readAmbienceMetaList(uid);
  const target = list.find((item) => item.id === ambienceId);
  if (!target) return false;
  const filePath = resolveAmbienceFilePath(uid, target.id, target.ext);
  if (fs.existsSync(filePath)) {
    await fs.promises.rm(filePath, { force: true });
  }
  await writeAmbienceMetaList(
    uid,
    list.filter((item) => item.id !== ambienceId),
  );
  return true;
}

// ---------- Chapter Audio Segment Alignment (Real PCM Timing) ----------
export interface StoredAlignmentSegment {
  index: number;
  startSec: number;
  endSec: number;
  text: string;
}

export interface StoredChapterAlignment {
  version: 1;
  granularity: 'segment';
  durationSec: number;
  generatedAtMs: number;
  segments: StoredAlignmentSegment[];
}

function resolveAlignmentPath(uid: string, bookId: string, chapterId: string): string {
  if (!isValidResourceId(uid) || !isValidResourceId(bookId) || !isValidResourceId(chapterId)) {
    throw new Error('Invalid alignment storage identifier.');
  }
  const resolved = path.resolve(AUDIO_ROOT, uid, bookId, `${chapterId}.align.json`);
  if (!resolved.startsWith(AUDIO_ROOT + path.sep)) {
    throw new Error('Alignment path escapes allowed directory.');
  }
  return resolved;
}

export async function saveChapterAlignment(
  uid: string,
  bookId: string,
  chapterId: string,
  alignment: StoredChapterAlignment,
): Promise<void> {
  const filePath = resolveAlignmentPath(uid, bookId, chapterId);
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  await fs.promises.writeFile(filePath, JSON.stringify(alignment), 'utf8');
}

export async function getChapterAlignment(
  uid: string,
  bookId: string,
  chapterId: string,
): Promise<StoredChapterAlignment | null> {
  try {
    const filePath = resolveAlignmentPath(uid, bookId, chapterId);
    if (!fs.existsSync(filePath)) return null;
    const raw = await fs.promises.readFile(filePath, 'utf8');
    return JSON.parse(raw) as StoredChapterAlignment;
  } catch {
    return null;
  }
}

// ---------- Original Uploaded Documents & Structured Reading Blocks ----------
const DOCS_ROOT = path.resolve(getDataRoot(), 'documents');
const ALLOWED_DOC_EXTS = new Set(['pdf', 'docx', 'epub', 'txt']);

function resolveOriginalDocPath(uid: string, fileId: string, ext: string): string {
  if (!isValidResourceId(uid) || !isValidResourceId(fileId) || !ALLOWED_DOC_EXTS.has(ext)) {
    throw new Error('Invalid original document identifier.');
  }
  const resolved = path.resolve(DOCS_ROOT, uid, `${fileId}.${ext}`);
  if (!resolved.startsWith(DOCS_ROOT + path.sep)) {
    throw new Error('Document storage path escapes allowed directory.');
  }
  return resolved;
}

export async function saveOriginalDocument(
  uid: string,
  fileId: string,
  ext: 'pdf' | 'docx' | 'epub' | 'txt',
  buffer: Buffer,
): Promise<{ sizeBytes: number }> {
  const filePath = resolveOriginalDocPath(uid, fileId, ext);
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  await fs.promises.writeFile(filePath, buffer);
  return { sizeBytes: buffer.length };
}

export function getOriginalDocumentFilePath(uid: string, fileId: string, ext: string): string | null {
  try {
    const filePath = resolveOriginalDocPath(uid, fileId, ext);
    return fs.existsSync(filePath) ? filePath : null;
  } catch {
    return null;
  }
}

export async function deleteOriginalDocument(uid: string, fileId: string, ext: string): Promise<void> {
  try {
    const filePath = resolveOriginalDocPath(uid, fileId, ext);
    if (fs.existsSync(filePath)) {
      await fs.promises.rm(filePath, { force: true });
    }
  } catch {
    // ignore invalid identifiers on cleanup
  }
}

// ---------- Public Community Media (Strictly Separate from Private Books/Audio) ----------
const COMMUNITY_MEDIA_ROOT = path.resolve(getDataRoot(), 'community-media');

function resolveCommunityMediaPath(mediaId: string, ext: string): string {
  if (!isValidResourceId(mediaId) || !ALLOWED_COVER_EXTS.has(ext)) {
    throw new Error('Invalid community media identifier.');
  }
  const resolved = path.resolve(COMMUNITY_MEDIA_ROOT, `${mediaId}.${ext}`);
  if (!resolved.startsWith(COMMUNITY_MEDIA_ROOT + path.sep)) {
    throw new Error('Community media path escapes allowed directory.');
  }
  return resolved;
}

export async function saveCommunityMedia(
  mediaId: string,
  ext: 'png' | 'jpg' | 'webp',
  buffer: Buffer,
): Promise<{ sizeBytes: number }> {
  const filePath = resolveCommunityMediaPath(mediaId, ext);
  await fs.promises.mkdir(COMMUNITY_MEDIA_ROOT, { recursive: true });
  await fs.promises.writeFile(filePath, buffer);
  return { sizeBytes: buffer.length };
}

export function getCommunityMediaFilePath(mediaId: string, ext: string): string | null {
  try {
    const filePath = resolveCommunityMediaPath(mediaId, ext);
    return fs.existsSync(filePath) ? filePath : null;
  } catch {
    return null;
  }
}
