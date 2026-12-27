import React from 'react';
import {
  Home,
  Library,
  PlusCircle,
  User,
  Shield,
  Headphones,
  Moon,
  Sun,
  Play,
  Pause,
  X,
  CreditCard,
  Compass,
  Bell,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { usePlayer } from '../contexts/PlayerContext';
import { BookCover } from './BookCover';
import { PWAInstallButton } from './PWAInstallButton';
import type { AppView } from '../types/audiory';

interface AppShellProps {
  activeView: AppView;
  unreadNotifications?: number;
  onNavigate: (view: AppView) => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeView,
  unreadNotifications = 0,
  onNavigate,
  children,
}) => {
  const { user, profile, isAdmin, theme, toggleTheme } = useAuth();
  const {
    activeBook,
    currentChapter,
    isPlaying,
    currentTime,
    duration,
    togglePlayPause,
    closePlayer,
  } = usePlayer();

  const navItems: Array<{ id: AppView; label: string; mobileLabel: string; icon: React.ElementType }> = [
    { id: 'home', label: 'Home', mobileLabel: 'Home', icon: Home },
    { id: 'community', label: 'Community', mobileLabel: 'Community', icon: Compass },
    { id: 'library', label: 'My Books', mobileLabel: 'Library', icon: Library },
    { id: 'create', label: 'Add Book', mobileLabel: 'Add', icon: PlusCircle },
    { id: 'profile', label: 'Profile', mobileLabel: 'Profile', icon: User },
  ];

  const isNavActive = (id: AppView) => {
    if (activeView === id) return true;
    if (
      id === 'library' &&
      (activeView === 'book-detail' || activeView === 'generate' || activeView === 'reader')
    ) {
      return true;
    }
    if (
      id === 'community' &&
      (activeView === 'post-detail' ||
        activeView === 'article-editor' ||
        activeView === 'creator-profile' ||
        activeView === 'publication')
    ) {
      return true;
    }
    return false;
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const showMiniPlayer = Boolean(activeBook && activeView !== 'player' && activeView !== 'reader');

  if (activeView === 'reader') {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen bg-[#FAF6F1] dark:bg-[#141210] text-[#1E1B18] dark:text-[#F5F0EA] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 bg-[#F4EDE4]/90 dark:bg-[#191613] border-r border-[#E7DFD5] dark:border-[#28231E] px-4 py-6 z-30">
        <button
          onClick={() => onNavigate('home')}
          className="flex items-center gap-3 px-3 mb-9 text-left cursor-pointer"
        >
          <span className="w-9 h-9 rounded-xl bg-[#DC624C] text-white flex items-center justify-center shadow-sm">
            <Headphones className="w-4 h-4" />
          </span>
          <span className="font-display text-2xl font-semibold tracking-tight">Audiory</span>
        </button>

        <nav className="flex-1 space-y-1">
          {navItems.map((item) => {
            const active = isNavActive(item.id);
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-[#24201C] text-[#DC624C] dark:text-[#F07F68] shadow-[0_4px_16px_-8px_rgba(30,27,24,0.16)]'
                    : 'text-[#6F675E] dark:text-[#A89F95] hover:text-[#1E1B18] dark:hover:text-[#F5F0EA] hover:bg-white/60 dark:hover:bg-[#201C18]'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" strokeWidth={active ? 2.2 : 1.8} />
                <span className="whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}

          <button
            onClick={() => onNavigate('notifications')}
            className={`w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-2xl text-sm font-medium transition-colors cursor-pointer ${
              activeView === 'notifications'
                ? 'bg-white dark:bg-[#24201C] text-[#DC624C] dark:text-[#F07F68] shadow-[0_4px_16px_-8px_rgba(30,27,24,0.16)]'
                : 'text-[#6F675E] dark:text-[#A89F95] hover:text-[#1E1B18] dark:hover:text-[#F5F0EA] hover:bg-white/60 dark:hover:bg-[#201C18]'
            }`}
          >
            <span className="flex items-center gap-3">
              <Bell className="w-5 h-5 shrink-0" strokeWidth={activeView === 'notifications' ? 2.2 : 1.8} />
              <span className="whitespace-nowrap">Notifications</span>
            </span>
            {unreadNotifications > 0 && (
              <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#DC624C] text-white text-[11px] font-mono font-semibold flex items-center justify-center">
                {unreadNotifications > 99 ? '99+' : unreadNotifications}
              </span>
            )}
          </button>

          <button
            onClick={() => onNavigate('subscription')}
            className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl text-sm font-medium transition-colors cursor-pointer ${
              activeView === 'subscription'
                ? 'bg-white dark:bg-[#24201C] text-[#DC624C] dark:text-[#F07F68] shadow-[0_4px_16px_-8px_rgba(30,27,24,0.16)]'
                : 'text-[#6F675E] dark:text-[#A89F95] hover:text-[#1E1B18] dark:hover:text-[#F5F0EA] hover:bg-white/60 dark:hover:bg-[#201C18]'
            }`}
          >
            <CreditCard className="w-5 h-5 shrink-0" strokeWidth={activeView === 'subscription' ? 2.2 : 1.8} />
            <span className="whitespace-nowrap">Subscription</span>
          </button>

          {isAdmin && (
            <button
              onClick={() => onNavigate('admin')}
              className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl text-sm font-medium transition-colors cursor-pointer mt-2 ${
                activeView === 'admin'
                  ? 'bg-white dark:bg-[#24201C] text-[#DC624C] dark:text-[#F07F68] shadow-sm'
                  : 'text-[#6F675E] dark:text-[#A89F95] hover:text-[#1E1B18] dark:hover:text-[#F5F0EA] hover:bg-white/60 dark:hover:bg-[#201C18]'
              }`}
            >
              <Shield className="w-5 h-5 shrink-0" />
              <span className="whitespace-nowrap">Admin</span>
            </button>
          )}
        </nav>

        <div className="pt-4 border-t border-[#E7DFD5] dark:border-[#28231E] space-y-2">
          <PWAInstallButton compact />
          <button
            onClick={toggleTheme}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm text-[#6F675E] dark:text-[#A89F95] hover:bg-white/60 dark:hover:bg-[#201C18] transition-colors cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            <span>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
          </button>

          <button
            onClick={() => onNavigate('profile')}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl hover:bg-white/60 dark:hover:bg-[#201C18] transition-colors text-left cursor-pointer"
          >
            <div className="w-9 h-9 rounded-full bg-[#E8DDD0] dark:bg-[#2C2621] flex items-center justify-center overflow-hidden shrink-0">
              {user?.photoURL ? (
                <img src={user.photoURL} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              ) : (
                <User className="w-4 h-4 text-[#6F675E]" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium truncate">{profile?.displayName || user?.displayName || 'Listener'}</p>
              <p className="text-xs text-[#6F675E] dark:text-[#A89F95] truncate">Private library</p>
            </div>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Compact Mobile Header (keeps aggregate sticky <= 15%) */}
        <header className="lg:hidden sticky top-0 z-20 h-13 px-4 flex items-center justify-between bg-[#FAF6F1]/92 dark:bg-[#141210]/92 backdrop-blur-md border-b border-[#E7DFD5]/70 dark:border-[#26211C]">
          <button onClick={() => onNavigate('home')} className="flex items-center gap-2 cursor-pointer">
            <span className="w-7 h-7 rounded-lg bg-[#DC624C] text-white flex items-center justify-center">
              <Headphones className="w-3.5 h-3.5" />
            </span>
            <span className="font-display text-lg font-semibold">Audiory</span>
          </button>
          <div className="flex items-center gap-1">
            <button
              onClick={() => onNavigate('notifications')}
              aria-label="Notifications"
              className="relative w-10 h-10 rounded-full flex items-center justify-center text-[#6F675E] dark:text-[#A89F95] cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#DC624C]" />
              )}
            </button>
            <button
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="w-10 h-10 rounded-full flex items-center justify-center text-[#6F675E] dark:text-[#A89F95] cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main
          className={`flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 py-6 lg:py-9 ${
            showMiniPlayer ? 'pb-40 lg:pb-28' : 'pb-24 lg:pb-12'
          }`}
        >
          {children}
        </main>
      </div>

      {/* Persistent Mini-Player */}
      {showMiniPlayer && activeBook && (
        <div
          className={`fixed left-0 right-0 z-40 px-3 sm:px-6 lg:pl-[17.5rem] lg:pr-8 ${
            'bottom-[4.5rem] lg:bottom-5'
          }`}
        >
          <div className="max-w-4xl mx-auto bg-white/95 dark:bg-[#221E1A]/95 backdrop-blur-md rounded-2xl shadow-[0_14px_40px_-14px_rgba(30,27,24,0.28)] border border-[#E7DFD5]/80 dark:border-[#312B25] overflow-hidden">
            <div className="h-[2px] w-full bg-[#EFE7DC] dark:bg-[#322C26]">
              <div
                className="h-full bg-[#DC624C] dark:bg-[#F07F68] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="px-3 py-2.5 flex items-center gap-3">
              <button
                onClick={() => onNavigate('player')}
                className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
              >
                <BookCover
                  src={activeBook.coverUrl}
                  title={activeBook.title}
                  className="w-11 h-11"
                  roundedClass="rounded-xl"
                  shadow={false}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#1E1B18] dark:text-[#F5F0EA] truncate">
                    {activeBook.title}
                  </p>
                  <p className="text-xs text-[#6F675E] dark:text-[#A89F95] truncate">
                    {currentChapter?.title || activeBook.author}
                  </p>
                </div>
              </button>

              <button
                onClick={togglePlayPause}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="w-11 h-11 rounded-full bg-[#DC624C] hover:bg-[#C8503B] text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
              </button>

              <button
                onClick={closePlayer}
                aria-label="Dismiss mini player"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[#6F675E] dark:text-[#A89F95] hover:bg-[#F2EAE0] dark:hover:bg-[#302A25] transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#FAF6F1]/95 dark:bg-[#191613]/95 backdrop-blur-md border-t border-[#E7DFD5] dark:border-[#28231E] pb-safe">
        <div className="grid grid-cols-5 items-center h-16 px-1">
          {navItems.map((item) => {
            const active = isNavActive(item.id);
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-1 rounded-xl transition-colors cursor-pointer ${
                  active
                    ? 'text-[#DC624C] dark:text-[#F07F68]'
                    : 'text-[#6F675E] dark:text-[#A89F95]'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={active ? 2.3 : 1.8} />
                <span className="text-[11px] font-medium whitespace-nowrap">{item.mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
