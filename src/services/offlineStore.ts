import type { BookChapterRecord, BookRecord } from '../types/audiory';
import { signChapterAudioUrl } from './api';

/**
 * Rich IndexedDB offline audiobook cache supporting:
 * - Individual & full-book downloads with metadata
 * - Offline playback with zero internet required
 * - Browser storage quota estimation
 * - Independent removal of local copies (never deletes cloud books)
 */
const DB_NAME = 'audiory_offline_cache';
const STORE_NAME = 'chapter_audio';
const DB_VERSION = 2;

export interface CachedAudioEntry {
  key: string; // `${bookId}:${chapterId}`
  bookId: string;
  chapterId: string;
  bookTitle?: string;
  author?: string;
  coverUrl?: string;
  chapterTitle?: string;
  chapterIndex?: number;
  blob: Blob;
  sizeBytes: number;
  cachedAt: number;
}

export interface DownloadedBookSummary {
  bookId: string;
  bookTitle: string;
  author: string;
  coverUrl: string;
  chapterCount: number;
  totalBytes: number;
  lastDownloadedAt: number;
  chapterIds: string[];
}

export interface StorageEstimateInfo {
  usageBytes: number;
  quotaBytes: number;
  supported: boolean;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        store.createIndex('bookId', 'bookId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function cacheChapterAudioBlob(
  bookId: string,
  chapterId: string,
  blob: Blob,
  meta?: {
    bookTitle?: string;
    author?: string;
    coverUrl?: string;
    chapterTitle?: string;
    chapterIndex?: number;
  },
): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const entry: CachedAudioEntry = {
        key: `${bookId}:${chapterId}`,
        bookId,
        chapterId,
        bookTitle: meta?.bookTitle,
        author: meta?.author,
        coverUrl: meta?.coverUrl,
        chapterTitle: meta?.chapterTitle,
        chapterIndex: meta?.chapterIndex,
        blob,
        sizeBytes: blob.size,
        cachedAt: Date.now(),
      };
      tx.objectStore(STORE_NAME).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal if browser storage quota is exceeded
  }
}

export async function getCachedChapterAudioBlob(bookId: string, chapterId: string): Promise<Blob | null> {
  try {
    const db = await openDb();
    return await new Promise<Blob | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(`${bookId}:${chapterId}`);
      req.onsuccess = () => {
        const res = req.result as CachedAudioEntry | undefined;
        resolve(res?.blob || null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function getCachedChapterIdsForBook(bookId: string): Promise<Set<string>> {
  try {
    const db = await openDb();
    return await new Promise<Set<string>>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const index = tx.objectStore(STORE_NAME).index('bookId');
      const req = index.getAll(bookId);
      req.onsuccess = () => {
        const items = (req.result || []) as CachedAudioEntry[];
        resolve(new Set(items.map((i) => i.chapterId)));
      };
      req.onerror = () => resolve(new Set());
    });
  } catch {
    return new Set();
  }
}

export async function downloadBookForOffline(
  book: BookRecord,
  chapters: BookChapterRecord[],
  onProgress?: (completed: number, total: number, chapterTitle: string) => void,
): Promise<{ downloadedCount: number; totalBytes: number }> {
  const readyChapters = chapters.filter((c) => c.audioReady);
  if (readyChapters.length === 0) {
    throw new Error('No narrated chapters are ready to download yet.');
  }

  let totalBytes = 0;
  let downloadedCount = 0;

  for (const ch of readyChapters) {
    onProgress?.(downloadedCount, readyChapters.length, ch.title);
    const signedUrl = await signChapterAudioUrl(book.id, ch.id);
    const res = await fetch(signedUrl);
    if (!res.ok) {
      throw new Error(`Failed to download "${ch.title}". Please check your connection and retry.`);
    }
    const blob = await res.blob();
    await cacheChapterAudioBlob(book.id, ch.id, blob, {
      bookTitle: book.title,
      author: book.author,
      coverUrl: book.coverUrl,
      chapterTitle: ch.title,
      chapterIndex: ch.index,
    });
    totalBytes += blob.size;
    downloadedCount += 1;
    onProgress?.(downloadedCount, readyChapters.length, ch.title);
  }

  return { downloadedCount, totalBytes };
}

export async function getDownloadedBooksSummary(): Promise<DownloadedBookSummary[]> {
  try {
    const db = await openDb();
    return await new Promise<DownloadedBookSummary[]>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const items = (req.result || []) as CachedAudioEntry[];
        const map = new Map<string, DownloadedBookSummary>();
        for (const item of items) {
          const existing = map.get(item.bookId);
          if (!existing) {
            map.set(item.bookId, {
              bookId: item.bookId,
              bookTitle: item.bookTitle || 'Saved Audiobook',
              author: item.author || '',
              coverUrl: item.coverUrl || '',
              chapterCount: 1,
              totalBytes: item.sizeBytes || 0,
              lastDownloadedAt: item.cachedAt || Date.now(),
              chapterIds: [item.chapterId],
            });
          } else {
            existing.chapterCount += 1;
            existing.totalBytes += item.sizeBytes || 0;
            existing.lastDownloadedAt = Math.max(existing.lastDownloadedAt, item.cachedAt || 0);
            existing.chapterIds.push(item.chapterId);
            if (!existing.bookTitle && item.bookTitle) existing.bookTitle = item.bookTitle;
          }
        }
        resolve(Array.from(map.values()).sort((a, b) => b.lastDownloadedAt - a.lastDownloadedAt));
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function removeCachedBookAudio(bookId: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const index = tx.objectStore(STORE_NAME).index('bookId');
      const req = index.getAllKeys(bookId);
      req.onsuccess = () => {
        for (const k of req.result) {
          tx.objectStore(STORE_NAME).delete(k);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function getOfflineCacheUsage(): Promise<{ totalBytes: number; count: number }> {
  try {
    const db = await openDb();
    return await new Promise<{ totalBytes: number; count: number }>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const items = (req.result || []) as CachedAudioEntry[];
        resolve({
          totalBytes: items.reduce((s, i) => s + (i.sizeBytes || 0), 0),
          count: items.length,
        });
      };
      req.onerror = () => resolve({ totalBytes: 0, count: 0 });
    });
  } catch {
    return { totalBytes: 0, count: 0 };
  }
}

export async function getBrowserStorageEstimate(): Promise<StorageEstimateInfo> {
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
    try {
      const est = await navigator.storage.estimate();
      return {
        usageBytes: est.usage || 0,
        quotaBytes: est.quota || 0,
        supported: true,
      };
    } catch {
      return { usageBytes: 0, quotaBytes: 0, supported: false };
    }
  }
  return { usageBytes: 0, quotaBytes: 0, supported: false };
}
