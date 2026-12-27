import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Headphones,
  List,
  Maximize2,
  MessageSquare,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Search,
  Sparkles,
  Trash2,
  Type,
  Volume2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { usePlayer } from '../contexts/PlayerContext';
import { explainPassageWithAi, fetchChapterAlignment } from '../services/api';
import { ensurePublicProfile } from '../services/communityService';
import { SnippetStudio } from '../components/SnippetStudio';
import type { PublicProfile, SnippetStudioSeed } from '../types/community';
import {
  createReadingAnnotation,
  deleteReadingAnnotation,
  listBookAnnotations,
  listBookChapters,
  updateBookReadingState,
  updateReadingAnnotation,
} from '../services/libraryService';
import {
  estimateReadingTimeSec,
  formatReadingTimeCompact,
  getBlocksForChapter,
  getCachedBookBlocks,
  getHighlightMarkClass,
  HIGHLIGHT_SWATCHES,
  loadLocalReadingPreferences,
  normalizeReadingPreferences,
  normalizeTextForAlignmentMatch,
  saveLocalReadingPreferences,
  searchAcrossChapters,
} from '../services/readingContentService';
import {
  formatDuration,
  type BookChapterRecord,
  type BookRecord,
  type ChapterAlignmentData,
  type ChapterAlignmentSegment,
  type HighlightColor,
  type ReadingAnnotationRecord,
  type ReadingBlock,
  type ReadingPreferences,
  type ReadingTheme,
} from '../types/audiory';

interface ReaderPageProps {
  book: BookRecord;
  initialChapterIndex?: number;
  initialBlockIndex?: number;
  onBack: () => void;
  onOpenGenerateAudio: (book: BookRecord) => void;
  onBookUpdated: (book: BookRecord) => void;
}

type DrawerTab = null | 'toc' | 'search' | 'annotations' | 'typography';
type AnnotationFilter = 'all' | 'highlight' | 'note' | 'bookmark';

interface SelectionDraft {
  chapterIndex: number;
  chapterId: string;
  chapterTitle: string;
  blockIndex: number;
  startOffset: number;
  endOffset: number;
  selectedText: string;
  rectTop: number;
  rectLeft: number;
}

const THEME_SURFACE: Record<
  ReadingTheme,
  {
    root: string;
    bar: string;
    border: string;
    muted: string;
    subtle: string;
    accent: string;
    panel: string;
    activeBlock: string;
    quoteBorder: string;
  }
> = {
  light: {
    root: 'bg-[#FBF8F3] text-[#23201C]',
    bar: 'bg-[#FBF8F3]/95 text-[#23201C]',
    border: 'border-[#E6DDD1]',
    muted: 'text-[#6D645A]',
    subtle: 'bg-[#F2ECE3]',
    accent: 'text-[#D96B52]',
    panel: 'bg-[#FFFDF9] text-[#23201C] border-[#E6DDD1]',
    activeBlock: 'bg-[#F3E5DE]/65 border-l-2 border-[#D96B52]',
    quoteBorder: 'border-[#D96B52]/55 text-[#4B433B]',
  },
  sepia: {
    root: 'bg-[#F2E8D5] text-[#3B2E1E]',
    bar: 'bg-[#F2E8D5]/95 text-[#3B2E1E]',
    border: 'border-[#DCCCB1]',
    muted: 'text-[#736049]',
    subtle: 'bg-[#E7DAC1]',
    accent: 'text-[#B8523A]',
    panel: 'bg-[#F7EFE0] text-[#3B2E1E] border-[#DCCCB1]',
    activeBlock: 'bg-[#E6CEB5]/70 border-l-2 border-[#B8523A]',
    quoteBorder: 'border-[#B8523A]/55 text-[#52412D]',
  },
  dark: {
    root: 'bg-[#171513] text-[#EAE2D6]',
    bar: 'bg-[#171513]/95 text-[#EAE2D6]',
    border: 'border-[#2E2925]',
    muted: 'text-[#9F9488]',
    subtle: 'bg-[#231F1C]',
    accent: 'text-[#F09A84]',
    panel: 'bg-[#201C19] text-[#EAE2D6] border-[#332D28]',
    activeBlock: 'bg-[#3A2823]/75 border-l-2 border-[#F09A84]',
    quoteBorder: 'border-[#F09A84]/55 text-[#CEC4B6]',
  },
};

const FONT_CLASS_MAP: Record<ReadingPreferences['fontFamily'], string> = {
  serif: 'font-serif',
  literary: 'font-[Georgia,Cambria,"Times_New_Roman",Times,serif]',
  sans: 'font-sans',
  mono: 'font-mono',
};

const WIDTH_CLASS_MAP: Record<ReadingPreferences['readingWidth'], string> = {
  narrow: 'max-w-[58ch]',
  medium: 'max-w-[68ch]',
  wide: 'max-w-[82ch]',
};

function renderAnnotatedText(
  rawText: string,
  annotations: ReadingAnnotationRecord[],
  theme: ReadingTheme,
  onClickAnnotation: (ann: ReadingAnnotationRecord) => void,
): React.ReactNode {
  const text = typeof rawText === 'string' ? rawText : '';
  if (!text) return '';
  const valid = annotations
    .filter((a) => a.type !== 'bookmark' && a.endOffset > a.startOffset)
    .map((a) => ({
      ann: a,
      start: Math.max(0, Math.min(text.length, a.startOffset)),
      end: Math.max(0, Math.min(text.length, a.endOffset)),
    }))
    .filter((x) => x.end > x.start)
    .sort((a, b) => a.start - b.start || b.end - a.end);

  if (valid.length === 0) return text;

  const nodes: React.ReactNode[] = [];
  let cursor = 0;

  for (const item of valid) {
    if (item.start < cursor) continue; // skip overlapping fragment cleanly
    if (item.start > cursor) {
      nodes.push(text.slice(cursor, item.start));
    }
    const markClass =
      item.ann.color && item.ann.color !== 'none'
        ? getHighlightMarkClass(item.ann.color, theme)
        : getHighlightMarkClass('amber', theme);
    nodes.push(
      <mark
        key={item.ann.id}
        onClick={(e) => {
          e.stopPropagation();
          onClickAnnotation(item.ann);
        }}
        title={item.ann.note ? `Note: ${item.ann.note}` : 'Click to edit highlight'}
        className={`${markClass} cursor-pointer transition-opacity hover:opacity-85 ${
          item.ann.note ? 'underline decoration-dotted underline-offset-4' : ''
        }`}
      >
        {text.slice(item.start, item.end)}
      </mark>,
    );
    cursor = item.end;
  }

  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }

  return nodes;
}

function mapSegmentsToBlocks(
  segments: ChapterAlignmentSegment[],
  blocks: ReadingBlock[],
): Map<number, number> {
  // Maps segment index -> best matching blockIndex using normalized text overlap
  const map = new Map<number, number>();
  const normalizedBlocks = blocks.map((b, idx) => ({
    idx,
    type: b.type,
    norm: normalizeTextForAlignmentMatch(b.text),
  }));

  let searchFrom = 0;
  for (const seg of segments) {
    const segNorm = normalizeTextForAlignmentMatch(seg.text);
    const probe = segNorm.slice(0, 48);
    if (!probe) continue;

    let bestIdx = -1;
    // First search forward from previous matched block for monotonic accuracy
    for (let i = searchFrom; i < normalizedBlocks.length; i += 1) {
      const b = normalizedBlocks[i];
      if (b.type === 'page-marker') continue;
      if (b.norm.includes(probe) || (b.norm.length > 20 && segNorm.includes(b.norm.slice(0, 36)))) {
        bestIdx = b.idx;
        searchFrom = i;
        break;
      }
    }

    // Fallback: scan whole chapter for exact phrase match
    if (bestIdx === -1) {
      for (let i = 0; i < normalizedBlocks.length; i += 1) {
        const b = normalizedBlocks[i];
        if (b.type === 'page-marker') continue;
        if (b.norm.includes(probe.slice(0, 28))) {
          bestIdx = b.idx;
          break;
        }
      }
    }

    if (bestIdx !== -1) {
      map.set(seg.index, bestIdx);
    }
  }
  return map;
}

export const ReaderPage: React.FC<ReaderPageProps> = ({
  book,
  initialChapterIndex,
  initialBlockIndex,
  onBack,
  onOpenGenerateAudio,
  onBookUpdated,
}) => {
  const { user, profile, saveProfileUpdates } = useAuth();
  const player = usePlayer();

  const [chapters, setChapters] = useState<BookChapterRecord[]>([]);
  const [cachedBlocksMap, setCachedBlocksMap] = useState<Record<string, ReadingBlock[]>>({});
  const [annotations, setAnnotations] = useState<ReadingAnnotationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [chapterIndex, setChapterIndex] = useState<number>(
    initialChapterIndex !== undefined ? initialChapterIndex : book.readingChapterIndex || 0,
  );
  const [activeBlockIndex, setActiveBlockIndex] = useState<number>(
    initialBlockIndex !== undefined ? initialBlockIndex : book.readingBlockIndex || 0,
  );

  const [prefs, setPrefs] = useState<ReadingPreferences>(() =>
    normalizeReadingPreferences(profile?.readingPreferences || loadLocalReadingPreferences()),
  );
  const [focusMode, setFocusMode] = useState(false);
  const [drawer, setDrawer] = useState<DrawerTab>(null);
  const [annotationFilter, setAnnotationFilter] = useState<AnnotationFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Selection popover & note composer
  const [selectionDraft, setSelectionDraft] = useState<SelectionDraft | null>(null);
  const [noteInputOpen, setNoteInputOpen] = useState(false);
  const [noteInputText, setNoteInputText] = useState('');
  const [noteInputColor, setNoteInputColor] = useState<HighlightColor>('amber');

  // Editing an existing annotation
  const [editingAnn, setEditingAnn] = useState<ReadingAnnotationRecord | null>(null);
  const [editingNoteText, setEditingNoteText] = useState('');
  const [editingColor, setEditingColor] = useState<HighlightColor>('amber');

  // Toast feedback
  const [toast, setToast] = useState('');

  // Snippet Studio & Explain with AI
  const [snippetSeed, setSnippetSeed] = useState<SnippetStudioSeed | null>(null);
  const [creatorProfile, setCreatorProfile] = useState<PublicProfile | null>(null);
  const [explainState, setExplainState] = useState<{
    open: boolean;
    passage: string;
    chapterTitle: string;
    mode: 'explain' | 'simplify' | 'context' | 'themes';
    loading: boolean;
    result: string;
    error: string;
  }>({
    open: false,
    passage: '',
    chapterTitle: '',
    mode: 'explain',
    loading: false,
    result: '',
    error: '',
  });

  // Read & Listen together mode
  const [listenBarOpen, setListenBarOpen] = useState(false);
  const [alignmentData, setAlignmentData] = useState<ChapterAlignmentData | null>(null);
  const [loadingAlignment, setLoadingAlignment] = useState(false);
  const [autoScrollSync, setAutoScrollSync] = useState(true);
  const [savingFinished, setSavingFinished] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const articleRef = useRef<HTMLElement | null>(null);
  const pendingScrollBlockRef = useRef<number | null>(
    initialBlockIndex !== undefined ? initialBlockIndex : book.readingBlockIndex || null,
  );
  const saveProgressTimerRef = useRef<number | null>(null);
  const savePrefsTimerRef = useRef<number | null>(null);
  const hasLoadedChaptersRef = useRef(false);
  const readingTimeAccumRef = useRef<number>(0);
  const totalReadingTimeRef = useRef<number>(book.totalReadingTimeSec || 0);
  const latestStateRef = useRef({
    chapterIndex,
    blockIndex: activeBlockIndex,
    progressPercent: book.readingProgressPercent || 0,
    finished: Boolean(book.readingFinished),
  });
  const bookRef = useRef(book);
  const onBookUpdatedRef = useRef(onBookUpdated);
  useEffect(() => {
    bookRef.current = book;
  }, [book]);
  useEffect(() => {
    onBookUpdatedRef.current = onBookUpdated;
  }, [onBookUpdated]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(''), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Load chapters, cached structured blocks, and annotations
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    hasLoadedChaptersRef.current = false;
    totalReadingTimeRef.current = bookRef.current.totalReadingTimeSec || 0;
    readingTimeAccumRef.current = 0;
    setLoading(true);
    setLoadError('');

    Promise.all([
      listBookChapters(user.uid, book.id),
      getCachedBookBlocks(book.id).catch(() => ({} as Record<string, ReadingBlock[]>)),
      listBookAnnotations(user.uid, book.id).catch(() => [] as ReadingAnnotationRecord[]),
    ])
      .then(([chs, cached, anns]) => {
        if (cancelled) return;
        setChapters(chs);
        setCachedBlocksMap(cached);
        setAnnotations(anns);
        hasLoadedChaptersRef.current = chs.length > 0;
        const startIdx =
          initialChapterIndex !== undefined
            ? Math.max(0, Math.min(Math.max(0, chs.length - 1), initialChapterIndex))
            : Math.max(0, Math.min(Math.max(0, chs.length - 1), bookRef.current.readingChapterIndex || 0));
        const startBlk =
          initialBlockIndex !== undefined ? initialBlockIndex : bookRef.current.readingBlockIndex || 0;
        pendingScrollBlockRef.current = startBlk;
        setChapterIndex(startIdx);
        setActiveBlockIndex(startBlk);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        hasLoadedChaptersRef.current = false;
        setLoadError(err instanceof Error ? err.message : 'Unable to load reading content.');
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user, book.id, initialChapterIndex, initialBlockIndex]);

  // Keep local & Firestore reading preferences synced
  const updatePrefs = useCallback(
    (patch: Partial<ReadingPreferences>) => {
      setPrefs((prev) => {
        const next = normalizeReadingPreferences({ ...prev, ...patch });
        saveLocalReadingPreferences(next);
        if (savePrefsTimerRef.current) window.clearTimeout(savePrefsTimerRef.current);
        savePrefsTimerRef.current = window.setTimeout(() => {
          saveProfileUpdates({ readingPreferences: next }).catch(() => undefined);
        }, 700);
        return next;
      });
    },
    [saveProfileUpdates],
  );

  const currentChapter = chapters[chapterIndex] || null;
  const blocks = useMemo(
    () => (currentChapter ? getBlocksForChapter(currentChapter, cachedBlocksMap) : []),
    [currentChapter, cachedBlocksMap],
  );

  const totalWords = useMemo(
    () => chapters.reduce((acc, c) => acc + (c.wordCount || 0), 0) || book.totalWordCount || 0,
    [chapters, book.totalWordCount],
  );

  const hasAnyReadyAudio = useMemo(() => chapters.some((c) => c.audioReady), [chapters]);
  const isPlayingThisBook = player.activeBook?.id === book.id;
  const isPlayingThisChapter = isPlayingThisBook && player.chapterIndex === chapterIndex;

  // Compute overall reading progress percentage independently from audio playback
  const computeProgressPercent = useCallback(
    (chIdx: number, blkIdx: number, blkCount: number): number => {
      if (chapters.length === 0) return 0;
      const total = totalWords || chapters.length;
      const wordsBefore = chapters
        .slice(0, chIdx)
        .reduce((acc, c) => acc + (c.wordCount || 1), 0);
      const currWords = chapters[chIdx]?.wordCount || 1;
      const fractionInChapter = blkCount > 1 ? Math.min(1, blkIdx / (blkCount - 1)) : 1;
      const pct = Math.round(((wordsBefore + currWords * fractionInChapter) / total) * 100);
      return Math.max(0, Math.min(100, pct));
    },
    [chapters, totalWords],
  );

  const readingProgressPercent = useMemo(
    () => computeProgressPercent(chapterIndex, activeBlockIndex, blocks.length),
    [computeProgressPercent, chapterIndex, activeBlockIndex, blocks.length],
  );

  useEffect(() => {
    latestStateRef.current = {
      chapterIndex,
      blockIndex: activeBlockIndex,
      progressPercent: readingProgressPercent,
      finished: Boolean(bookRef.current.readingFinished),
    };
  }, [chapterIndex, activeBlockIndex, readingProgressPercent]);

  const flushReadingState = useCallback(
    (override?: {
      chapterIndex?: number;
      blockIndex?: number;
      progressPercent?: number;
      finished?: boolean;
    }) => {
      if (!user) return;
      if (!override && !hasLoadedChaptersRef.current) return;
      if (saveProgressTimerRef.current) {
        window.clearTimeout(saveProgressTimerRef.current);
        saveProgressTimerRef.current = null;
      }
      const addedSec = Math.floor(readingTimeAccumRef.current);
      if (addedSec > 0) {
        readingTimeAccumRef.current = 0;
        totalReadingTimeRef.current += addedSec;
      }
      const state = latestStateRef.current;
      const chIdx = override?.chapterIndex ?? state.chapterIndex;
      const blkIdx = override?.blockIndex ?? state.blockIndex;
      const pct = override?.progressPercent ?? state.progressPercent;
      const fin = override?.finished ?? state.finished;
      const nowMs = Date.now();

      const updated: BookRecord = {
        ...bookRef.current,
        readingChapterIndex: chIdx,
        readingBlockIndex: blkIdx,
        readingProgressPercent: fin ? 100 : pct,
        readingFinished: fin,
        lastReadAtMs: nowMs,
        totalReadingTimeSec: totalReadingTimeRef.current,
      };
      onBookUpdatedRef.current(updated);
      updateBookReadingState(bookRef.current.id, {
        readingChapterIndex: chIdx,
        readingBlockIndex: blkIdx,
        readingProgressPercent: fin ? 100 : pct,
        readingFinished: fin,
        lastReadAtMs: nowMs,
        totalReadingTimeSec: totalReadingTimeRef.current,
      }).catch(() => undefined);
    },
    [user],
  );

  const flushReadingStateRef = useRef(flushReadingState);
  useEffect(() => {
    flushReadingStateRef.current = flushReadingState;
  }, [flushReadingState]);

  // Schedule debounced save whenever reading position changes
  const scheduleSaveProgress = useCallback(() => {
    if (saveProgressTimerRef.current) window.clearTimeout(saveProgressTimerRef.current);
    saveProgressTimerRef.current = window.setTimeout(() => {
      flushReadingStateRef.current();
    }, 1800);
  }, []);

  // Active reading time counter (only counts while tab is visible); flush once on unmount
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        readingTimeAccumRef.current += 1;
        if (readingTimeAccumRef.current >= 30) {
          flushReadingStateRef.current();
        }
      }
    }, 1000);
    return () => {
      window.clearInterval(interval);
      flushReadingStateRef.current();
      if (savePrefsTimerRef.current) window.clearTimeout(savePrefsTimerRef.current);
    };
  }, []);

  // Scroll to target block on chapter load/jump
  useEffect(() => {
    if (loading || blocks.length === 0) return;
    const targetIdx = pendingScrollBlockRef.current;
    if (targetIdx === null) return;
    pendingScrollBlockRef.current = null;
    const timer = window.setTimeout(() => {
      const el = document.querySelector(`[data-block-index="${targetIdx}"]`);
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ behavior: 'auto', block: 'start' });
      } else if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [loading, chapterIndex, blocks.length]);

  // Track visible reading block on scroll
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || loading || blocks.length === 0) return;

    const handleScroll = () => {
      const containerTop = container.getBoundingClientRect().top;
      const threshold = containerTop + 140;
      const nodes = container.querySelectorAll<HTMLElement>('[data-block-index]');
      let current = 0;
      for (const node of nodes) {
        const rect = node.getBoundingClientRect();
        if (rect.top <= threshold) {
          current = Number(node.dataset.blockIndex || 0);
        } else {
          break;
        }
      }
      setActiveBlockIndex((prev) => {
        if (prev !== current) {
          scheduleSaveProgress();
        }
        return current;
      });
    };

    container.addEventListener('scroll', handleScroll, { passive: true });
    return () => container.removeEventListener('scroll', handleScroll);
  }, [loading, blocks.length, scheduleSaveProgress]);

  // Fetch real segment-level alignment when Read & Listen bar is active
  useEffect(() => {
    if (!listenBarOpen || !currentChapter || !currentChapter.audioReady) {
      setAlignmentData(null);
      return;
    }
    let cancelled = false;
    setLoadingAlignment(true);
    fetchChapterAlignment(book.id, currentChapter.id)
      .then((data) => {
        if (!cancelled) {
          setAlignmentData(data);
          setLoadingAlignment(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAlignmentData({ available: false });
          setLoadingAlignment(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [listenBarOpen, book.id, currentChapter?.id, currentChapter?.audioReady]);

  // Map real segments to blocks in the current chapter
  const segmentToBlockMap = useMemo(() => {
    if (!alignmentData?.available || !alignmentData.segments?.length) {
      return new Map<number, number>();
    }
    return mapSegmentsToBlocks(alignmentData.segments, blocks);
  }, [alignmentData, blocks]);

  const blockToFirstSegmentStart = useMemo(() => {
    const map = new Map<number, number>();
    if (!alignmentData?.available || !alignmentData.segments?.length) return map;
    for (const seg of alignmentData.segments) {
      const bIdx = segmentToBlockMap.get(seg.index);
      if (bIdx !== undefined && !map.has(bIdx)) {
        map.set(bIdx, seg.startSec);
      }
    }
    return map;
  }, [alignmentData, segmentToBlockMap]);

  const activeAlignedBlockIndex = useMemo(() => {
    if (!listenBarOpen || !isPlayingThisChapter || !alignmentData?.available || !alignmentData.segments?.length) {
      return -1;
    }
    const t = player.currentTime;
    const seg = alignmentData.segments.find((s) => t >= s.startSec && t <= s.endSec + 0.15);
    if (!seg) return -1;
    return segmentToBlockMap.get(seg.index) ?? -1;
  }, [listenBarOpen, isPlayingThisChapter, alignmentData, player.currentTime, segmentToBlockMap]);

  // Optional auto-scroll when audio segment advances
  useEffect(() => {
    if (!autoScrollSync || activeAlignedBlockIndex < 0 || !player.isPlaying) return;
    const el = document.querySelector(`[data-block-index="${activeAlignedBlockIndex}"]`);
    if (el instanceof HTMLElement) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [autoScrollSync, activeAlignedBlockIndex, player.isPlaying]);

  const goToChapter = useCallback(
    (nextIdx: number, targetBlock = 0) => {
      if (nextIdx < 0 || nextIdx >= chapters.length) return;
      flushReadingState({
        chapterIndex: nextIdx,
        blockIndex: targetBlock,
        progressPercent: computeProgressPercent(
          nextIdx,
          targetBlock,
          getBlocksForChapter(chapters[nextIdx], cachedBlocksMap).length,
        ),
      });
      pendingScrollBlockRef.current = targetBlock;
      setChapterIndex(nextIdx);
      setActiveBlockIndex(targetBlock);
      setSelectionDraft(null);
      if (targetBlock === 0 && scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
    },
    [chapters, cachedBlocksMap, computeProgressPercent, flushReadingState],
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        if (selectionDraft) {
          setSelectionDraft(null);
        } else if (editingAnn) {
          setEditingAnn(null);
        } else if (drawer) {
          setDrawer(null);
        } else if (focusMode) {
          setFocusMode(false);
        }
      } else if (e.key === 'ArrowRight' && chapterIndex < chapters.length - 1) {
        goToChapter(chapterIndex + 1, 0);
      } else if (e.key === 'ArrowLeft' && chapterIndex > 0) {
        goToChapter(chapterIndex - 1, 0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectionDraft, editingAnn, drawer, focusMode, chapterIndex, chapters.length, goToChapter]);

  // Text selection capture for anchored highlights / notes / bookmarks
  const handleTextMouseUp = useCallback(() => {
    if (!currentChapter || !articleRef.current) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) {
      setSelectionDraft(null);
      setNoteInputOpen(false);
      return;
    }
    const selectedText = sel.toString().trim();
    if (selectedText.length < 2) {
      setSelectionDraft(null);
      return;
    }

    const range = sel.getRangeAt(0);
    const startEl =
      range.startContainer instanceof HTMLElement
        ? range.startContainer.closest('[data-block-index]')
        : range.startContainer.parentElement?.closest('[data-block-index]');
    const endEl =
      range.endContainer instanceof HTMLElement
        ? range.endContainer.closest('[data-block-index]')
        : range.endContainer.parentElement?.closest('[data-block-index]');

    if (!startEl || !endEl || startEl !== endEl) {
      // Keep selection anchored cleanly within a single paragraph/block
      setSelectionDraft(null);
      return;
    }

    const blkIdx = Number((startEl as HTMLElement).dataset.blockIndex);
    const block = blocks[blkIdx];
    if (!block || !block.text) {
      setSelectionDraft(null);
      return;
    }

    const rawText = block.text;
    const foundStart = rawText.indexOf(selectedText);
    const startOffset = foundStart >= 0 ? foundStart : 0;
    const endOffset = foundStart >= 0 ? foundStart + selectedText.length : Math.min(rawText.length, selectedText.length);
    const rect = range.getBoundingClientRect();

    setSelectionDraft({
      chapterIndex,
      chapterId: currentChapter.id,
      chapterTitle: currentChapter.title,
      blockIndex: blkIdx,
      startOffset,
      endOffset,
      selectedText: selectedText.slice(0, 1000),
      rectTop: Math.max(72, rect.top - 52),
      rectLeft: Math.max(16, Math.min(window.innerWidth - 280, rect.left + rect.width / 2 - 130)),
    });
    setNoteInputOpen(false);
    setNoteInputText('');
  }, [currentChapter, blocks, chapterIndex]);

  const handleSaveHighlight = useCallback(
    async (color: Exclude<HighlightColor, 'none'>, note = '') => {
      if (!user || !selectionDraft) return;
      try {
        const type = note.trim() ? 'note' : 'highlight';
        const id = await createReadingAnnotation({
          ownerId: user.uid,
          bookId: book.id,
          chapterId: selectionDraft.chapterId,
          chapterIndex: selectionDraft.chapterIndex,
          chapterTitle: selectionDraft.chapterTitle,
          blockIndex: selectionDraft.blockIndex,
          startOffset: selectionDraft.startOffset,
          endOffset: selectionDraft.endOffset,
          type,
          color,
          selectedText: selectionDraft.selectedText,
          note: note.trim(),
        });
        const newAnn: ReadingAnnotationRecord = {
          id,
          ownerId: user.uid,
          bookId: book.id,
          chapterId: selectionDraft.chapterId,
          chapterIndex: selectionDraft.chapterIndex,
          chapterTitle: selectionDraft.chapterTitle,
          blockIndex: selectionDraft.blockIndex,
          startOffset: selectionDraft.startOffset,
          endOffset: selectionDraft.endOffset,
          type,
          color,
          selectedText: selectionDraft.selectedText,
          note: note.trim(),
        };
        setAnnotations((prev) => [...prev, newAnn]);
        setSelectionDraft(null);
        setNoteInputOpen(false);
        setNoteInputText('');
        window.getSelection()?.removeAllRanges();
        showToast(type === 'note' ? 'Note saved' : 'Highlight saved');
      } catch {
        showToast('Could not save highlight. Please try again.');
      }
    },
    [user, book.id, selectionDraft, showToast],
  );

  const handleAddBookmark = useCallback(async () => {
    if (!user || !currentChapter) return;
    const excerpt = (blocks[activeBlockIndex]?.text || currentChapter.title).slice(0, 140);
    try {
      const id = await createReadingAnnotation({
        ownerId: user.uid,
        bookId: book.id,
        chapterId: currentChapter.id,
        chapterIndex,
        chapterTitle: currentChapter.title,
        blockIndex: activeBlockIndex,
        startOffset: 0,
        endOffset: 0,
        type: 'bookmark',
        color: 'none',
        selectedText: excerpt,
        note: '',
      });
      setAnnotations((prev) => [
        ...prev,
        {
          id,
          ownerId: user.uid,
          bookId: book.id,
          chapterId: currentChapter.id,
          chapterIndex,
          chapterTitle: currentChapter.title,
          blockIndex: activeBlockIndex,
          startOffset: 0,
          endOffset: 0,
          type: 'bookmark',
          color: 'none',
          selectedText: excerpt,
          note: '',
        },
      ]);
      showToast('Page bookmarked');
    } catch {
      showToast('Could not save bookmark.');
    }
  }, [user, book.id, currentChapter, chapterIndex, activeBlockIndex, blocks, showToast]);

  const handleUpdateAnnotation = useCallback(async () => {
    if (!editingAnn) return;
    try {
      await updateReadingAnnotation(book.id, editingAnn.id, {
        color: editingColor,
        note: editingNoteText.trim(),
      });
      setAnnotations((prev) =>
        prev.map((a) =>
          a.id === editingAnn.id ? { ...a, color: editingColor, note: editingNoteText.trim() } : a,
        ),
      );
      setEditingAnn(null);
      showToast('Annotation updated');
    } catch {
      showToast('Could not update annotation.');
    }
  }, [book.id, editingAnn, editingColor, editingNoteText, showToast]);

  const handleDeleteAnnotation = useCallback(
    async (annId: string) => {
      try {
        await deleteReadingAnnotation(book.id, annId);
        setAnnotations((prev) => prev.filter((a) => a.id !== annId));
        if (editingAnn?.id === annId) setEditingAnn(null);
        showToast('Annotation removed');
      } catch {
        showToast('Could not remove annotation.');
      }
    },
    [book.id, editingAnn, showToast],
  );

  const handleMarkFinished = useCallback(async () => {
    setSavingFinished(true);
    const nextFinished = !book.readingFinished;
    flushReadingState({
      finished: nextFinished,
      progressPercent: nextFinished ? 100 : readingProgressPercent,
    });
    setSavingFinished(false);
    showToast(nextFinished ? 'Marked as finished reading' : 'Marked as currently reading');
  }, [book.readingFinished, flushReadingState, readingProgressPercent, showToast]);

  const handleStartListenTogether = useCallback(async () => {
    setListenBarOpen(true);
    if (!hasAnyReadyAudio) return;
    if (isPlayingThisBook && player.chapterIndex === chapterIndex) {
      player.togglePlayPause();
      return;
    }
    const targetChapter = currentChapter?.audioReady
      ? chapterIndex
      : chapters.findIndex((c) => c.audioReady);
    if (targetChapter >= 0) {
      await player.loadAndPlay(book, chapters, targetChapter, 0);
    }
  }, [hasAnyReadyAudio, isPlayingThisBook, player, chapterIndex, currentChapter, chapters, book]);

  const handleJumpAudioToBlock = useCallback(
    async (blockIdx: number) => {
      const startSec = blockToFirstSegmentStart.get(blockIdx);
      if (startSec === undefined || !currentChapter?.audioReady) return;
      if (isPlayingThisChapter) {
        player.seekTo(startSec);
        if (!player.isPlaying) player.togglePlayPause();
      } else {
        await player.loadAndPlay(book, chapters, chapterIndex, startSec);
      }
    },
    [blockToFirstSegmentStart, currentChapter, isPlayingThisChapter, player, book, chapters, chapterIndex],
  );

  // Annotations grouped by block index for the current chapter
  const chapterAnnotationsByBlock = useMemo(() => {
    const map = new Map<number, ReadingAnnotationRecord[]>();
    annotations
      .filter((a) => a.chapterIndex === chapterIndex)
      .forEach((a) => {
        const list = map.get(a.blockIndex) || [];
        list.push(a);
        map.set(a.blockIndex, list);
      });
    return map;
  }, [annotations, chapterIndex]);

  const currentChapterBookmarks = useMemo(
    () =>
      annotations.filter((a) => a.type === 'bookmark' && a.chapterIndex === chapterIndex),
    [annotations, chapterIndex],
  );

  const filteredAnnotations = useMemo(() => {
    if (annotationFilter === 'all') return annotations;
    return annotations.filter((a) => a.type === annotationFilter);
  }, [annotations, annotationFilter]);

  const searchResults = useMemo(
    () => searchAcrossChapters(chapters, searchQuery, cachedBlocksMap, 60),
    [chapters, searchQuery, cachedBlocksMap],
  );

  const theme = THEME_SURFACE[prefs.theme];
  const chapterWords = currentChapter?.wordCount || 0;
  const estChapterReadSec = estimateReadingTimeSec(chapterWords);

  return (
    <div className={`fixed inset-0 z-50 flex flex-col ${theme.root} transition-colors duration-300`}>
      {/* Subtle Top Reading Chrome */}
      <header
        className={`flex items-center justify-between gap-3 border-b ${theme.border} ${theme.bar} px-4 sm:px-6 h-14 shrink-0 backdrop-blur-md transition-all duration-200 ${
          focusMode ? 'opacity-0 pointer-events-none -translate-y-full h-0 overflow-hidden border-b-0' : 'opacity-100'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              flushReadingState();
              onBack();
            }}
            className={`inline-flex items-center gap-1.5 text-sm font-medium ${theme.muted} hover:opacity-80 shrink-0 cursor-pointer`}
            title="Back to book"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Back</span>
          </button>
          <span className={`h-4 w-px ${theme.border} border-r hidden sm:block`} />
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate">{book.title}</p>
            <p className={`text-[11px] truncate ${theme.muted}`}>
              {currentChapter?.title || 'Loading…'}
              {estChapterReadSec > 0 ? ` · ${formatReadingTimeCompact(estChapterReadSec)} read` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setDrawer((d) => (d === 'toc' ? null : 'toc'))}
            className={`p-2 rounded-lg transition-colors cursor-pointer ${
              drawer === 'toc' ? theme.subtle : 'hover:opacity-75'
            }`}
            title="Chapters"
            aria-label="Chapters"
          >
            <List className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setDrawer((d) => (d === 'search' ? null : 'search'))}
            className={`p-2 rounded-lg transition-colors cursor-pointer ${
              drawer === 'search' ? theme.subtle : 'hover:opacity-75'
            }`}
            title="Search in book"
            aria-label="Search in book"
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleAddBookmark}
            className={`p-2 rounded-lg transition-colors cursor-pointer ${
              currentChapterBookmarks.length > 0 ? theme.accent : 'hover:opacity-75'
            }`}
            title="Bookmark this position"
            aria-label="Bookmark this position"
          >
            <Bookmark className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setDrawer((d) => (d === 'annotations' ? null : 'annotations'))}
            className={`p-2 rounded-lg transition-colors cursor-pointer relative ${
              drawer === 'annotations' ? theme.subtle : 'hover:opacity-75'
            }`}
            title="Highlights & Notes"
            aria-label="Highlights & Notes"
          >
            <MessageSquare className="w-4 h-4" />
            {annotations.length > 0 && (
              <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#D96B52]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setDrawer((d) => (d === 'typography' ? null : 'typography'))}
            className={`p-2 rounded-lg transition-colors cursor-pointer ${
              drawer === 'typography' ? theme.subtle : 'hover:opacity-75'
            }`}
            title="Typography & Theme"
            aria-label="Typography & Theme"
          >
            <Type className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (hasAnyReadyAudio) {
                if (listenBarOpen) {
                  setListenBarOpen(false);
                } else {
                  handleStartListenTogether();
                }
              } else {
                setListenBarOpen((v) => !v);
              }
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              listenBarOpen ? 'bg-[#D96B52] text-white' : `${theme.subtle} hover:opacity-85`
            }`}
            title="Read & Listen together"
          >
            <Headphones className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Listen</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setDrawer(null);
              setFocusMode(true);
            }}
            className="p-2 rounded-lg hover:opacity-75 transition-colors cursor-pointer hidden sm:inline-flex"
            title="Distraction-free focus mode"
            aria-label="Distraction-free focus mode"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Thin top reading progress hairline */}
      {!focusMode && (
        <div className="h-[2px] w-full bg-transparent shrink-0">
          <div
            className="h-full bg-[#D96B52] transition-all duration-300"
            style={{ width: `${readingProgressPercent}%` }}
          />
        </div>
      )}

      {/* Floating Focus Mode Exit Button */}
      {focusMode && (
        <button
          type="button"
          onClick={() => setFocusMode(false)}
          className={`fixed top-4 right-4 z-50 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border shadow-sm opacity-35 hover:opacity-100 transition-opacity cursor-pointer ${theme.panel}`}
          title="Exit focus mode (Esc)"
        >
          <Minimize2 className="w-3.5 h-3.5" />
          Exit focus
        </button>
      )}

      {/* Main Scrollable Book Surface */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto scroll-smooth"
        onClick={() => {
          if (selectionDraft && window.getSelection()?.isCollapsed) {
            setSelectionDraft(null);
          }
        }}
      >
        {loading ? (
          <div className={`mx-auto px-6 py-16 space-y-6 ${WIDTH_CLASS_MAP[prefs.readingWidth]}`}>
            <div className={`h-8 w-2/3 rounded ${theme.subtle} animate-pulse`} />
            <div className="space-y-3 pt-4">
              {Array.from({ length: 10 }).map((_, idx) => (
                <div
                  key={idx}
                  className={`h-4 rounded ${theme.subtle} animate-pulse`}
                  style={{ width: `${idx % 3 === 2 ? 78 : 100}%` }}
                />
              ))}
            </div>
          </div>
        ) : loadError ? (
          <div className="max-w-lg mx-auto px-6 py-24 text-center space-y-4">
            <BookOpen className={`w-10 h-10 mx-auto ${theme.muted}`} />
            <h2 className="font-serif text-2xl font-semibold">Unable to open book</h2>
            <p className={`text-sm ${theme.muted}`}>{loadError}</p>
            <button
              type="button"
              onClick={onBack}
              className="px-5 py-2.5 rounded-xl bg-[#D96B52] text-white text-sm font-medium cursor-pointer"
            >
              Return to book
            </button>
          </div>
        ) : chapters.length === 0 ? (
          <div className="max-w-lg mx-auto px-6 py-24 text-center space-y-4">
            <BookOpen className={`w-10 h-10 mx-auto ${theme.muted}`} />
            <h2 className="font-serif text-2xl font-semibold">No reading text available</h2>
            <p className={`text-sm ${theme.muted}`}>
              This book does not currently have extracted reading content. Upload a text-based PDF, DOCX, EPUB, or TXT file to read digitally.
            </p>
            <button
              type="button"
              onClick={onBack}
              className="px-5 py-2.5 rounded-xl bg-[#D96B52] text-white text-sm font-medium cursor-pointer"
            >
              Back to book details
            </button>
          </div>
        ) : (
          <article
            ref={articleRef}
            onMouseUp={handleTextMouseUp}
            onTouchEnd={() => window.setTimeout(handleTextMouseUp, 120)}
            className={`mx-auto px-6 sm:px-10 pt-12 pb-32 ${WIDTH_CLASS_MAP[prefs.readingWidth]} ${
              FONT_CLASS_MAP[prefs.fontFamily]
            }`}
            style={{
              fontSize: `${prefs.fontSize}px`,
              lineHeight: prefs.lineHeight,
              textAlign: prefs.textAlign,
            }}
          >
            {/* Chapter Opening Header */}
            <div className={`mb-10 pb-6 border-b ${theme.border} text-left`}>
              <p className={`font-sans text-[11px] uppercase tracking-[0.18em] font-medium mb-2 ${theme.muted}`}>
                Chapter {chapterIndex + 1} of {chapters.length}
                {book.totalPages ? ` · ${book.totalPages} pages total` : ''}
              </p>
              <h1 className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight leading-tight">
                {currentChapter?.title}
              </h1>
            </div>

            {/* Structured Blocks */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: `${prefs.paragraphSpacing}em` }}>
              {blocks.map((block, bIdx) => {
                const blockAnns = chapterAnnotationsByBlock.get(bIdx) || [];
                const isActiveAligned = activeAlignedBlockIndex === bIdx;
                const alignedStartSec = blockToFirstSegmentStart.get(bIdx);
                const hasBookmarkHere = blockAnns.some((a) => a.type === 'bookmark');

                const wrapperClass = `relative group transition-colors rounded-sm ${
                  isActiveAligned ? `${theme.activeBlock} pl-3 -ml-3 py-1` : ''
                }`;

                const quickPlayTrigger =
                  listenBarOpen && alignedStartSec !== undefined ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleJumpAudioToBlock(bIdx);
                      }}
                      title={`Listen from ${formatDuration(alignedStartSec)}`}
                      className={`hidden md:inline-flex items-center justify-center w-6 h-6 rounded-full absolute -left-8 top-1 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer ${theme.subtle} ${theme.accent}`}
                    >
                      <Play className="w-2.5 h-2.5 fill-current ml-0.5" />
                    </button>
                  ) : null;

                const bookmarkIndicator = hasBookmarkHere ? (
                  <Bookmark
                    className={`w-3.5 h-3.5 absolute -right-5 top-1.5 fill-current ${theme.accent}`}
                  />
                ) : null;

                if (block.type === 'page-marker') {
                  return (
                    <div
                      key={block.id || bIdx}
                      data-block-index={bIdx}
                      className={`font-sans text-[11px] uppercase tracking-[0.16em] ${theme.muted} flex items-center gap-3 py-2 select-none`}
                    >
                      <span className={`flex-1 border-b ${theme.border}`} />
                      <span>Page {block.pageNumber || block.text.replace(/\D/g, '')}</span>
                      <span className={`flex-1 border-b ${theme.border}`} />
                    </div>
                  );
                }

                if (block.type === 'heading') {
                  const headingClass =
                    block.level === 1
                      ? 'font-serif text-[1.45em] font-semibold mt-5 mb-1 leading-snug text-left'
                      : block.level === 2
                      ? 'font-serif text-[1.28em] font-semibold mt-4 mb-1 leading-snug text-left'
                      : 'font-serif text-[1.12em] font-semibold mt-3 mb-0.5 leading-snug text-left';
                  return (
                    <h2 key={block.id || bIdx} data-block-index={bIdx} className={`${wrapperClass} ${headingClass}`}>
                      {quickPlayTrigger}
                      {bookmarkIndicator}
                      {renderAnnotatedText(block.text, blockAnns, prefs.theme, (ann) => {
                        setEditingAnn(ann);
                        setEditingNoteText(ann.note || '');
                        setEditingColor(ann.color || 'amber');
                      })}
                    </h2>
                  );
                }

                if (block.type === 'blockquote') {
                  return (
                    <blockquote
                      key={block.id || bIdx}
                      data-block-index={bIdx}
                      className={`${wrapperClass} border-l-2 pl-5 py-1 italic ${theme.quoteBorder}`}
                    >
                      {quickPlayTrigger}
                      {bookmarkIndicator}
                      {renderAnnotatedText(block.text, blockAnns, prefs.theme, (ann) => {
                        setEditingAnn(ann);
                        setEditingNoteText(ann.note || '');
                        setEditingColor(ann.color || 'amber');
                      })}
                    </blockquote>
                  );
                }

                if (block.type === 'list' && block.items?.length) {
                  const ListTag = block.ordered ? 'ol' : 'ul';
                  return (
                    <div key={block.id || bIdx} data-block-index={bIdx} className={wrapperClass}>
                      {quickPlayTrigger}
                      {bookmarkIndicator}
                      <ListTag
                        className={`pl-6 space-y-2 ${block.ordered ? 'list-decimal' : 'list-disc'}`}
                      >
                        {block.items.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ListTag>
                    </div>
                  );
                }

                if (block.type === 'table' && block.rows?.length) {
                  return (
                    <div
                      key={block.id || bIdx}
                      data-block-index={bIdx}
                      className={`${wrapperClass} overflow-x-auto my-2`}
                    >
                      <table className={`w-full border-collapse font-sans text-[0.82em] border ${theme.border}`}>
                        <thead>
                          <tr className={theme.subtle}>
                            {block.rows[0].map((cell, ci) => (
                              <th
                                key={ci}
                                className={`text-left font-semibold px-3 py-2 border ${theme.border}`}
                              >
                                {cell}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {block.rows.slice(1).map((row, ri) => (
                            <tr key={ri}>
                              {row.map((cell, ci) => (
                                <td key={ci} className={`px-3 py-2 border ${theme.border}`}>
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                }

                return (
                  <p key={block.id || bIdx} data-block-index={bIdx} className={wrapperClass}>
                    {quickPlayTrigger}
                    {bookmarkIndicator}
                    {renderAnnotatedText(block.text, blockAnns, prefs.theme, (ann) => {
                      setEditingAnn(ann);
                      setEditingNoteText(ann.note || '');
                      setEditingColor(ann.color || 'amber');
                    })}
                  </p>
                );
              })}
            </div>

            {/* Chapter End Navigation */}
            <div className={`mt-16 pt-8 border-t ${theme.border} font-sans space-y-5`}>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={chapterIndex <= 0}
                  onClick={() => goToChapter(chapterIndex - 1, 0)}
                  className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-medium transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${theme.border} hover:opacity-80`}
                >
                  <ChevronLeft className="w-4 h-4" />
                  Previous Chapter
                </button>

                {chapterIndex < chapters.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => goToChapter(chapterIndex + 1, 0)}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#D96B52] text-white text-sm font-medium hover:bg-[#C65B43] transition-colors cursor-pointer"
                  >
                    Next Chapter
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={savingFinished}
                    onClick={handleMarkFinished}
                    className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                      book.readingFinished
                        ? `${theme.subtle} ${theme.accent}`
                        : 'bg-[#D96B52] text-white hover:bg-[#C65B43]'
                    }`}
                  >
                    <Check className="w-4 h-4" />
                    {book.readingFinished ? 'Finished Reading' : 'Mark Book Finished'}
                  </button>
                )}
              </div>
              <p className={`text-center text-xs ${theme.muted}`}>
                Select any sentence to highlight, add a note, or bookmark your place.
              </p>
            </div>
          </article>
        )}
      </div>

      {/* Bottom Read & Listen Together Docked Bar */}
      {listenBarOpen && !focusMode && (
        <div
          className={`border-t ${theme.border} ${theme.bar} px-4 sm:px-6 py-3 shrink-0 backdrop-blur-md`}
        >
          <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
            {!hasAnyReadyAudio ? (
              <div className="flex flex-col sm:flex-row items-center justify-between w-full gap-3">
                <div className="flex items-center gap-2.5 text-sm">
                  <Volume2 className={`w-4 h-4 shrink-0 ${theme.accent}`} />
                  <span className={theme.muted}>
                    No audiobook has been generated for this book yet. Reading remains available anytime.
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenGenerateAudio(book)}
                    className="px-3.5 py-1.5 rounded-lg bg-[#D96B52] text-white text-xs font-medium hover:bg-[#C65B43] cursor-pointer"
                  >
                    Generate Audio
                  </button>
                  <button
                    type="button"
                    onClick={() => setListenBarOpen(false)}
                    className={`p-1.5 rounded-lg ${theme.muted} hover:opacity-75 cursor-pointer`}
                    aria-label="Close listen bar"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2.5 min-w-0 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => (isPlayingThisChapter ? player.skipBy(-15) : handleStartListenTogether())}
                    className={`p-1.5 rounded-lg hover:opacity-75 cursor-pointer ${theme.muted}`}
                    title="Back 15s"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleStartListenTogether}
                    className="w-9 h-9 rounded-full bg-[#D96B52] text-white flex items-center justify-center hover:bg-[#C65B43] transition-colors shrink-0 cursor-pointer"
                    title={player.isPlaying && isPlayingThisChapter ? 'Pause' : 'Play chapter audio'}
                  >
                    {player.isPlaying && isPlayingThisChapter ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => (isPlayingThisChapter ? player.skipBy(15) : handleStartListenTogether())}
                    className={`p-1.5 rounded-lg hover:opacity-75 cursor-pointer ${theme.muted}`}
                    title="Forward 15s"
                  >
                    <RotateCw className="w-4 h-4" />
                  </button>

                  <div className="min-w-0 ml-1">
                    <div className="flex items-center gap-2 text-xs font-medium">
                      <span className="truncate max-w-[180px] sm:max-w-[240px]">
                        {isPlayingThisChapter ? currentChapter?.title : 'Audio ready'}
                      </span>
                      {isPlayingThisChapter && (
                        <span className={`font-mono text-[11px] ${theme.muted}`}>
                          {formatDuration(player.currentTime)} / {formatDuration(player.duration)}
                        </span>
                      )}
                    </div>
                    <p className={`text-[11px] ${theme.muted}`}>
                      {loadingAlignment
                        ? 'Checking segment alignment…'
                        : alignmentData?.available
                        ? `Segment sync active · ${alignmentData.segments?.length || 0} narrated segments`
                        : 'Narration ready · regenerate chapter audio for segment sync'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {alignmentData?.available && (
                    <button
                      type="button"
                      onClick={() => setAutoScrollSync((v) => !v)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                        autoScrollSync
                          ? 'border-[#D96B52] text-[#D96B52]'
                          : `${theme.border} ${theme.muted}`
                      }`}
                    >
                      Auto-follow {autoScrollSync ? 'On' : 'Off'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const speeds = [0.85, 1.0, 1.25, 1.5, 1.75, 2.0];
                      const idx = speeds.indexOf(player.playbackSpeed);
                      player.setPlaybackSpeed(speeds[(idx + 1) % speeds.length]);
                    }}
                    className={`px-2.5 py-1 rounded-lg font-mono text-[11px] border ${theme.border} hover:opacity-80 cursor-pointer`}
                  >
                    {player.playbackSpeed.toFixed(2).replace(/\.00$/, '')}x
                  </button>
                  <button
                    type="button"
                    onClick={() => setListenBarOpen(false)}
                    className={`p-1.5 rounded-lg ${theme.muted} hover:opacity-75 cursor-pointer`}
                    aria-label="Hide listen bar"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Subtle Bottom Status Footer (Reading Progress Independent of Audio) */}
      {!focusMode && !listenBarOpen && (
        <footer
          className={`flex items-center justify-between px-4 sm:px-6 h-10 border-t ${theme.border} ${theme.bar} font-sans text-[11px] ${theme.muted} shrink-0`}
        >
          <span className="truncate">
            Ch {chapterIndex + 1}/{chapters.length}
            {blocks.length > 0 ? ` · Block ${Math.min(blocks.length, activeBlockIndex + 1)} of ${blocks.length}` : ''}
          </span>
          <span className="font-mono shrink-0">{readingProgressPercent}% read</span>
        </footer>
      )}

      {/* Selection Action Popover */}
      {selectionDraft && (
        <div
          style={{ top: selectionDraft.rectTop, left: Math.max(12, Math.min(selectionDraft.rectLeft, typeof window !== 'undefined' ? window.innerWidth - 310 : selectionDraft.rectLeft)) }}
          className={`fixed z-[60] w-[296px] rounded-2xl border shadow-xl p-2.5 font-sans ${theme.panel}`}
          onClick={(e) => e.stopPropagation()}
        >
          {!noteInputOpen ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {HIGHLIGHT_SWATCHES.map((sw) => (
                    <button
                      key={sw.color}
                      type="button"
                      onClick={() => handleSaveHighlight(sw.color)}
                      title={`Highlight ${sw.label}`}
                      className={`w-6 h-6 rounded-full ${sw.swatchClass} ring-1 ring-black/15 hover:scale-110 transition-transform cursor-pointer`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectionDraft(null)}
                  className={`p-1 rounded-lg ${theme.muted} hover:opacity-75 cursor-pointer`}
                  aria-label="Dismiss"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1 pt-1 border-t border-black/5 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setNoteInputOpen(true)}
                  className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl text-[10px] font-medium ${theme.subtle} hover:opacity-85 cursor-pointer`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Note
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const passage = selectionDraft.selectedText;
                    const chTitle = selectionDraft.chapterTitle;
                    setSelectionDraft(null);
                    setExplainState({
                      open: true,
                      passage,
                      chapterTitle: chTitle,
                      mode: 'explain',
                      loading: true,
                      result: '',
                      error: '',
                    });
                    try {
                      const out = await explainPassageWithAi({
                        passage,
                        bookTitle: book.title,
                        bookAuthor: book.author,
                        chapterTitle: chTitle,
                        mode: 'explain',
                      });
                      setExplainState((prev) => ({ ...prev, loading: false, result: out }));
                    } catch (err) {
                      setExplainState((prev) => ({
                        ...prev,
                        loading: false,
                        error: err instanceof Error ? err.message : 'Unable to explain passage.',
                      }));
                    }
                  }}
                  className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl text-[10px] font-medium ${theme.subtle} hover:opacity-85 cursor-pointer`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#D96B52]" />
                  Explain
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const seedData: SnippetStudioSeed = {
                      excerpt: selectionDraft.selectedText,
                      bookTitle: book.title,
                      bookAuthor: book.author,
                      chapterTitle: selectionDraft.chapterTitle,
                    };
                    setSelectionDraft(null);
                    if (user && !creatorProfile) {
                      ensurePublicProfile({
                        uid: user.uid,
                        displayName: profile?.displayName || user.displayName || 'Reader',
                        photoUrl: user.photoURL || undefined,
                      })
                        .then(setCreatorProfile)
                        .catch(() => undefined);
                    }
                    setSnippetSeed(seedData);
                  }}
                  className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl text-[10px] font-medium ${theme.subtle} hover:opacity-85 cursor-pointer`}
                >
                  <BookOpen className="w-3.5 h-3.5 text-[#D96B52]" />
                  Snippet
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(selectionDraft.selectedText);
                      showToast('Text copied');
                    } catch {
                      showToast('Copy failed');
                    }
                    setSelectionDraft(null);
                  }}
                  className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl text-[10px] font-medium ${theme.subtle} hover:opacity-85 cursor-pointer`}
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium">Add note</span>
                <div className="flex items-center gap-1">
                  {HIGHLIGHT_SWATCHES.map((sw) => (
                    <button
                      key={sw.color}
                      type="button"
                      onClick={() => setNoteInputColor(sw.color)}
                      className={`w-4 h-4 rounded-full ${sw.swatchClass} cursor-pointer ${
                        noteInputColor === sw.color ? 'ring-2 ring-[#D96B52]' : 'opacity-70'
                      }`}
                    />
                  ))}
                </div>
              </div>
              <textarea
                rows={3}
                autoFocus
                value={noteInputText}
                onChange={(e) => setNoteInputText(e.target.value)}
                placeholder="Write a thought about this passage…"
                className={`w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none resize-none ${theme.border} ${theme.root}`}
              />
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setNoteInputOpen(false)}
                  className={`px-2.5 py-1 rounded-lg text-xs ${theme.muted} cursor-pointer`}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleSaveHighlight(
                      noteInputColor === 'none' ? 'amber' : noteInputColor,
                      noteInputText,
                    )
                  }
                  className="px-3 py-1 rounded-lg bg-[#D96B52] text-white text-xs font-medium cursor-pointer"
                >
                  Save
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Edit Existing Annotation Modal */}
      {editingAnn && (
        <div
          className="fixed inset-0 z-[70] bg-black/40 flex items-center justify-center p-4"
          onClick={() => setEditingAnn(null)}
        >
          <div
            className={`w-full max-w-md rounded-2xl border p-5 space-y-4 font-sans shadow-2xl ${theme.panel}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className={`text-[11px] uppercase tracking-[0.14em] ${theme.muted}`}>
                  {editingAnn.chapterTitle}
                </p>
                <h3 className="font-serif text-lg font-semibold mt-0.5">Edit highlight & note</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingAnn(null)}
                className={`p-1 rounded-lg ${theme.muted} cursor-pointer`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <blockquote className={`text-xs italic border-l-2 pl-3 ${theme.quoteBorder} line-clamp-3`}>
              “{editingAnn.selectedText}”
            </blockquote>
            <div className="flex items-center gap-2">
              <span className={`text-xs ${theme.muted}`}>Color:</span>
              {HIGHLIGHT_SWATCHES.map((sw) => (
                <button
                  key={sw.color}
                  type="button"
                  onClick={() => setEditingColor(sw.color)}
                  className={`w-6 h-6 rounded-full ${sw.swatchClass} cursor-pointer ${
                    editingColor === sw.color ? 'ring-2 ring-[#D96B52] ring-offset-1' : 'opacity-70'
                  }`}
                />
              ))}
            </div>
            <textarea
              rows={3}
              value={editingNoteText}
              onChange={(e) => setEditingNoteText(e.target.value)}
              placeholder="Add or edit your personal note…"
              className={`w-full rounded-xl border px-3 py-2 text-sm outline-none resize-none ${theme.border} ${theme.root}`}
            />
            <div className="flex items-center justify-between pt-1">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleDeleteAnnotation(editingAnn.id)}
                  className="inline-flex items-center gap-1.5 text-xs text-red-500 hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
                {editingAnn.selectedText && (
                  <button
                    type="button"
                    onClick={() => {
                      const ann = editingAnn;
                      setEditingAnn(null);
                      if (user && !creatorProfile) {
                        ensurePublicProfile({
                          uid: user.uid,
                          displayName: profile?.displayName || user.displayName || 'Reader',
                          photoUrl: user.photoURL || undefined,
                        })
                          .then(setCreatorProfile)
                          .catch(() => undefined);
                      }
                      setSnippetSeed({
                        excerpt: ann.selectedText,
                        bookTitle: book.title,
                        bookAuthor: book.author,
                        chapterTitle: ann.chapterTitle,
                      });
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#D96B52] hover:underline cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Create Snippet
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingAnn(null)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium ${theme.muted} cursor-pointer`}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleUpdateAnnotation}
                  className="px-4 py-1.5 rounded-lg bg-[#D96B52] text-white text-xs font-medium cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Side Drawers: ToC, Search, Annotations, Typography */}
      {drawer && !focusMode && (
        <div
          className="fixed inset-0 z-[55] bg-black/25 flex justify-end"
          onClick={() => setDrawer(null)}
        >
          <aside
            className={`w-full max-w-sm h-full border-l shadow-2xl flex flex-col font-sans ${theme.panel}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`flex items-center justify-between px-5 h-14 border-b ${theme.border} shrink-0`}>
              <h2 className="font-serif text-lg font-semibold">
                {drawer === 'toc' && 'Chapters'}
                {drawer === 'search' && 'Search in Book'}
                {drawer === 'annotations' && 'Highlights & Notes'}
                {drawer === 'typography' && 'Reading Display'}
              </h2>
              <button
                type="button"
                onClick={() => setDrawer(null)}
                className={`p-1.5 rounded-lg ${theme.muted} hover:opacity-75 cursor-pointer`}
                aria-label="Close drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {drawer === 'toc' && (
                <div className="space-y-1">
                  {chapters.map((ch, idx) => {
                    const active = idx === chapterIndex;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => {
                          goToChapter(idx, 0);
                          setDrawer(null);
                        }}
                        className={`w-full text-left px-3.5 py-3 rounded-xl transition-colors cursor-pointer ${
                          active ? `${theme.subtle} font-semibold` : 'hover:opacity-80'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm leading-snug">{ch.title}</span>
                          {ch.audioReady && (
                            <Headphones className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${theme.accent}`} />
                          )}
                        </div>
                        <p className={`text-[11px] mt-1 ${theme.muted}`}>
                          {ch.wordCount.toLocaleString()} words · {formatReadingTimeCompact(estimateReadingTimeSec(ch.wordCount))} read
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}

              {drawer === 'search' && (
                <div className="space-y-4">
                  <div className="relative">
                    <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${theme.muted}`} />
                    <input
                      type="text"
                      autoFocus
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search words or phrases…"
                      className={`w-full pl-9 pr-3 py-2.5 rounded-xl border text-sm outline-none ${theme.border} ${theme.root}`}
                    />
                  </div>
                  {searchQuery.trim().length < 2 ? (
                    <p className={`text-xs ${theme.muted}`}>
                      Enter at least 2 characters to search across all {chapters.length} chapters.
                    </p>
                  ) : searchResults.length === 0 ? (
                    <p className={`text-xs ${theme.muted}`}>No passages matched “{searchQuery}”.</p>
                  ) : (
                    <div className="space-y-2">
                      <p className={`text-[11px] uppercase tracking-[0.12em] ${theme.muted}`}>
                        {searchResults.length} match{searchResults.length === 1 ? '' : 'es'}
                      </p>
                      {searchResults.map((hit, i) => (
                        <button
                          key={`${hit.chapterId}-${hit.blockIndex}-${i}`}
                          type="button"
                          onClick={() => {
                            goToChapter(hit.chapterIndex, hit.blockIndex);
                            setDrawer(null);
                          }}
                          className={`w-full text-left p-3 rounded-xl border ${theme.border} hover:opacity-85 transition-opacity cursor-pointer`}
                        >
                          <p className={`text-[11px] font-medium ${theme.accent}`}>
                            {hit.chapterTitle}
                          </p>
                          <p className="text-xs leading-relaxed mt-1 line-clamp-3">{hit.excerpt}</p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {drawer === 'annotations' && (
                <div className="space-y-4">
                  <div className={`flex items-center gap-1 p-1 rounded-xl ${theme.subtle}`}>
                    {(['all', 'highlight', 'note', 'bookmark'] as AnnotationFilter[]).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setAnnotationFilter(tab)}
                        className={`flex-1 py-1.5 rounded-lg text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                          annotationFilter === tab
                            ? `${theme.panel} shadow-sm border-0`
                            : theme.muted
                        }`}
                      >
                        {tab === 'all' ? 'All' : `${tab}s`}
                      </button>
                    ))}
                  </div>

                  {filteredAnnotations.length === 0 ? (
                    <p className={`text-xs ${theme.muted} py-6 text-center`}>
                      No saved {annotationFilter === 'all' ? 'annotations' : `${annotationFilter}s`} yet.
                      Select text while reading to highlight or leave a note.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {filteredAnnotations.map((ann) => (
                        <div
                          key={ann.id}
                          className={`p-3 rounded-xl border ${theme.border} space-y-1.5`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                goToChapter(ann.chapterIndex, ann.blockIndex);
                                setDrawer(null);
                              }}
                              className={`text-[11px] font-medium ${theme.accent} hover:underline text-left truncate cursor-pointer`}
                            >
                              {ann.chapterTitle}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteAnnotation(ann.id)}
                              className={`p-1 ${theme.muted} hover:text-red-500 cursor-pointer`}
                              title="Remove"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          {ann.selectedText && (
                            <p
                              onClick={() => {
                                goToChapter(ann.chapterIndex, ann.blockIndex);
                                setDrawer(null);
                              }}
                              className="text-xs italic leading-relaxed cursor-pointer line-clamp-3"
                            >
                              “{ann.selectedText}”
                            </p>
                          )}
                          {ann.note && (
                            <p className={`text-xs ${theme.subtle} rounded-lg px-2.5 py-1.5`}>
                              {ann.note}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {drawer === 'typography' && (
                <div className="space-y-6">
                  {/* Theme */}
                  <div>
                    <label className={`block text-[11px] uppercase tracking-[0.14em] mb-2.5 ${theme.muted}`}>
                      Paper Theme
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'light', label: 'Ivory', sample: 'bg-[#FBF8F3] text-[#23201C]' },
                          { id: 'sepia', label: 'Sepia', sample: 'bg-[#F2E8D5] text-[#3B2E1E]' },
                          { id: 'dark', label: 'Night', sample: 'bg-[#171513] text-[#EAE2D6]' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updatePrefs({ theme: opt.id })}
                          className={`rounded-xl py-2.5 border text-xs font-medium cursor-pointer transition-all ${
                            opt.sample
                          } ${prefs.theme === opt.id ? 'border-[#D96B52] ring-2 ring-[#D96B52]/30' : theme.border}`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Font Family */}
                  <div>
                    <label className={`block text-[11px] uppercase tracking-[0.14em] mb-2.5 ${theme.muted}`}>
                      Typeface
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: 'serif', label: 'Fraunces', cls: 'font-serif' },
                          { id: 'literary', label: 'Classic Serif', cls: 'font-[Georgia,serif]' },
                          { id: 'sans', label: 'Clean Sans', cls: 'font-sans' },
                          { id: 'mono', label: 'Mono', cls: 'font-mono' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updatePrefs({ fontFamily: opt.id })}
                          className={`rounded-xl py-2.5 px-3 border text-xs font-medium cursor-pointer ${
                            opt.cls
                          } ${
                            prefs.fontFamily === opt.id
                              ? 'border-[#D96B52] text-[#D96B52]'
                              : theme.border
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Font Size */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className={`text-[11px] uppercase tracking-[0.14em] ${theme.muted}`}>
                        Text Size
                      </label>
                      <span className="font-mono text-xs">{prefs.fontSize}px</span>
                    </div>
                    <input
                      type="range"
                      min={14}
                      max={28}
                      step={1}
                      value={prefs.fontSize}
                      onChange={(e) => updatePrefs({ fontSize: Number(e.target.value) })}
                      className="w-full accent-[#D96B52]"
                    />
                  </div>

                  {/* Line Spacing */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className={`text-[11px] uppercase tracking-[0.14em] ${theme.muted}`}>
                        Line Spacing
                      </label>
                      <span className="font-mono text-xs">{prefs.lineHeight.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={1.35}
                      max={2.2}
                      step={0.05}
                      value={prefs.lineHeight}
                      onChange={(e) => updatePrefs({ lineHeight: Number(e.target.value) })}
                      className="w-full accent-[#D96B52]"
                    />
                  </div>

                  {/* Paragraph Spacing */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className={`text-[11px] uppercase tracking-[0.14em] ${theme.muted}`}>
                        Paragraph Space
                      </label>
                      <span className="font-mono text-xs">{prefs.paragraphSpacing.toFixed(1)}em</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={2.0}
                      step={0.1}
                      value={prefs.paragraphSpacing}
                      onChange={(e) => updatePrefs({ paragraphSpacing: Number(e.target.value) })}
                      className="w-full accent-[#D96B52]"
                    />
                  </div>

                  {/* Reading Width */}
                  <div>
                    <label className={`block text-[11px] uppercase tracking-[0.14em] mb-2.5 ${theme.muted}`}>
                      Column Width
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {(['narrow', 'medium', 'wide'] as const).map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => updatePrefs({ readingWidth: w })}
                          className={`rounded-xl py-2 border text-xs font-medium capitalize cursor-pointer ${
                            prefs.readingWidth === w
                              ? 'border-[#D96B52] text-[#D96B52]'
                              : theme.border
                          }`}
                        >
                          {w}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Text Alignment */}
                  <div>
                    <label className={`block text-[11px] uppercase tracking-[0.14em] mb-2.5 ${theme.muted}`}>
                      Alignment
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {(['left', 'justify'] as const).map((align) => (
                        <button
                          key={align}
                          type="button"
                          onClick={() => updatePrefs({ textAlign: align })}
                          className={`rounded-xl py-2 border text-xs font-medium capitalize cursor-pointer ${
                            prefs.textAlign === align
                              ? 'border-[#D96B52] text-[#D96B52]'
                              : theme.border
                          }`}
                        >
                          {align === 'left' ? 'Left Aligned' : 'Justified'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Contextual Explain with AI Modal */}
      {explainState.open && (
        <div
          className="fixed inset-0 z-[72] bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setExplainState((prev) => ({ ...prev, open: false }))}
        >
          <div
            className={`w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border p-6 space-y-4 font-sans shadow-2xl ${theme.panel}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className={`text-[11px] uppercase tracking-[0.14em] inline-flex items-center gap-1.5 ${theme.muted}`}>
                  <Sparkles className="w-3.5 h-3.5 text-[#D96B52]" />
                  Explain with AI
                </p>
                <h3 className="font-serif text-lg font-semibold mt-0.5 truncate max-w-xs">
                  {explainState.chapterTitle || book.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setExplainState((prev) => ({ ...prev, open: false }))}
                className={`p-1.5 rounded-full ${theme.muted} cursor-pointer`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <blockquote className={`text-xs italic border-l-2 pl-3 ${theme.quoteBorder} line-clamp-3`}>
              “{explainState.passage}”
            </blockquote>

            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  { id: 'explain', label: 'Explain' },
                  { id: 'simplify', label: 'Simplify' },
                  { id: 'context', label: 'Context' },
                  { id: 'themes', label: 'Themes' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={async () => {
                    setExplainState((prev) => ({
                      ...prev,
                      mode: m.id,
                      loading: true,
                      error: '',
                    }));
                    try {
                      const out = await explainPassageWithAi({
                        passage: explainState.passage,
                        bookTitle: book.title,
                        bookAuthor: book.author,
                        chapterTitle: explainState.chapterTitle,
                        mode: m.id,
                      });
                      setExplainState((prev) => ({ ...prev, loading: false, result: out }));
                    } catch (err) {
                      setExplainState((prev) => ({
                        ...prev,
                        loading: false,
                        error: err instanceof Error ? err.message : 'Unable to explain passage.',
                      }));
                    }
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer ${
                    explainState.mode === m.id
                      ? 'border-[#D96B52] text-[#D96B52] bg-[#D96B52]/10'
                      : `${theme.border} ${theme.muted}`
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="min-h-[96px] rounded-2xl p-4 bg-black/[0.03] dark:bg-white/[0.04] text-sm leading-relaxed">
              {explainState.loading ? (
                <p className={`text-xs ${theme.muted} animate-pulse`}>
                  Reading passage and preparing a concise explanation…
                </p>
              ) : explainState.error ? (
                <p className="text-xs text-red-500">{explainState.error}</p>
              ) : (
                <p className="whitespace-pre-wrap">{explainState.result}</p>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const passage = explainState.passage;
                  const chTitle = explainState.chapterTitle;
                  setExplainState((prev) => ({ ...prev, open: false }));
                  setSnippetSeed({
                    excerpt: passage,
                    bookTitle: book.title,
                    bookAuthor: book.author,
                    chapterTitle: chTitle,
                  });
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium border ${theme.border} cursor-pointer`}
              >
                Create Snippet
              </button>
              <button
                type="button"
                onClick={() => setExplainState((prev) => ({ ...prev, open: false }))}
                className="px-4 py-2 rounded-xl bg-[#D96B52] text-white text-xs font-medium cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Snippet Studio Modal */}
      {snippetSeed && (
        <SnippetStudio
          open={Boolean(snippetSeed)}
          onClose={() => setSnippetSeed(null)}
          seed={snippetSeed}
          creatorProfile={creatorProfile}
          onPublished={(_postId, status) => {
            showToast(status === 'published' ? 'Snippet published to Community' : 'Snippet saved as draft');
          }}
        />
      )}

      {/* Subtle Toast */}
      {toast && (
        <div className="fixed bottom-14 left-1/2 -translate-x-1/2 z-[80] px-4 py-2 rounded-full bg-[#23201C] text-[#FBF8F3] font-sans text-xs font-medium shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
};
