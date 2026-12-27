import {
  DEFAULT_READING_PREFERENCES,
  type BookChapterRecord,
  type HighlightColor,
  type ReadingBlock,
  type ReadingFontFamily,
  type ReadingPreferences,
  type ReadingTextAlign,
  type ReadingTheme,
  type ReadingWidth,
} from '../types/audiory';

const PREFS_STORAGE_KEY = 'audiory_reading_prefs';
const IDB_NAME = 'audiory_reading_cache';
const IDB_VERSION = 1;
const STORE_NAME = 'chapterBlocks';

interface CachedBlocksEntry {
  key: string;
  bookId: string;
  chapterId: string;
  blocks: ReadingBlock[];
  savedAtMs: number;
}

export function normalizeReadingPreferences(
  input?: Partial<ReadingPreferences> | null,
): ReadingPreferences {
  const theme: ReadingTheme =
    input?.theme === 'sepia' || input?.theme === 'dark' || input?.theme === 'light'
      ? input.theme
      : DEFAULT_READING_PREFERENCES.theme;
  const fontFamily: ReadingFontFamily =
    input?.fontFamily === 'literary' ||
    input?.fontFamily === 'sans' ||
    input?.fontFamily === 'mono' ||
    input?.fontFamily === 'serif'
      ? input.fontFamily
      : DEFAULT_READING_PREFERENCES.fontFamily;
  const fontSize = Math.max(
    14,
    Math.min(28, Number(input?.fontSize) || DEFAULT_READING_PREFERENCES.fontSize),
  );
  const lineHeight = Math.max(
    1.35,
    Math.min(2.2, Number(input?.lineHeight) || DEFAULT_READING_PREFERENCES.lineHeight),
  );
  const paragraphSpacing = Math.max(
    0.5,
    Math.min(2.0, Number(input?.paragraphSpacing) || DEFAULT_READING_PREFERENCES.paragraphSpacing),
  );
  const readingWidth: ReadingWidth =
    input?.readingWidth === 'narrow' ||
    input?.readingWidth === 'wide' ||
    input?.readingWidth === 'medium'
      ? input.readingWidth
      : DEFAULT_READING_PREFERENCES.readingWidth;
  const textAlign: ReadingTextAlign =
    input?.textAlign === 'justify' || input?.textAlign === 'left'
      ? input.textAlign
      : DEFAULT_READING_PREFERENCES.textAlign;

  return {
    theme,
    fontFamily,
    fontSize,
    lineHeight,
    paragraphSpacing,
    readingWidth,
    textAlign,
  };
}

export function loadLocalReadingPreferences(): ReadingPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_READING_PREFERENCES };
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_READING_PREFERENCES };
    return normalizeReadingPreferences(JSON.parse(raw) as Partial<ReadingPreferences>);
  } catch {
    return { ...DEFAULT_READING_PREFERENCES };
  }
}

export function saveLocalReadingPreferences(prefs: ReadingPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(normalizeReadingPreferences(prefs)));
  } catch {
    // Ignore storage quota errors
  }
}

function openReadingCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (db: IDBDatabase | null) => {
      if (settled) {
        if (db) db.close();
        return;
      }
      settled = true;
      window.clearTimeout(timer);
      resolve(db);
    };
    const timer = window.setTimeout(() => finish(null), 1200);
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
          store.createIndex('byBookId', 'bookId', { unique: false });
        }
      };
      req.onsuccess = () => finish(req.result);
      req.onerror = () => finish(null);
      req.onblocked = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

export async function cacheChapterBlocks(
  bookId: string,
  chapterId: string,
  blocks: ReadingBlock[],
): Promise<void> {
  if (!bookId || !chapterId || !blocks.length) return;
  const db = await openReadingCacheDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const entry: CachedBlocksEntry = {
        key: `${bookId}::${chapterId}`,
        bookId,
        chapterId,
        blocks,
        savedAtMs: Date.now(),
      };
      tx.objectStore(STORE_NAME).put(entry);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function getCachedBookBlocks(
  bookId: string,
): Promise<Record<string, ReadingBlock[]>> {
  const result: Record<string, ReadingBlock[]> = {};
  if (!bookId) return result;
  const db = await openReadingCacheDb();
  if (!db) return result;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const idx = tx.objectStore(STORE_NAME).index('byBookId');
      const req = idx.getAll(IDBKeyRange.only(bookId));
      req.onsuccess = () => {
        const rows = (req.result || []) as CachedBlocksEntry[];
        rows.forEach((row) => {
          if (Array.isArray(row.blocks) && row.blocks.length > 0) {
            result[row.chapterId] = row.blocks;
          }
        });
        db.close();
        resolve(result);
      };
      req.onerror = () => {
        db.close();
        resolve(result);
      };
    } catch {
      db.close();
      resolve(result);
    }
  });
}

export async function removeCachedBookBlocks(bookId: string): Promise<void> {
  if (!bookId) return;
  const db = await openReadingCacheDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const idx = store.index('byBookId');
      const req = idx.getAllKeys(IDBKeyRange.only(bookId));
      req.onsuccess = () => {
        const keys = req.result || [];
        keys.forEach((k) => store.delete(k));
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

function isLikelyStandaloneHeading(line: string): boolean {
  if (!line || line.length > 100 || line.length < 2) return false;
  if (/[.!?]$/.test(line) && line.split(/\s+/).length > 7) return false;
  if (/^#{1,4}\s+/.test(line)) return true;
  if (/^(chapter|part|book|section|prologue|epilogue|preface|introduction|conclusion|appendix)\b/i.test(line)) {
    return line.split(/\s+/).length <= 14;
  }
  const letters = line.replace(/[^A-Za-z]/g, '');
  if (letters.length >= 4 && letters.length <= 60 && letters === letters.toUpperCase()) {
    return true;
  }
  return false;
}

/**
 * Deterministically reconstructs structured ReadingBlock[] from stored chapter text
 * so every existing or newly uploaded book can be rendered richly in the Reader.
 */
export function parseStructuredBlocks(contentText: string): ReadingBlock[] {
  const normalized = (contentText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return [];

  const blocks: ReadingBlock[] = [];
  const rawChunks = normalized.split(/\n{2,}/);
  let counter = 0;

  const nextId = () => {
    counter += 1;
    return `blk_${counter}`;
  };

  for (const rawChunk of rawChunks) {
    const chunk = rawChunk.trim();
    if (!chunk) continue;

    // Split chunk if it contains standalone [Page N] markers mixed with text
    const lines = chunk.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    // Single page marker line
    if (lines.length === 1) {
      const pm = lines[0].match(/^\[Page\s+(\d+)\]$/i);
      if (pm) {
        blocks.push({
          id: nextId(),
          type: 'page-marker',
          text: `Page ${pm[1]}`,
          pageNumber: Number(pm[1]),
        });
        continue;
      }
    }

    // Markdown table detection
    if (lines.length >= 2 && lines.every((l) => l.includes('|'))) {
      const rows = lines
        .filter((l) => !/^\|?[\s:-]+\|[\s|:-]*$/.test(l))
        .map((l) =>
          l
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((cell) => cell.trim()),
        )
        .filter((row) => row.some(Boolean));
      if (rows.length >= 2) {
        blocks.push({
          id: nextId(),
          type: 'table',
          text: rows.map((r) => r.join(' · ')).join(' | '),
          rows,
        });
        continue;
      }
    }

    // Bullet list detection
    if (lines.length >= 1 && lines.every((l) => /^([•\-*–—])\s+/.test(l))) {
      const items = lines.map((l) => l.replace(/^([•\-*–—])\s+/, '').trim()).filter(Boolean);
      if (items.length > 0) {
        blocks.push({
          id: nextId(),
          type: 'list',
          ordered: false,
          items,
          text: items.join(' '),
        });
        continue;
      }
    }

    // Ordered list detection
    if (lines.length >= 1 && lines.every((l) => /^\d+[.)]\s+/.test(l))) {
      const items = lines.map((l) => l.replace(/^\d+[.)]\s+/, '').trim()).filter(Boolean);
      if (items.length > 0) {
        blocks.push({
          id: nextId(),
          type: 'list',
          ordered: true,
          items,
          text: items.join(' '),
        });
        continue;
      }
    }

    // Blockquote detection
    if (lines.every((l) => /^>\s?/.test(l))) {
      const text = lines.map((l) => l.replace(/^>\s?/, '').trim()).join(' ');
      if (text) {
        blocks.push({
          id: nextId(),
          type: 'blockquote',
          text,
        });
        continue;
      }
    }

    // Markdown heading or standalone short heading
    const mdHeading = chunk.match(/^(#{1,4})\s+(.+)$/);
    if (mdHeading) {
      blocks.push({
        id: nextId(),
        type: 'heading',
        level: Math.min(4, mdHeading[1].length) as 1 | 2 | 3 | 4,
        text: mdHeading[2].trim(),
      });
      continue;
    }

    if (lines.length === 1 && isLikelyStandaloneHeading(lines[0])) {
      blocks.push({
        id: nextId(),
        type: 'heading',
        level: /^(chapter|part|book)\b/i.test(lines[0]) ? 2 : 3,
        text: lines[0],
      });
      continue;
    }

    // Handle inline [Page N] markers inside a multiline chunk
    let pendingLines: string[] = [];
    const flushPending = () => {
      const joined = pendingLines.join(' ').replace(/\s+/g, ' ').trim();
      pendingLines = [];
      if (!joined) return;
      blocks.push({
        id: nextId(),
        type: 'paragraph',
        text: joined,
      });
    };

    for (const line of lines) {
      const pm = line.match(/^\[Page\s+(\d+)\]$/i);
      if (pm) {
        flushPending();
        blocks.push({
          id: nextId(),
          type: 'page-marker',
          text: `Page ${pm[1]}`,
          pageNumber: Number(pm[1]),
        });
      } else {
        pendingLines.push(line);
      }
    }
    flushPending();
  }

  return blocks;
}

export function getBlocksForChapter(
  chapter: Pick<BookChapterRecord, 'id' | 'contentText'>,
  cachedMap: Record<string, ReadingBlock[]>,
): ReadingBlock[] {
  const cached = cachedMap[chapter.id];
  if (cached && cached.length > 0) return cached;
  return parseStructuredBlocks(chapter.contentText);
}

export interface BookSearchMatch {
  chapterIndex: number;
  chapterId: string;
  chapterTitle: string;
  blockIndex: number;
  excerpt: string;
  matchText: string;
}

export function searchAcrossChapters(
  chapters: BookChapterRecord[],
  query: string,
  cachedBlocksMap: Record<string, ReadingBlock[]>,
  maxMatches = 60,
): BookSearchMatch[] {
  const needle = query.trim().toLowerCase();
  if (needle.length < 2) return [];

  const matches: BookSearchMatch[] = [];
  for (let cIdx = 0; cIdx < chapters.length; cIdx += 1) {
    const ch = chapters[cIdx];
    const blocks = getBlocksForChapter(ch, cachedBlocksMap);
    for (let bIdx = 0; bIdx < blocks.length; bIdx += 1) {
      const block = blocks[bIdx];
      if (block.type === 'page-marker') continue;
      const haystack = block.text || '';
      const lower = haystack.toLowerCase();
      const pos = lower.indexOf(needle);
      if (pos !== -1) {
        const start = Math.max(0, pos - 48);
        const end = Math.min(haystack.length, pos + needle.length + 72);
        const prefix = start > 0 ? '…' : '';
        const suffix = end < haystack.length ? '…' : '';
        matches.push({
          chapterIndex: cIdx,
          chapterId: ch.id,
          chapterTitle: ch.title,
          blockIndex: bIdx,
          excerpt: `${prefix}${haystack.slice(start, end)}${suffix}`,
          matchText: haystack.slice(pos, pos + needle.length),
        });
        if (matches.length >= maxMatches) return matches;
      }
    }
  }

  return matches;
}

export function estimateReadingTimeSec(wordCount: number, wordsPerMinute = 230): number {
  const safeWords = Math.max(0, wordCount || 0);
  if (safeWords === 0) return 0;
  return Math.max(30, Math.round((safeWords / wordsPerMinute) * 60));
}

export function formatReadingTimeCompact(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  if (safe === 0) return '0 min';
  if (safe < 60) return '< 1 min';
  const hrs = Math.floor(safe / 3600);
  const mins = Math.round((safe % 3600) / 60);
  if (hrs === 0) return `${mins}m`;
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

export const HIGHLIGHT_SWATCHES: Array<{
  color: Exclude<HighlightColor, 'none'>;
  label: string;
  swatchClass: string;
}> = [
  { color: 'amber', label: 'Sand', swatchClass: 'bg-amber-300' },
  { color: 'coral', label: 'Coral', swatchClass: 'bg-[#F09A84]' },
  { color: 'sage', label: 'Sage', swatchClass: 'bg-emerald-300' },
  { color: 'sky', label: 'Slate', swatchClass: 'bg-sky-300' },
];

export function getHighlightMarkClass(color: HighlightColor, theme: ReadingTheme): string {
  if (color === 'none') return '';
  if (theme === 'dark') {
    switch (color) {
      case 'amber':
        return 'bg-amber-400/25 text-amber-100 rounded-[2px] px-0.5';
      case 'coral':
        return 'bg-[#D96B52]/30 text-[#FCE7E1] rounded-[2px] px-0.5';
      case 'sage':
        return 'bg-emerald-400/25 text-emerald-100 rounded-[2px] px-0.5';
      case 'sky':
        return 'bg-sky-400/25 text-sky-100 rounded-[2px] px-0.5';
    }
  }
  if (theme === 'sepia') {
    switch (color) {
      case 'amber':
        return 'bg-[#E9C97B]/55 text-[#3B2E1E] rounded-[2px] px-0.5';
      case 'coral':
        return 'bg-[#E8A08E]/50 text-[#3B2E1E] rounded-[2px] px-0.5';
      case 'sage':
        return 'bg-[#A8C9A4]/50 text-[#2E3828] rounded-[2px] px-0.5';
      case 'sky':
        return 'bg-[#A6C4D8]/50 text-[#25313A] rounded-[2px] px-0.5';
    }
  }
  switch (color) {
    case 'amber':
      return 'bg-[#FBE6A6]/70 text-[#26231F] rounded-[2px] px-0.5';
    case 'coral':
      return 'bg-[#F6CFC4]/75 text-[#26231F] rounded-[2px] px-0.5';
    case 'sage':
      return 'bg-[#CFE6CC]/75 text-[#1F2D21] rounded-[2px] px-0.5';
    case 'sky':
      return 'bg-[#CDE2F0]/75 text-[#1C2A35] rounded-[2px] px-0.5';
  }
}

export function normalizeTextForAlignmentMatch(text: string): string {
  return (text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
