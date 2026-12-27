import React, { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { SubscriptionProvider } from './contexts/SubscriptionContext';
import { PlayerProvider, usePlayer } from './contexts/PlayerContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell } from './components/AppShell';
import { OfflineIndicator } from './components/OfflineIndicator';
import { LandingPage } from './pages/LandingPage';
import { HomePage } from './pages/HomePage';
import { LibraryPage } from './pages/LibraryPage';
import { CreateBookPage } from './pages/CreateBookPage';
import { BookDetailPage } from './pages/BookDetailPage';
import { GenerateAudioPage } from './pages/GenerateAudioPage';
import { PlayerPage } from './pages/PlayerPage';
import { ProfilePage } from './pages/ProfilePage';
import { SubscriptionPage } from './pages/SubscriptionPage';
import { AdminPage } from './pages/AdminPage';
import {
  deleteBookCompletely,
  listBookChapters,
  listUserBooks,
  updateBookChapterTitle,
  updateBookMetadata,
  updateBookPlaybackState,
} from './services/libraryService';
import { flushPendingProgressQueue } from './services/syncService';
import type { AppView, BookChapterRecord, BookRecord } from './types/audiory';

const AudioryWorkspace: React.FC = () => {
  const { user, profile, authReady, isAdmin, signOutUser } = useAuth();
  const { loadAndPlay, activeBook, closePlayer, updateActiveBookMeta } = usePlayer();

  const [view, setView] = useState<AppView>('home');
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [loadingBooks, setLoadingBooks] = useState(false);
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [chapters, setChapters] = useState<BookChapterRecord[]>([]);
  const [loadingChapters, setLoadingChapters] = useState(false);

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
    setView('book-detail');
    await loadChapters(book.id);
  };

  const handleListenBook = async (book: BookRecord, chapterIdx?: number, positionSec?: number) => {
    setSelectedBookId(book.id);
    const chList =
      selectedBookId === book.id && chapters.length > 0
        ? chapters
        : await loadChapters(book.id);
    await loadAndPlay(book, chList, chapterIdx, positionSec);
    setView('player');
  };

  const handleGenerateBook = async (book: BookRecord) => {
    setSelectedBookId(book.id);
    await loadChapters(book.id);
    setView('generate');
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

  const handleDeleteBook = async (book: BookRecord) => {
    if (!user) return;
    if (activeBook?.id === book.id) {
      closePlayer();
    }
    await deleteBookCompletely(user.uid, book.id);
    setBooks((prev) => prev.filter((b) => b.id !== book.id));
    if (selectedBookId === book.id) {
      setSelectedBookId(null);
      setChapters([]);
      setView('library');
    }
  };

  const handleBookCreated = async (bookId: string, goToGenerate: boolean) => {
    const list = await refreshBooks();
    setSelectedBookId(bookId);
    await loadChapters(bookId);
    if (goToGenerate && list.some((b) => b.id === bookId)) {
      setView('generate');
    } else {
      setView('book-detail');
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAF6F1] dark:bg-[#141210] flex items-center justify-center">
        <Loader2 className="w-7 h-7 text-[#DC624C] animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <OfflineIndicator />
        <LandingPage />
      </>
    );
  }

  if (profile?.isDisabled) {
    return (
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
    );
  }

  return (
    <>
      <OfflineIndicator />
      <AppShell activeView={view} onNavigate={setView}>
      {view === 'home' && (
        <HomePage
          books={books}
          loading={loadingBooks}
          onOpenBook={handleOpenBook}
          onListenBook={(b) => handleListenBook(b)}
          onGoCreate={() => setView('create')}
          onGoLibrary={() => setView('library')}
          onGoSubscription={() => setView('subscription')}
        />
      )}

      {view === 'library' && (
        <LibraryPage
          books={books}
          loading={loadingBooks}
          onOpenBook={handleOpenBook}
          onListenBook={(b) => handleListenBook(b)}
          onGenerateBook={handleGenerateBook}
          onToggleLike={handleToggleLike}
          onToggleFinished={handleToggleFinished}
          onDeleteBook={handleDeleteBook}
          onGoCreate={() => setView('create')}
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
          onBack={() => setView('library')}
          onListen={(idx, posSec) => handleListenBook(selectedBook, idx, posSec)}
          onOpenGenerate={() => setView('generate')}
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
          onDelete={() => handleDeleteBook(selectedBook)}
        />
      )}

      {view === 'generate' && selectedBook && (
        <GenerateAudioPage
          book={selectedBook}
          chapters={chapters}
          onBack={() => setView('book-detail')}
          onGoSubscription={() => setView('subscription')}
          onRefreshBook={async () => {
            await Promise.all([refreshBooks(), loadChapters(selectedBook.id)]);
          }}
          onListenNow={async () => {
            const freshList = await refreshBooks();
            const freshBook = freshList.find((b) => b.id === selectedBook.id) || selectedBook;
            const freshChapters = await loadChapters(selectedBook.id);
            const firstReadyIdx = Math.max(0, freshChapters.findIndex((c) => c.audioReady));
            await loadAndPlay(freshBook, freshChapters, firstReadyIdx, 0);
            setView('player');
          }}
        />
      )}

      {view === 'player' && (
        <PlayerPage
          onMinimize={() => setView(selectedBook ? 'book-detail' : 'library')}
          onToggleLike={() => {
            if (activeBook) handleToggleLike(activeBook);
          }}
        />
      )}

      {view === 'profile' && (
        <ProfilePage
          bookCount={books.length}
          onGoAdmin={() => setView('admin')}
          onGoSubscription={() => setView('subscription')}
        />
      )}

      {view === 'subscription' && <SubscriptionPage />}

      {view === 'admin' && isAdmin && (
        <AdminPage onBack={() => setView('profile')} />
      )}
    </AppShell>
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
