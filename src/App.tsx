import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Headphones, Moon, Sun } from 'lucide-react';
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
import { CommunityPage } from './pages/CommunityPage';
import { PostDetailPage } from './pages/PostDetailPage';
import { ArticleEditorPage } from './pages/ArticleEditorPage';
import { CreatorProfilePage } from './pages/CreatorProfilePage';
import { PublicationPage } from './pages/PublicationPage';
import { NotificationsPage } from './pages/NotificationsPage';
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
import { listUserNotifications } from './services/communityService';
import type { CreateBookDestination } from './pages/CreateBookPage';
import type { AppView, BookChapterRecord, BookRecord } from './types/audiory';
import type { CommunityPost } from './types/community';

function readInitialDeepLink(): {
  view: AppView;
  postId: string | null;
  creatorUsername: string | null;
  publicationSlug: string | null;
} {
  if (typeof window === 'undefined') {
    return { view: 'home', postId: null, creatorUsername: null, publicationSlug: null };
  }
  const params = new URLSearchParams(window.location.search);
  const qPost = params.get('post');
  const qUser = params.get('u');
  const qPub = params.get('pub');
  const qView = params.get('view');

  if (qPost) return { view: 'post-detail', postId: qPost, creatorUsername: null, publicationSlug: null };
  if (qUser) return { view: 'creator-profile', postId: null, creatorUsername: qUser, publicationSlug: null };
  if (qPub) return { view: 'publication', postId: null, creatorUsername: null, publicationSlug: qPub };
  if (qView === 'community') return { view: 'community', postId: null, creatorUsername: null, publicationSlug: null };

  const path = window.location.pathname.replace(/\/+$/, '');
  const postMatch = path.match(/^\/post\/([^/]+)$/);
  if (postMatch) return { view: 'post-detail', postId: decodeURIComponent(postMatch[1]), creatorUsername: null, publicationSlug: null };
  const userMatch = path.match(/^\/u\/([^/]+)$/);
  if (userMatch) return { view: 'creator-profile', postId: null, creatorUsername: decodeURIComponent(userMatch[1]), publicationSlug: null };
  const pubMatch = path.match(/^\/pub\/([^/]+)$/);
  if (pubMatch) return { view: 'publication', postId: null, creatorUsername: null, publicationSlug: decodeURIComponent(pubMatch[1]) };
  if (path === '/community') return { view: 'community', postId: null, creatorUsername: null, publicationSlug: null };

  return { view: 'home', postId: null, creatorUsername: null, publicationSlug: null };
}

const isPublicCommunityView = (v: AppView): boolean =>
  v === 'community' || v === 'post-detail' || v === 'publication' || v === 'creator-profile';

const AudioryWorkspace: React.FC = () => {
  const { user, profile, authReady, isAdmin, signOutUser, theme, toggleTheme } = useAuth();
  const { loadAndPlay, activeBook, closePlayer, updateActiveBookMeta } = usePlayer();

  const initialLink = useRef(readInitialDeepLink()).current;
  const [view, setView] = useState<AppView>(initialLink.view);
  const [openAuthOnLanding, setOpenAuthOnLanding] = useState(false);
  const [pageLoading, setPageLoading] = useState(false);
  const navTimerRef = useRef<number | null>(null);
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [loadingBooks, setLoadingBooks] = useState(false);
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [chapters, setChapters] = useState<BookChapterRecord[]>([]);
  const [loadingChapters, setLoadingChapters] = useState(false);
  const [readerJump, setReaderJump] = useState<{ chapterIndex?: number; blockIndex?: number }>({});

  // Community state
  const [selectedPostId, setSelectedPostId] = useState<string | null>(initialLink.postId);
  const [selectedCreatorUsername, setSelectedCreatorUsername] = useState<string | null>(
    initialLink.creatorUsername,
  );
  const [selectedPublicationSlug, setSelectedPublicationSlug] = useState<string | null>(
    initialLink.publicationSlug,
  );
  const [editingArticlePost, setEditingArticlePost] = useState<CommunityPost | null>(null);
  const [articleTargetPubId, setArticleTargetPubId] = useState<string | undefined>(undefined);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const syncUrl = useCallback(
    (
      nextView: AppView,
      opts?: { postId?: string | null; username?: string | null; pubSlug?: string | null },
    ) => {
      if (typeof window === 'undefined') return;
      let nextUrl = '/';
      if (nextView === 'community') nextUrl = '/?view=community';
      else if (nextView === 'post-detail' && opts?.postId)
        nextUrl = `/?post=${encodeURIComponent(opts.postId)}`;
      else if (nextView === 'creator-profile' && opts?.username)
        nextUrl = `/?u=${encodeURIComponent(opts.username)}`;
      else if (nextView === 'publication' && opts?.pubSlug)
        nextUrl = `/?pub=${encodeURIComponent(opts.pubSlug)}`;
      if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
        window.history.replaceState({}, '', nextUrl);
      }
    },
    [],
  );

  const navigateToView = useCallback(
    (nextView: AppView) => {
      if (nextView === view) return;
      if (navTimerRef.current !== null) {
        window.clearTimeout(navTimerRef.current);
      }
      setView(nextView);
      syncUrl(nextView);
      setPageLoading(true);
      window.scrollTo({ top: 0, behavior: 'auto' });
      navTimerRef.current = window.setTimeout(() => {
        setPageLoading(false);
        navTimerRef.current = null;
      }, 360);
    },
    [view, syncUrl],
  );

  const handleOpenPost = useCallback(
    (postId: string) => {
      setSelectedPostId(postId);
      setView('post-detail');
      syncUrl('post-detail', { postId });
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [syncUrl],
  );

  const handleOpenCreator = useCallback(
    (username: string) => {
      setSelectedCreatorUsername(username);
      setView('creator-profile');
      syncUrl('creator-profile', { username });
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [syncUrl],
  );

  const handleOpenPublication = useCallback(
    (slug: string) => {
      setSelectedPublicationSlug(slug);
      setView('publication');
      syncUrl('publication', { pubSlug: slug });
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [syncUrl],
  );

  const handleOpenArticleEditor = useCallback(
    (opts?: { post?: CommunityPost | null; publicationId?: string }) => {
      if (!user) {
        setOpenAuthOnLanding(true);
        navigateToView('home');
        return;
      }
      setEditingArticlePost(opts?.post || null);
      setArticleTargetPubId(opts?.publicationId);
      navigateToView('article-editor');
    },
    [user, navigateToView],
  );

  const handleRequireAuth = useCallback(() => {
    setOpenAuthOnLanding(true);
    setView('home');
    syncUrl('home');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [syncUrl]);

  const handleAuthModalHandled = useCallback(() => {
    setOpenAuthOnLanding(false);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const link = readInitialDeepLink();
      setSelectedPostId(link.postId);
      setSelectedCreatorUsername(link.creatorUsername);
      setSelectedPublicationSlug(link.publicationSlug);
      setView(link.view);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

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
      listUserNotifications(user.uid)
        .then((list) => setUnreadNotifications(list.filter((n) => !n.read).length))
        .catch(() => undefined);
    } else if (authReady && !user) {
      setBooks([]);
      setSelectedBookId(null);
      setChapters([]);
      setUnreadNotifications(0);
      setView((prev) => (isPublicCommunityView(prev) ? prev : 'home'));
    }
  }, [authReady, user, refreshBooks]);

  const handleBookUpdated = useCallback((updated: BookRecord) => {
    setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
  }, []);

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
      {!authReady ? null : !user && isPublicCommunityView(view) ? (
        <div className="min-h-screen bg-[#FAF6F1] dark:bg-[#141210] text-[#1E1B18] dark:text-[#F5F0EA] flex flex-col">
          <header className="sticky top-0 z-30 bg-[#FAF6F1]/90 dark:bg-[#141210]/90 backdrop-blur-md border-b border-[#E7DFD5]/80 dark:border-[#2B2621]">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
              <div className="flex items-center gap-6 min-w-0">
                <button
                  type="button"
                  onClick={() => navigateToView('home')}
                  className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span className="w-8 h-8 rounded-xl bg-[#DC624C] text-white flex items-center justify-center shadow-sm">
                    <Headphones className="w-4 h-4" />
                  </span>
                  <span className="font-display text-xl font-semibold tracking-tight">Audiory</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigateToView('community')}
                  className="text-sm font-semibold text-[#DC624C] dark:text-[#F07F68] whitespace-nowrap cursor-pointer"
                >
                  Community
                </button>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label="Toggle theme"
                  className="w-10 h-10 rounded-full flex items-center justify-center text-[#6F675E] dark:text-[#A89F95] hover:bg-[#EFE8DE] dark:hover:bg-[#24201C] transition-colors cursor-pointer"
                >
                  {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={handleRequireAuth}
                  className="px-4 sm:px-5 py-2 rounded-full bg-[#DC624C] hover:bg-[#C8503B] text-white text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer shadow-sm"
                >
                  Sign in
                </button>
              </div>
            </div>
          </header>
          <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 py-6 lg:py-9">
            {pageLoading ? (
              <PageSkeleton view={view} />
            ) : (
              <div className="audiory-rise">
                {view === 'community' && (
                  <CommunityPage
                    onOpenPost={handleOpenPost}
                    onOpenCreator={handleOpenCreator}
                    onOpenPublication={handleOpenPublication}
                    onOpenArticleEditor={(pubId) => handleOpenArticleEditor({ publicationId: pubId })}
                    onRequireAuth={handleRequireAuth}
                  />
                )}
                {view === 'post-detail' && selectedPostId && (
                  <PostDetailPage
                    postId={selectedPostId}
                    onBack={() => navigateToView('community')}
                    onOpenCreator={handleOpenCreator}
                    onOpenPublication={handleOpenPublication}
                    onEditArticle={(post) => handleOpenArticleEditor({ post })}
                    onOpenPost={handleOpenPost}
                    onRequireAuth={handleRequireAuth}
                  />
                )}
                {view === 'creator-profile' && (
                  <CreatorProfilePage
                    username={selectedCreatorUsername || undefined}
                    onBack={() => navigateToView('community')}
                    onOpenPost={handleOpenPost}
                    onOpenCreator={handleOpenCreator}
                    onOpenPublication={handleOpenPublication}
                    onEditArticle={(post) => handleOpenArticleEditor({ post })}
                    onRequireAuth={handleRequireAuth}
                  />
                )}
                {view === 'publication' && selectedPublicationSlug && (
                  <PublicationPage
                    slug={selectedPublicationSlug}
                    onBack={() => navigateToView('community')}
                    onOpenPost={handleOpenPost}
                    onOpenCreator={handleOpenCreator}
                    onWriteArticle={(pubId) => handleOpenArticleEditor({ publicationId: pubId })}
                    onRequireAuth={handleRequireAuth}
                  />
                )}
              </div>
            )}
          </main>
        </div>
      ) : !user ? (
        <LandingPage
          onOpenCommunity={() => navigateToView('community')}
          initialOpenAuth={openAuthOnLanding}
          onAuthModalHandled={handleAuthModalHandled}
        />
      ) : (
        <AppShell
          activeView={view}
          unreadNotifications={unreadNotifications}
          onNavigate={navigateToView}
        >
      {pageLoading ? (
        <PageSkeleton view={view} />
      ) : view === 'reader' ? (
        selectedBook ? (
          <ReaderPage
            book={selectedBook}
            initialChapterIndex={readerJump.chapterIndex}
            initialBlockIndex={readerJump.blockIndex}
            onBack={() => navigateToView('book-detail')}
            onOpenGenerateAudio={(b) => handleGenerateBook(b)}
            onBookUpdated={handleBookUpdated}
          />
        ) : (
          <div className="fixed inset-0 z-50 bg-[#FBF8F3] dark:bg-[#171513] flex items-center justify-center p-6">
            <div className="max-w-sm text-center space-y-4">
              <h2 className="font-serif text-2xl font-semibold text-[#23201C] dark:text-[#EAE2D6]">
                Select a book to read
              </h2>
              <button
                type="button"
                onClick={() => navigateToView('library')}
                className="px-5 py-2.5 rounded-xl bg-[#D96B52] text-white text-sm font-medium cursor-pointer"
              >
                Go to My Books
              </button>
            </div>
          </div>
        )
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

      {view === 'community' && (
        <CommunityPage
          onOpenPost={handleOpenPost}
          onOpenCreator={handleOpenCreator}
          onOpenPublication={handleOpenPublication}
          onOpenArticleEditor={(pubId) => handleOpenArticleEditor({ publicationId: pubId })}
        />
      )}

      {view === 'post-detail' && selectedPostId && (
        <PostDetailPage
          postId={selectedPostId}
          onBack={() => navigateToView('community')}
          onOpenCreator={handleOpenCreator}
          onOpenPublication={handleOpenPublication}
          onEditArticle={(post) => handleOpenArticleEditor({ post })}
          onOpenPost={handleOpenPost}
        />
      )}

      {view === 'article-editor' && (
        <ArticleEditorPage
          existingPost={editingArticlePost}
          initialPublicationId={articleTargetPubId}
          onBack={() => navigateToView('community')}
          onPublished={(postId) => handleOpenPost(postId)}
        />
      )}

      {view === 'creator-profile' && (
        <CreatorProfilePage
          username={selectedCreatorUsername || undefined}
          onBack={() => navigateToView('community')}
          onOpenPost={handleOpenPost}
          onOpenCreator={handleOpenCreator}
          onOpenPublication={handleOpenPublication}
          onEditArticle={(post) => handleOpenArticleEditor({ post })}
        />
      )}

      {view === 'publication' && selectedPublicationSlug && (
        <PublicationPage
          slug={selectedPublicationSlug}
          onBack={() => navigateToView('community')}
          onOpenPost={handleOpenPost}
          onOpenCreator={handleOpenCreator}
          onWriteArticle={(pubId) => handleOpenArticleEditor({ publicationId: pubId })}
        />
      )}

      {view === 'notifications' && (
        <NotificationsPage
          onOpenPost={handleOpenPost}
          onOpenCreator={handleOpenCreator}
          onOpenPublication={handleOpenPublication}
          onUnreadCountChange={setUnreadNotifications}
        />
      )}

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
