import React, { useMemo, useState } from 'react';
import {
  Headphones,
  Heart,
  CheckCircle2,
  Search,
  Play,
  MoreHorizontal,
  Plus,
  Trash2,
  Wand2,
  BookOpen,
} from 'lucide-react';
import { BookCover } from '../components/BookCover';
import { LibraryRowsSkeleton } from '../components/PageSkeleton';
import { ScrollReveal } from '../components/ScrollReveal';
import { formatDurationHuman, type BookRecord } from '../types/audiory';

type LibraryTab = 'all' | 'reading' | 'listening' | 'finished' | 'liked';
type SortOption = 'recent' | 'title' | 'author';
type FormatFilter = 'all' | 'pdf' | 'docx' | 'epub' | 'txt';
type ModeFilter = 'all' | 'natural' | 'immersive' | 'unnarrated';

interface LibraryPageProps {
  books: BookRecord[];
  loading: boolean;
  onOpenBook: (book: BookRecord) => void;
  onReadBook: (book: BookRecord) => void;
  onListenBook: (book: BookRecord) => void;
  onGenerateBook: (book: BookRecord) => void;
  onToggleLike: (book: BookRecord) => void;
  onToggleFinished: (book: BookRecord) => void;
  onDeleteBook: (book: BookRecord) => void;
  onGoCreate: () => void;
}

export const LibraryPage: React.FC<LibraryPageProps> = ({
  books,
  loading,
  onOpenBook,
  onReadBook,
  onListenBook,
  onGenerateBook,
  onToggleLike,
  onToggleFinished,
  onDeleteBook,
  onGoCreate,
}) => {
  const [tab, setTab] = useState<LibraryTab>('all');
  const [search, setSearch] = useState('');
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('all');
  const [modeFilter, setModeFilter] = useState<ModeFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('recent');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const counts = useMemo(
    () => ({
      all: books.length,
      reading: books.filter(
        (b) => b.hasReadingContent !== false && b.readingStatus !== 'none' && !b.readingFinished,
      ).length,
      listening: books.filter((b) => b.audioStatus === 'ready' && !b.isFinished).length,
      finished: books.filter((b) => b.isFinished || b.readingFinished).length,
      liked: books.filter((b) => b.isLiked).length,
    }),
    [books],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return books
      .filter((b) => {
        if (
          tab === 'reading' &&
          !(b.hasReadingContent !== false && b.readingStatus !== 'none' && !b.readingFinished)
        ) {
          return false;
        }
        if (tab === 'listening' && !(b.audioStatus === 'ready' && !b.isFinished)) return false;
        if (tab === 'finished' && !(b.isFinished || b.readingFinished)) return false;
        if (tab === 'liked' && !b.isLiked) return false;
        if (formatFilter !== 'all' && b.fileType !== formatFilter) return false;
        if (modeFilter === 'natural' && b.audioMode !== 'natural') return false;
        if (modeFilter === 'immersive' && b.audioMode !== 'immersive') return false;
        if (modeFilter === 'unnarrated' && b.audioStatus === 'ready') return false;
        if (q && !`${b.title} ${b.author} ${b.category}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'title') return a.title.localeCompare(b.title);
        if (sortBy === 'author') return a.author.localeCompare(b.author);
        const aRecent = Math.max(a.lastReadAtMs || 0, a.lastPlayedAtMs || 0, a.createdAt?.toMillis?.() || 0);
        const bRecent = Math.max(b.lastReadAtMs || 0, b.lastPlayedAtMs || 0, b.createdAt?.toMillis?.() || 0);
        return bRecent - aRecent;
      });
  }, [books, tab, search, formatFilter, modeFilter, sortBy]);

  const statusText = (book: BookRecord) => {
    if (book.processingStatus === 'processing') return 'PROCESSING';
    if (book.processingStatus === 'error') return 'ERROR';
    if (book.audioStatus === 'generating' || book.audioStatus === 'queued') return 'GENERATING AUDIO';
    if (book.audioStatus === 'error') return 'AUDIO ERROR';
    if (book.audioStatus === 'ready') {
      return book.audioMode === 'immersive' ? 'READ & IMMERSIVE AUDIO' : 'READ & AUDIOBOOK';
    }
    return `DIGITAL BOOK · ${book.fileType.toUpperCase()}`;
  };

  return (
    <div className="space-y-6" onClick={() => openMenuId && setOpenMenuId(null)}>
      {/* Header matching reference */}
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
            My Books
          </h1>
          <p className="text-sm text-[#6F675E] dark:text-[#A89F95] mt-1">
            {books.length} {books.length === 1 ? 'book' : 'books'} in your private library
          </p>
        </div>
        <button
          onClick={onGoCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-sm font-semibold transition-colors cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span className="hidden sm:inline">Add Book</span>
          <span className="sm:hidden">Add</span>
        </button>
      </div>

      {/* Tabs: All Books | Reading | Listening | Finished | Liked */}
      <div className="flex items-center gap-6 border-b border-[#E7DFD5] dark:border-[#2A2520] overflow-x-auto">
        {(
          [
            { id: 'all', label: 'All Books', shortLabel: 'All', icon: BookOpen, count: counts.all },
            { id: 'reading', label: 'Reading', shortLabel: 'Reading', icon: BookOpen, count: counts.reading },
            { id: 'listening', label: 'Listening', shortLabel: 'Listening', icon: Headphones, count: counts.listening },
            { id: 'finished', label: 'Finished', shortLabel: 'Finished', icon: CheckCircle2, count: counts.finished },
            { id: 'liked', label: 'Liked', shortLabel: 'Liked', icon: Heart, count: counts.liked },
          ] as const
        ).map((item) => {
          const active = tab === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`relative pb-3.5 flex items-center gap-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'text-[#DC624C] dark:text-[#F07F68]'
                  : 'text-[#6F675E] dark:text-[#A89F95] hover:text-[#1E1B18] dark:hover:text-[#F5F0EA]'
              }`}
            >
              <Icon className="w-4 h-4" strokeWidth={active ? 2.2 : 1.8} />
              <span className="hidden sm:inline">{item.label}</span>
              <span className="sm:hidden">{item.shortLabel}</span>
              <span className="text-xs font-mono tabular-nums opacity-75">{item.count}</span>
              {active && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-[#DC624C] dark:bg-[#F07F68]" />
              )}
            </button>
          );
        })}
      </div>

      {/* Search & Filter Controls */}
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#6F675E] dark:text-[#A89F95] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, author, or category"
            className="w-full pl-11 pr-4 py-2.5 rounded-full bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#2E2924] text-sm text-[#1E1B18] dark:text-[#F5F0EA] placeholder:text-[#8E857B] focus:outline-none focus:ring-2 focus:ring-[#DC624C]/25"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={formatFilter}
            onChange={(e) => setFormatFilter(e.target.value as FormatFilter)}
            aria-label="Filter by format"
            className="px-3.5 py-2.5 rounded-full bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#2E2924] text-xs font-medium text-[#1E1B18] dark:text-[#F5F0EA] focus:outline-none focus:ring-2 focus:ring-[#DC624C]/25 cursor-pointer"
          >
            <option value="all">All formats</option>
            <option value="pdf">PDF</option>
            <option value="docx">DOCX</option>
            <option value="epub">EPUB</option>
            <option value="txt">TXT</option>
          </select>

          <select
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value as ModeFilter)}
            aria-label="Filter by audio mode"
            className="px-3.5 py-2.5 rounded-full bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#2E2924] text-xs font-medium text-[#1E1B18] dark:text-[#F5F0EA] focus:outline-none focus:ring-2 focus:ring-[#DC624C]/25 cursor-pointer"
          >
            <option value="all">All audio</option>
            <option value="natural">Natural</option>
            <option value="immersive">Immersive</option>
            <option value="unnarrated">Needs audio</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            aria-label="Sort books"
            className="px-3.5 py-2.5 rounded-full bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#2E2924] text-xs font-medium text-[#1E1B18] dark:text-[#F5F0EA] focus:outline-none focus:ring-2 focus:ring-[#DC624C]/25 cursor-pointer"
          >
            <option value="recent">Recent</option>
            <option value="title">Title A–Z</option>
            <option value="author">Author A–Z</option>
          </select>
        </div>
      </div>

      {/* Book List Rows matching reference screenshot */}
      {loading ? (
        <LibraryRowsSkeleton />
      ) : filtered.length === 0 ? (
        <div className="bg-white dark:bg-[#1E1B18] rounded-3xl p-10 text-center shadow-[0_8px_24px_-16px_rgba(30,27,24,0.12)]">
          <BookOpen className="w-8 h-8 text-[#DC624C] dark:text-[#F07F68] mx-auto mb-3 opacity-80" />
          <h3 className="font-display text-xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA] mb-1.5">
            {search
              ? 'No matching books found'
              : tab === 'liked'
              ? 'No liked books yet'
              : tab === 'finished'
              ? 'No finished books yet'
              : tab === 'listening'
              ? 'No narrated audiobooks yet'
              : 'Your library is empty'}
          </h3>
          <p className="text-sm text-[#6F675E] dark:text-[#A89F95] mb-5">
            {search
              ? 'Try another search term or clear your active filters.'
              : tab === 'liked'
              ? 'Tap the heart on any book details page to keep favorites here.'
              : tab === 'finished'
              ? 'Books you finish reading or listening to will appear here.'
              : tab === 'listening'
              ? 'Open any book to generate Natural or Immersive narration.'
              : 'Upload a PDF, DOCX, EPUB, or TXT document to start reading or listening.'}
          </p>
          {(tab === 'all' || tab === 'reading') && !search && (
            <button
              onClick={onGoCreate}
              className="px-5 py-2.5 rounded-2xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-sm font-semibold cursor-pointer"
            >
              Add a Book
            </button>
          )}
        </div>
      ) : (
        <ScrollReveal>
        <div className="divide-y divide-[#E7DFD5]/80 dark:divide-[#26211C]">
          {filtered.map((book) => {
            const isReadyAudio = book.audioStatus === 'ready';
            const isError = book.processingStatus === 'error' || book.audioStatus === 'error';
            return (
              <div
                key={book.id}
                className="relative py-4 sm:py-5 flex items-center gap-4 group"
              >
                {/* Cover with reference-style white/coral circular play button overlay */}
                <button
                  onClick={() => onOpenBook(book)}
                  className="relative shrink-0 cursor-pointer"
                >
                  <BookCover
                    src={book.coverUrl}
                    title={book.title}
                    className="w-20 h-24 sm:w-[88px] sm:h-[104px]"
                    roundedClass="rounded-2xl"
                  />
                  {isReadyAudio && (
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        onListenBook(book);
                      }}
                      title="Listen"
                      className="absolute bottom-1.5 right-1.5 w-8 h-8 rounded-full bg-white/95 dark:bg-[#1E1B18]/95 text-[#DC624C] dark:text-[#F07F68] flex items-center justify-center shadow-md hover:scale-105 transition-transform"
                    >
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                    </span>
                  )}
                </button>

                {/* Book details */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      onClick={() => onOpenBook(book)}
                      className="text-left min-w-0 flex-1 cursor-pointer"
                    >
                      <h3 className="text-base sm:text-[17px] font-semibold text-[#1E1B18] dark:text-[#F5F0EA] truncate">
                        {book.title}
                      </h3>
                      <p className="text-sm text-[#6F675E] dark:text-[#A89F95] truncate mt-0.5">
                        {book.author}
                      </p>
                    </button>

                    <div className="relative shrink-0">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenMenuId(openMenuId === book.id ? null : book.id);
                        }}
                        aria-label="Book options"
                        className="w-10 h-10 rounded-full flex items-center justify-center text-[#6F675E] dark:text-[#A89F95] hover:bg-[#EFE8DE] dark:hover:bg-[#24201C] transition-colors cursor-pointer"
                      >
                        <MoreHorizontal className="w-5 h-5" />
                      </button>

                      {openMenuId === book.id && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="absolute right-0 top-11 z-30 w-48 bg-white dark:bg-[#221E1A] rounded-2xl shadow-[0_14px_36px_-10px_rgba(30,27,24,0.26)] border border-[#E7DFD5] dark:border-[#322C26] py-1.5"
                        >
                          <button
                            onClick={() => {
                              setOpenMenuId(null);
                              onOpenBook(book);
                            }}
                            className="w-full px-4 py-2.5 text-left text-sm text-[#1E1B18] dark:text-[#F5F0EA] hover:bg-[#FAF6F1] dark:hover:bg-[#2C2621] flex items-center gap-2.5 cursor-pointer"
                          >
                            <BookOpen className="w-4 h-4 text-[#6F675E]" />
                            Open details
                          </button>
                          {book.hasReadingContent !== false && book.readingStatus !== 'none' && (
                            <button
                              onClick={() => {
                                setOpenMenuId(null);
                                onReadBook(book);
                              }}
                              className="w-full px-4 py-2.5 text-left text-sm text-[#1E1B18] dark:text-[#F5F0EA] hover:bg-[#FAF6F1] dark:hover:bg-[#2C2621] flex items-center gap-2.5 cursor-pointer"
                            >
                              <BookOpen className="w-4 h-4 text-[#DC624C]" />
                              Read book
                            </button>
                          )}
                          {isReadyAudio ? (
                            <button
                              onClick={() => {
                                setOpenMenuId(null);
                                onListenBook(book);
                              }}
                              className="w-full px-4 py-2.5 text-left text-sm text-[#1E1B18] dark:text-[#F5F0EA] hover:bg-[#FAF6F1] dark:hover:bg-[#2C2621] flex items-center gap-2.5 cursor-pointer"
                            >
                              <Headphones className="w-4 h-4 text-[#DC624C]" />
                              Listen now
                            </button>
                          ) : (
                            <button
                              onClick={() => {
                                setOpenMenuId(null);
                                onGenerateBook(book);
                              }}
                              className="w-full px-4 py-2.5 text-left text-sm text-[#1E1B18] dark:text-[#F5F0EA] hover:bg-[#FAF6F1] dark:hover:bg-[#2C2621] flex items-center gap-2.5 cursor-pointer"
                            >
                              <Wand2 className="w-4 h-4 text-[#DC624C]" />
                              Create audiobook
                            </button>
                          )}
                          <button
                            onClick={() => {
                              setOpenMenuId(null);
                              onToggleLike(book);
                            }}
                            className="w-full px-4 py-2.5 text-left text-sm text-[#1E1B18] dark:text-[#F5F0EA] hover:bg-[#FAF6F1] dark:hover:bg-[#2C2621] flex items-center gap-2.5 cursor-pointer"
                          >
                            <Heart className={`w-4 h-4 ${book.isLiked ? 'text-[#DC624C] fill-current' : 'text-[#6F675E]'}`} />
                            {book.isLiked ? 'Remove like' : 'Like book'}
                          </button>
                          <button
                            onClick={() => {
                              setOpenMenuId(null);
                              onToggleFinished(book);
                            }}
                            className="w-full px-4 py-2.5 text-left text-sm text-[#1E1B18] dark:text-[#F5F0EA] hover:bg-[#FAF6F1] dark:hover:bg-[#2C2621] flex items-center gap-2.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4 text-[#6F675E]" />
                            {book.isFinished ? 'Mark active' : 'Mark finished'}
                          </button>
                          <div className="my-1 border-t border-[#EFE7DC] dark:border-[#322C26]" />
                          <button
                            onClick={() => {
                              setOpenMenuId(null);
                              onDeleteBook(book);
                            }}
                            className="w-full px-4 py-2.5 text-left text-sm text-[#B43726] dark:text-[#F48777] hover:bg-[#FBE9E5]/60 dark:hover:bg-[#3A221E] flex items-center gap-2.5 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                            Delete book
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Clean unboxed metadata + independent reading/listening progress */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold tracking-[0.06em]">
                      <span
                        className={
                          isError
                            ? 'text-[#B43726] dark:text-[#F48777]'
                            : book.audioStatus === 'ready'
                            ? 'text-[#D07A33] dark:text-[#F2A65A]'
                            : 'text-[#6F675E] dark:text-[#A89F95]'
                        }
                      >
                        {statusText(book)}
                      </span>
                      <span className="text-[#C7BEB3] dark:text-[#4C453E]" aria-hidden="true">·</span>
                      <span className="text-[#6F675E] dark:text-[#A89F95] font-normal tracking-normal tabular-nums">
                        {formatDurationHuman(book.actualDurationSec || book.estimatedDurationSec)}
                      </span>
                      {(book.readingProgressPercent || 0) > 0 && (
                        <>
                          <span className="text-[#C7BEB3] dark:text-[#4C453E]" aria-hidden="true">·</span>
                          <span className="text-[#6F675E] dark:text-[#A89F95] font-normal tracking-normal tabular-nums">
                            {book.readingFinished ? 'Read 100%' : `Read ${book.readingProgressPercent}%`}
                          </span>
                        </>
                      )}
                      {book.isLiked && (
                        <>
                          <span className="text-[#C7BEB3] dark:text-[#4C453E]" aria-hidden="true">·</span>
                          <Heart className="w-3 h-3 text-[#DC624C] fill-current" />
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-2.5">
                      {book.hasReadingContent !== false && book.readingStatus !== 'none' && (
                        <button
                          onClick={() => onReadBook(book)}
                          className="text-xs font-semibold text-[#DC624C] dark:text-[#F07F68] hover:underline cursor-pointer"
                        >
                          Read
                        </button>
                      )}
                      {isReadyAudio && (
                        <div className="flex items-center gap-2 w-28 sm:w-36">
                          <div className="flex-1 h-[3px] rounded-full bg-[#E9E1D6] dark:bg-[#2F2A24] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#DC624C] dark:bg-[#F07F68]"
                              style={{ width: `${Math.max(2, book.progressPercent || 0)}%` }}
                            />
                          </div>
                          <span className="text-[11px] font-mono tabular-nums text-[#6F675E] dark:text-[#A89F95] w-8 text-right">
                            {book.progressPercent || 0}%
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        </ScrollReveal>
      )}
    </div>
  );
};
