import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { SubscriptionProvider } from './contexts/SubscriptionContext';
import { PlayerProvider, usePlayer } from './contexts/PlayerContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell } from './components/AppShell';
import { OfflineIndicator } from './components/OfflineIndicator';
import { Preloader } from './components/Preloader';
import { PageSkeleton } from './components/PageSkeleton';
import { LandingPage } from './pages/LandingPage';
import { HomePage } from './pages/HomePage';
import { LibraryPage } from './pages/LibraryPage';
import { CreateBookPage } from './pages/CreateBookPage';
import { BookDetailPage } from './pages/BookDetailPage';
import { ReaderPage } from './pages/ReaderPage';
import { GenerateAudioPage } from './pages/GenerateAudioPage';
import { PlayerPage } from './pages/PlayerPage';
import { ProfilePage } from './pages/ProfilePage';
import { SubscriptionPage } from './pages/SubscriptionPage';
import { AdminPage } from './pages/AdminPage';
import {
  deleteBookAudioOnly,
  deleteBookCompletely,
  deleteBookReadingContentOnly,
  listBookChapters,
  listUserBooks,
  updateBookChapterTitle,
  updateBookMetadata,
  updateBookPlaybackState,
} from './services/libraryService';
import { flushPendingProgressQueue } from './services/syncService';
import type { CreateBookDestination } from './pages/CreateBookPage';
import type { AppView, BookChapterRecord, BookRecord } from './types/audiory';

const AudioryWorkspace: React.FC = () => {
  const { user, profile, authReady, isAdmin, signOutUser } = useAuth();
  const { loadAndPlay, activeBook, closePlayer, updateActiveBookMeta } = usePlayer();

  const [view, setView] = useState<AppView>('home');
  const [pageLoading, setPageLoading] = useState(false);
  const navTimerRef = useRef<number | null>(null);
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [loadingBooks, setLoadingBooks] = useState(false);
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [chapters, setChapters] = useState<BookChapterRecord[]>([]);
  const [loadingChapters, setLoadingChapters] = useState(false);
  const [readerJump, setReaderJump] = useState<{ chapterIndex?: number; blockIndex?: number }>({});

  const navigateToView = useCallback(
    (nextView: AppView) => {
      if (nextView === view) return;
      if (navTimerRef.current !== null) {
        window.clearTimeout(navTimerRef.current);
      }
      setView(nextView);
      setPageLoading(true);
      window.scrollTo({ top: 0, behavior: 'auto' });
      navTimerRef.current = window.setTimeout(() => {
        setPageLoading(false);
        navTimerRef.current = null;
      }, 360);
    },
    [view],
  );

  useEffect(() => {
    return () => {
      if (navTimerRef.current !== null) {
        window.clearTimeout(navTimerRef.current);
      }
    };
  }, []);

  const selectedBook = books.find((b) => b.id === selectedBookId) || null;

  const refreshBooks = useCallback(async (): Promise<BookRecord[]> => {
    if (!user) {
      setBooks([]);
      return [];
    }
    setLoadingBooks(true);
    try {
      const list = await listUserBooks(user.uid);
      setBooks(list);
      return list;
    } catch (err) {
      console.error('Failed to load books:', err);
      return [];
    } finally {
      setLoadingBooks(false);
    }
  }, [user]);

  const loadChapters = useCallback(
    async (bookId: string): Promise<BookChapterRecord[]> => {
      if (!user) return [];
      setLoadingChapters(true);
      try {
        const list = await listBookChapters(user.uid, bookId);
        setChapters(list);
        return list;
      } catch (err) {
        console.error('Failed to load chapters:', err);
        setChapters([]);
        return [];
      } finally {
        setLoadingChapters(false);
      }
    },
    [user],
  );

  useEffect(() => {
    if (authReady && user) {
      refreshBooks();
      flushPendingProgressQueue().catch(() => undefined);
    } else if (authReady && !user) {
      setBooks([]);
      setSelectedBookId(null);
      setChapters([]);
      setView('home');
    }
  }, [authReady, user, refreshBooks]);

  const handleOpenBook = async (book: BookRecord) => {
    setSelectedBookId(book.id);
    navigateToView('book-detail');
    await loadChapters(book.id);
  };

  const handleReadBook = (book: BookRecord, chapterIdx?: number, blockIdx?: number) => {
    setSelectedBookId(book.id);
    setReaderJump({ chapterIndex: chapterIdx, blockIndex: blockIdx });
    navigateToView('reader');
  };

  const handleListenBook = async (book: BookRecord, chapterIdx?: number, positionSec?: number) => {
    setSelectedBookId(book.id);
    const chList =
      selectedBookId === book.id && chapters.length > 0
        ? chapters
        : await loadChapters(book.id);
    await loadAndPlay(book, chList, chapterIdx, positionSec);
    navigateToView('player');
  };

  const handleGenerateBook = async (book: BookRecord) => {
    setSelectedBookId(book.id);
    navigateToView('generate');
    await loadChapters(book.id);
  };

  const handleToggleLike = async (book: BookRecord) => {
    const nextLiked = !book.isLiked;
    setBooks((prev) => prev.map((b) => (b.id === book.id ? { ...b, isLiked: nextLiked } : b)));
    if (activeBook?.id === book.id) {
      updateActiveBookMeta({ isLiked: nextLiked });
    }
    await updateBookPlaybackState(book.id, { isLiked: nextLiked }).catch(() => undefined);
  };

  const handleToggleFinished = async (book: BookRecord) => {
    const nextFinished = !book.isFinished;
    setBooks((prev) =>
      prev.map((b) =>
        b.id === book.id
          ? { ...b, isFinished: nextFinished, progressPercent: nextFinished ? 100 : b.progressPercent }
          : b,
      ),
    );
    await updateBookPlaybackState(book.id, {
      isFinished: nextFinished,
      ...(nextFinished ? { progressPercent: 100 } : {}),
    }).catch(() => undefined);
  };

  const handleDeleteAudioOnly = async (book: BookRecord) => {
    if (!user) return;
    if (activeBook?.id === book.id) {
      closePlayer();
    }
    await deleteBookAudioOnly(user.uid, book.id);
    await Promise.all([refreshBooks(), loadChapters(book.id)]);
  };

  const handleDeleteReadingOnly = async (book: BookRecord) => {
    if (!user) return;
    await deleteBookReadingContentOnly(
      user.uid,
      book.id,
      book.originalFileId,
      book.originalFileExt,
    );
    await refreshBooks();
  };

  const handleDeleteBook = async (book: BookRecord) => {
    if (!user) return;
    if (activeBook?.id === book.id) {
      closePlayer();
    }
    await deleteBookCompletely(user.uid, book.id, book.originalFileId, book.originalFileExt);
    setBooks((prev) => prev.filter((b) => b.id !== book.id));
    if (selectedBookId === book.id) {
      setSelectedBookId(null);
      setChapters([]);
      navigateToView('library');
    }
  };

  const handleBookCreated = async (bookId: string, destination: CreateBookDestination) => {
    const list = await refreshBooks();
    setSelectedBookId(bookId);
    await loadChapters(bookId);
    const exists = list.some((b) => b.id === bookId);
    if (destination === 'read' && exists) {
      setReaderJump({ chapterIndex: 0, blockIndex: 0 });
      navigateToView('reader');
    } else if (destination === 'generate' && exists) {
      navigateToView('generate');
    } else {
      navigateToView('book-detail');
    }
  };

  if (profile?.isDisabled) {
    return (
      <>
        <Preloader ready={authReady} />
        <div className="min-h-screen bg-[#FAF6F1] dark:bg-[#141210] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white dark:bg-[#1E1B18] rounded-3xl p-8 text-center space-y-4 shadow-lg">
            <h1 className="font-display text-2xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
              Account Disabled
            </h1>
            <p className="text-sm text-[#6F675E] dark:text-[#A89F95] leading-relaxed">
              Your Audiory account has been temporarily disabled by an administrator. Please contact support if you believe this is a mistake.
            </p>
            <button
              onClick={signOutUser}
              className="w-full py-3 rounded-2xl bg-[#DC624C] text-white text-sm font-semibold cursor-pointer"
            >
              Sign out
            </button>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <Preloader ready={authReady} />
      <OfflineIndicator />
      {!authReady ? null : !user ? (
        <LandingPage />
      ) : (
        <AppShell activeView={view} onNavigate={navigateToView}>
      {pageLoading ? (
        <PageSkeleton view={view} />
      ) : (
      <div className="audiory-rise">
      {view === 'home' && (
        <HomePage
          books={books}
          loading={loadingBooks}
          onOpenBook={handleOpenBook}
          onReadBook={(b) => handleReadBook(b)}
          onListenBook={(b) => handleListenBook(b)}
          onGoCreate={() => navigateToView('create')}
          onGoLibrary={() => navigateToView('library')}
          onGoSubscription={() => navigateToView('subscription')}
        />
      )}

      {view === 'library' && (
        <LibraryPage
          books={books}
          loading={loadingBooks}
          onOpenBook={handleOpenBook}
          onReadBook={(b) => handleReadBook(b)}
          onListenBook={(b) => handleListenBook(b)}
          onGenerateBook={handleGenerateBook}
          onToggleLike={handleToggleLike}
          onToggleFinished={handleToggleFinished}
          onDeleteBook={handleDeleteBook}
          onGoCreate={() => navigateToView('create')}
        />
      )}

      {view === 'create' && (
        <CreateBookPage
          onBookCreated={handleBookCreated}
          onRefreshBooks={refreshBooks}
        />
      )}

      {view === 'book-detail' && selectedBook && (
        <BookDetailPage
          book={selectedBook}
          chapters={chapters}
          loadingChapters={loadingChapters}
          onBack={() => navigateToView('library')}
          onRead={(idx, blkIdx) => handleReadBook(selectedBook, idx, blkIdx)}
          onListen={(idx, posSec) => handleListenBook(selectedBook, idx, posSec)}
          onOpenGenerate={() => navigateToView('generate')}
          onToggleLike={() => handleToggleLike(selectedBook)}
          onSaveMeta={async (updates) => {
            await updateBookMetadata(selectedBook.id, updates);
            setBooks((prev) =>
              prev.map((b) => (b.id === selectedBook.id ? { ...b, ...updates } : b)),
            );
            if (activeBook?.id === selectedBook.id) updateActiveBookMeta(updates);
          }}
          onRenameChapter={async (chId, newTitle) => {
            await updateBookChapterTitle(selectedBook.id, chId, newTitle);
            setChapters((prev) =>
              prev.map((c) => (c.id === chId ? { ...c, title: newTitle } : c)),
            );
          }}
          onDeleteAudioOnly={() => handleDeleteAudioOnly(selectedBook)}
          onDeleteReadingOnly={() => handleDeleteReadingOnly(selectedBook)}
          onDelete={() => handleDeleteBook(selectedBook)}
        />
      )}

      {view === 'reader' && selectedBook && (
        <ReaderPage
          book={selectedBook}
          initialChapterIndex={readerJump.chapterIndex}
          initialBlockIndex={readerJump.blockIndex}
          onBack={() => navigateToView('book-detail')}
          onOpenGenerateAudio={(b) => handleGenerateBook(b)}
          onBookUpdated={(updated) => {
            setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
          }}
        />
      )}

      {view === 'generate' && selectedBook && (
        <GenerateAudioPage
          book={selectedBook}
          chapters={chapters}
          onBack={() => navigateToView('book-detail')}
          onGoSubscription={() => navigateToView('subscription')}
          onRefreshBook={async () => {
            await Promise.all([refreshBooks(), loadChapters(selectedBook.id)]);
          }}
          onListenNow={async () => {
            const freshList = await refreshBooks();
            const freshBook = freshList.find((b) => b.id === selectedBook.id) || selectedBook;
            const freshChapters = await loadChapters(selectedBook.id);
            const firstReadyIdx = Math.max(0, freshChapters.findIndex((c) => c.audioReady));
            await loadAndPlay(freshBook, freshChapters, firstReadyIdx, 0);
            navigateToView('player');
          }}
        />
      )}

      {view === 'player' && (
        <PlayerPage
          onMinimize={() => navigateToView(selectedBook ? 'book-detail' : 'library')}
          onToggleLike={() => {
            if (activeBook) handleToggleLike(activeBook);
          }}
        />
      )}

      {view === 'profile' && (
        <ProfilePage
          bookCount={books.length}
          onGoAdmin={() => navigateToView('admin')}
          onGoSubscription={() => navigateToView('subscription')}
        />
      )}

      {view === 'subscription' && <SubscriptionPage />}

      {view === 'admin' && isAdmin && (
        <AdminPage onBack={() => navigateToView('profile')} />
      )}
      </div>
      )}
    </AppShell>
      )}
    </>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <SubscriptionProvider>
          <PlayerProvider>
            <AudioryWorkspace />
          </PlayerProvider>
        </SubscriptionProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
