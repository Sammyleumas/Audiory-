import { doc, getDoc } from 'firebase/firestore';
import { db } from './firebase';
import { updateBookPlaybackState } from './libraryService';

/**
 * Offline-first listening progress synchronization queue.
 * Stores latest playback positions locally when offline or when a network write
 * fails, then reconciles against server timestamps on reconnection so newer
 * server-side progress is never overwritten by older offline state.
 */
const QUEUE_KEY = 'audiory_pending_progress_v1';

export interface PendingProgressEntry {
  bookId: string;
  currentChapterIndex: number;
  currentPositionSec: number;
  progressPercent: number;
  isFinished: boolean;
  lastPlayedAtMs: number;
}

function readQueue(): Record<string, PendingProgressEntry> {
  try {
    const raw = window.localStorage.getItem(QUEUE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, PendingProgressEntry>;
  } catch {
    return {};
  }
}

function writeQueue(queue: Record<string, PendingProgressEntry>): void {
  try {
    window.localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // ignore storage limits
  }
}

export function enqueueLocalProgress(entry: PendingProgressEntry): void {
  const queue = readQueue();
  const existing = queue[entry.bookId];
  if (!existing || entry.lastPlayedAtMs >= existing.lastPlayedAtMs) {
    queue[entry.bookId] = entry;
    writeQueue(queue);
  }
}

export function getPendingProgressList(): PendingProgressEntry[] {
  return Object.values(readQueue()).sort((a, b) => b.lastPlayedAtMs - a.lastPlayedAtMs);
}

export function getPendingProgressCount(): number {
  return Object.keys(readQueue()).length;
}

export function getLocalProgressForBook(bookId: string): PendingProgressEntry | null {
  return readQueue()[bookId] || null;
}

export async function flushPendingProgressQueue(): Promise<{
  synced: number;
  failed: number;
  skippedOlder: number;
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { synced: 0, failed: getPendingProgressCount(), skippedOlder: 0 };
  }

  const queue = readQueue();
  const entries = Object.values(queue);
  if (entries.length === 0) {
    return { synced: 0, failed: 0, skippedOlder: 0 };
  }

  let synced = 0;
  let failed = 0;
  let skippedOlder = 0;

  for (const item of entries) {
    try {
      const snap = await getDoc(doc(db, 'books', item.bookId));
      if (!snap.exists()) {
        delete queue[item.bookId];
        continue;
      }
      const serverData = snap.data() as { lastPlayedAtMs?: number };
      const serverMs = Number(serverData.lastPlayedAtMs || 0);

      if (serverMs > item.lastPlayedAtMs) {
        // Newer progress already exists on server; do not overwrite
        delete queue[item.bookId];
        skippedOlder += 1;
        continue;
      }

      await updateBookPlaybackState(item.bookId, {
        currentChapterIndex: item.currentChapterIndex,
        currentPositionSec: item.currentPositionSec,
        progressPercent: item.progressPercent,
        isFinished: item.isFinished,
        lastPlayedAtMs: item.lastPlayedAtMs,
      });

      delete queue[item.bookId];
      synced += 1;
    } catch {
      failed += 1;
    }
  }

  writeQueue(queue);
  return { synced, failed, skippedOlder };
}
