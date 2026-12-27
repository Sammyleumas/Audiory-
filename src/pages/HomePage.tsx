import React from 'react';
import { BookOpen, Headphones, Plus, Play, ChevronRight, Upload, Clock, AlertTriangle, Mail } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useSubscription } from '../contexts/SubscriptionContext';
import { BookCover } from '../components/BookCover';
import { HomeGridSkeleton } from '../components/PageSkeleton';
import { ScrollReveal } from '../components/ScrollReveal';
import { formatReadingTimeCompact } from '../services/readingContentService';
import { formatDurationHuman, type BookRecord } from '../types/audiory';

interface HomePageProps {
  books: BookRecord[];
  loading: boolean;
  onOpenBook: (book: BookRecord) => void;
  onReadBook: (book: BookRecord) => void;
  onListenBook: (book: BookRecord) => void;
  onGoCreate: () => void;
  onGoLibrary: () => void;
  onGoSubscription: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  books,
  loading,
  onOpenBook,
  onReadBook,
  onListenBook,
  onGoCreate,
  onGoLibrary,
  onGoSubscription,
}) => {
  const { profile, user, resendVerificationEmail, authNotice } = useAuth();
  const { subscription } = useSubscription();
  const firstName = (profile?.displayName || user?.displayName || 'Reader').split(' ')[0];
  const needsVerification = Boolean(
    user && !user.emailVerified && user.providerData.some((p) => p.providerId === 'password'),
  );

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  // Reading stats derived strictly from real Firestore book records
  const totalReadingTimeSec = books.reduce((sum, b) => sum + (b.totalReadingTimeSec || 0), 0);
  const booksReadCount = books.filter((b) => b.readingFinished).length;
  const activeReadingCount = books.filter(
    (b) => b.hasReadingContent !== false && b.readingStatus !== 'none' && !b.readingFinished && (b.readingProgressPercent || 0) > 0,
  ).length;
  const narratedCount = books.filter((b) => b.audioStatus === 'ready').length;

  // Continue Reading (digital books ready to read or in progress)
  const continueReading = books
    .filter((b) => b.hasReadingContent !== false && b.readingStatus !== 'none' && !b.readingFinished)
    .sort((a, b) => (b.lastReadAtMs || b.createdAt?.toMillis?.() || 0) - (a.lastReadAtMs || a.createdAt?.toMillis?.() || 0))
    .slice(0, 4);

  // Continue Listening (recently played or in-progress ready audiobooks)
  const continueListening = books
    .filter((b) => b.audioStatus === 'ready' && !b.isFinished)
    .sort((a, b) => (b.lastPlayedAtMs || 0) - (a.lastPlayedAtMs || 0))
    .slice(0, 4);

  const recentlyAdded = books.slice(0, 4);
  const recentlyCompleted = books.filter((b) => b.isFinished || b.readingFinished).slice(0, 4);

  return (
    <div className="space-y-10">
      {/* Welcome header + Quick upload */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-5">
        <div>
          <p className="text-xs font-medium text-[#6F675E] dark:text-[#A89F95] mb-1.5">
            {greeting}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
            Welcome back, {firstName}
          </h1>
        </div>

        <button
          onClick={onGoCreate}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-sm font-semibold shadow-[0_10px_24px_-12px_rgba(220,98,76,0.55)] transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add a book
        </button>
      </section>

      {/* Email Verification Notice (for newly registered email/password accounts) */}
      {needsVerification && (
        <section className="bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#2E2822] rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-[#4A443E] dark:text-[#CFC6BC]">
            <Mail className="w-4 h-4 text-[#DC624C] shrink-0" />
            <span>Please verify your email address ({user?.email}) to secure your account.</span>
          </div>
          <button
            onClick={() => resendVerificationEmail()}
            className="text-xs font-semibold text-[#DC624C] hover:underline cursor-pointer whitespace-nowrap"
          >
            {authNotice ? 'Verification sent' : 'Resend link'}
          </button>
        </section>
      )}

      {/* Server-Verified Trial / Subscription Status */}
      {subscription && (
        <section
          className={`rounded-3xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            subscription.status === 'trial_expired' || subscription.status === 'expired'
              ? 'bg-[#FBE9E5] dark:bg-[#3A221E] text-[#8E2F1F] dark:text-[#F8AFA2]'
              : subscription.isTrialExpiringSoon
              ? 'bg-[#FFF3E3] dark:bg-[#36281A] text-[#8F5210] dark:text-[#F5C58B]'
              : 'bg-white dark:bg-[#1E1B18] shadow-[0_8px_24px_-16px_rgba(30,27,24,0.12)]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            {subscription.hasAccess ? (
              <Clock className="w-4 h-4 text-[#DC624C] dark:text-[#F07F68] shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <p className="text-xs sm:text-sm font-medium truncate">
              {subscription.status === 'active'
                ? 'Audiobook narration subscription active · Reading is always included'
                : subscription.status === 'trial'
                ? `7-day free trial for audio narration · ${
                    subscription.remainingDays > 1
                      ? `${subscription.remainingDays} days remaining`
                      : `${Math.max(1, subscription.remainingHours)} hours remaining`
                  }`
                : subscription.status === 'trial_expired'
                ? 'Your audio narration trial has ended. You can keep reading all your books anytime.'
                : 'Audio generation requires an active plan. Digital reading stays available.'}
            </p>
          </div>
          <button
            onClick={onGoSubscription}
            className="text-xs font-semibold text-[#DC624C] dark:text-[#F07F68] hover:underline whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
          >
            {subscription.status === 'trial_expired' ? 'View subscription' : 'Manage plan'}
          </button>
        </section>
      )}

      {loading ? (
        <HomeGridSkeleton />
      ) : books.length === 0 ? (
        /* Thoughtful warm empty state — zero fabricated books */
        <section className="bg-white dark:bg-[#1E1B18] rounded-[32px] p-8 sm:p-12 text-center shadow-[0_12px_36px_-20px_rgba(30,27,24,0.14)]">
          <div className="w-16 h-16 rounded-3xl bg-[#FBE9E5] dark:bg-[#35221E] text-[#DC624C] dark:text-[#F07F68] flex items-center justify-center mx-auto mb-5">
            <BookOpen className="w-8 h-8" />
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA] mb-3">
            Your bookshelf is ready for its first book
          </h2>
          <p className="text-sm sm:text-base text-[#6F675E] dark:text-[#A89F95] max-w-md mx-auto leading-relaxed mb-7">
            Upload a personal PDF, DOCX, EPUB, or TXT book to read digitally right away—or generate warm narration whenever you want to listen.
          </p>
          <button
            onClick={onGoCreate}
            className="inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Add Your First Book
          </button>
        </section>
      ) : (
        <>
          {/* Quiet Real Reading Statistics Strip */}
          <ScrollReveal>
            <section className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-y border-[#E7DFD5] dark:border-[#26211C] py-5">
              <div>
                <p className="text-[11px] uppercase tracking-[0.12em] text-[#6F675E] dark:text-[#A89F95]">
                  Library
                </p>
                <p className="font-display text-2xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA] mt-1 tabular-nums">
                  {books.length}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-[0.12em] text-[#6F675E] dark:text-[#A89F95]">
                  Reading Now
                </p>
                <p className="font-display text-2xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA] mt-1 tabular-nums">
                  {activeReadingCount}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-[0.12em] text-[#6F675E] dark:text-[#A89F95]">
                  Books Read
                </p>
                <p className="font-display text-2xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA] mt-1 tabular-nums">
                  {booksReadCount}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-[0.12em] text-[#6F675E] dark:text-[#A89F95]">
                  Time Read · Audio
                </p>
                <p className="font-display text-2xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA] mt-1 tabular-nums">
                  {totalReadingTimeSec > 0 ? formatReadingTimeCompact(totalReadingTimeSec) : '0 min'}
                  <span className="font-sans text-xs font-normal text-[#6F675E] dark:text-[#A89F95] ml-1.5">
                    · {narratedCount} audio
                  </span>
                </p>
              </div>
            </section>
          </ScrollReveal>

          {/* Section 1: Continue Reading */}
          {continueReading.length > 0 && (
            <ScrollReveal>
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-2xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
                    Continue Reading
                  </h2>
                  <button
                    onClick={onGoLibrary}
                    className="text-sm font-medium text-[#C8503B] dark:text-[#F07F68] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    View all <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {continueReading.slice(0, 2).map((book) => (
                    <div
                      key={book.id}
                      className="bg-white dark:bg-[#1E1B18] rounded-3xl p-4 sm:p-5 flex items-center gap-4 shadow-[0_8px_28px_-16px_rgba(30,27,24,0.14)] hover:shadow-[0_12px_32px_-16px_rgba(30,27,24,0.22)] transition-shadow"
                    >
                      <button
                        onClick={() => onOpenBook(book)}
                        className="relative shrink-0 cursor-pointer"
                      >
                        <BookCover
                          src={book.coverUrl}
                          title={book.title}
                          className="w-20 h-24 sm:w-24 sm:h-28"
                          roundedClass="rounded-2xl"
                        />
                      </button>

                      <div className="flex-1 min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6F675E] dark:text-[#A89F95] mb-1">
                          Digital Book · {book.fileType.toUpperCase()}
                        </p>
                        <button
                          onClick={() => onOpenBook(book)}
                          className="text-left w-full cursor-pointer"
                        >
                          <h3 className="text-base font-semibold text-[#1E1B18] dark:text-[#F5F0EA] truncate">
                            {book.title}
                          </h3>
                          <p className="text-xs text-[#6F675E] dark:text-[#A89F95] truncate mt-0.5">
                            {book.author}
                          </p>
                        </button>

                        <div className="mt-3 flex items-center gap-3">
                          <div className="flex-1 h-1.5 rounded-full bg-[#EFE7DC] dark:bg-[#2F2A24] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#DC624C] dark:bg-[#F07F68]"
                              style={{ width: `${Math.max(book.readingProgressPercent ? 4 : 0, book.readingProgressPercent || 0)}%` }}
                            />
                          </div>
                          <span className="text-[11px] font-mono tabular-nums text-[#6F675E] dark:text-[#A89F95]">
                            {book.readingProgressPercent || 0}%
                          </span>
                        </div>

                        <div className="mt-3 flex items-center gap-3">
                          <button
                            onClick={() => onReadBook(book)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#DC624C] hover:bg-[#C8503B] text-white text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <BookOpen className="w-3.5 h-3.5" />
                            {(book.readingProgressPercent || 0) > 0 ? 'Continue' : 'Read'}
                          </button>
                          {book.audioStatus === 'ready' && (
                            <button
                              onClick={() => onListenBook(book)}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E1B18] dark:text-[#F5F0EA] hover:text-[#DC624C] cursor-pointer"
                            >
                              <Headphones className="w-3.5 h-3.5" />
                              Listen
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </ScrollReveal>
          )}

          {/* Section 2: Continue Listening */}
          <ScrollReveal>
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
                Continue Listening
              </h2>
              {continueListening.length > 0 && (
                <button
                  onClick={onGoLibrary}
                  className="text-sm font-medium text-[#C8503B] dark:text-[#F07F68] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  View all <ChevronRight className="w-4 h-4" />
                </button>
              )}
            </div>

            {continueListening.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {continueListening.map((book) => (
                  <div
                    key={book.id}
                    className="bg-white dark:bg-[#1E1B18] rounded-3xl p-4 sm:p-5 flex items-center gap-4 shadow-[0_8px_28px_-16px_rgba(30,27,24,0.14)] hover:shadow-[0_12px_32px_-16px_rgba(30,27,24,0.22)] transition-shadow"
                  >
                    <button
                      onClick={() => onOpenBook(book)}
                      className="relative shrink-0 cursor-pointer group"
                    >
                      <BookCover
                        src={book.coverUrl}
                        title={book.title}
                        className="w-20 h-24 sm:w-24 sm:h-28"
                        roundedClass="rounded-2xl"
                      />
                    </button>

                    <div className="flex-1 min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#DC624C] dark:text-[#F07F68] mb-1">
                        {book.audioMode === 'immersive' ? 'Immersive' : 'Natural'} · {book.voiceName}
                      </p>
                      <button
                        onClick={() => onOpenBook(book)}
                        className="text-left w-full cursor-pointer"
                      >
                        <h3 className="text-base font-semibold text-[#1E1B18] dark:text-[#F5F0EA] truncate">
                          {book.title}
                        </h3>
                        <p className="text-xs text-[#6F675E] dark:text-[#A89F95] truncate mt-0.5">
                          {book.author}
                        </p>
                      </button>

                      <div className="mt-3 flex items-center gap-3">
                        <div className="flex-1 h-1.5 rounded-full bg-[#EFE7DC] dark:bg-[#2F2A24] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#DC624C] dark:bg-[#F07F68]"
                            style={{ width: `${Math.max(4, book.progressPercent || 0)}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-[#6F675E] dark:text-[#A89F95]">
                          {book.progressPercent || 0}%
                        </span>
                      </div>

                      <div className="mt-3 flex items-center gap-3">
                        <button
                          onClick={() => onListenBook(book)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#DC624C] hover:bg-[#C8503B] text-white text-xs font-semibold transition-colors cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          Listen
                        </button>
                        <span className="text-xs text-[#6F675E] dark:text-[#A89F95] tabular-nums">
                          {formatDurationHuman(book.actualDurationSec || book.estimatedDurationSec)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-white/80 dark:bg-[#1E1B18] rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-[#E7DFD5]/70 dark:border-[#2A2520]">
                <div>
                  <p className="text-sm font-medium text-[#1E1B18] dark:text-[#F5F0EA]">
                    No narrated audiobook is ready to resume yet.
                  </p>
                  <p className="text-xs text-[#6F675E] dark:text-[#A89F95] mt-1">
                    Open a book in My Books to choose a voice and generate its narration.
                  </p>
                </div>
                <button
                  onClick={onGoLibrary}
                  className="px-5 py-2.5 rounded-2xl bg-[#F3ECE3] dark:bg-[#2A2520] text-[#1E1B18] dark:text-[#F5F0EA] text-xs font-semibold hover:opacity-90 cursor-pointer whitespace-nowrap"
                >
                  Open My Books
                </button>
              </div>
            )}
          </section>
          </ScrollReveal>

          {/* Section 2: My Books */}
          <ScrollReveal delayMs={80}>
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
                My Books
              </h2>
              <button
                onClick={onGoLibrary}
                className="text-sm font-medium text-[#C8503B] dark:text-[#F07F68] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                See library <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-5">
              {recentlyAdded.map((book) => (
                <button
                  key={book.id}
                  onClick={() => onOpenBook(book)}
                  className="group text-left bg-white dark:bg-[#1E1B18] rounded-3xl p-3 shadow-[0_8px_24px_-16px_rgba(30,27,24,0.14)] hover:shadow-[0_14px_30px_-16px_rgba(30,27,24,0.22)] transition-all cursor-pointer"
                >
                  <div className="relative mb-3">
                    <BookCover
                      src={book.coverUrl}
                      title={book.title}
                      className="w-full aspect-[3/4]"
                      roundedClass="rounded-2xl"
                      shadow={false}
                    />
                    {book.audioStatus === 'ready' && (
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          onListenBook(book);
                        }}
                        className="absolute bottom-2.5 right-2.5 w-9 h-9 rounded-full bg-white/95 dark:bg-[#1E1B18]/95 text-[#DC624C] dark:text-[#F07F68] flex items-center justify-center shadow-md transition-transform group-hover:scale-105"
                      >
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-[#1E1B18] dark:text-[#F5F0EA] truncate">
                    {book.title}
                  </p>
                  <p className="text-xs text-[#6F675E] dark:text-[#A89F95] truncate mt-0.5">
                    {book.author}
                  </p>
                  <p className="text-[11px] text-[#6F675E] dark:text-[#A89F95] mt-1.5">
                    {book.processingStatus === 'processing'
                      ? 'Processing'
                      : book.processingStatus === 'error'
                      ? 'Needs retry'
                      : book.audioStatus === 'ready'
                      ? 'Ready to listen'
                      : 'Ready to narrate'}
                  </p>
                </button>
              ))}
            </div>
          </section>
          </ScrollReveal>

          {/* Recently Completed (shown only when finished books exist) */}
          {recentlyCompleted.length > 0 && (
            <ScrollReveal delayMs={120}>
            <section className="space-y-4">
              <h2 className="font-display text-2xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
                Recently Completed
              </h2>
              <div className="divide-y divide-[#E7DFD5] dark:divide-[#26211C] bg-white dark:bg-[#1E1B18] rounded-3xl px-5">
                {recentlyCompleted.map((book) => (
                  <button
                    key={book.id}
                    onClick={() => onOpenBook(book)}
                    className="w-full py-4 flex items-center gap-4 text-left cursor-pointer hover:opacity-85 transition-opacity"
                  >
                    <BookCover src={book.coverUrl} title={book.title} className="w-12 h-14" roundedClass="rounded-xl" shadow={false} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-[#1E1B18] dark:text-[#F5F0EA] truncate">{book.title}</p>
                      <p className="text-xs text-[#6F675E] dark:text-[#A89F95] truncate">{book.author}</p>
                    </div>
                    <span className="text-xs text-[#6F675E] dark:text-[#A89F95] tabular-nums">Finished</span>
                  </button>
                ))}
              </div>
            </section>
            </ScrollReveal>
          )}
        </>
      )}
    </div>
  );
};
