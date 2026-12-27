import React, { useEffect, useState } from 'react';
import { Headphones, Moon, Sun, ArrowRight, ShieldCheck, BookOpen, Volume2, Mail, X, Loader2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { HERO_IMAGE_URL } from '../services/firebase';
import { COVER_PRESETS } from '../types/audiory';
import { BookCover } from '../components/BookCover';
import { ScrollReveal } from '../components/ScrollReveal';

type AuthModalMode = 'signin' | 'register' | 'reset';

interface LandingPageProps {
  onOpenCommunity?: () => void;
  initialOpenAuth?: boolean;
  onAuthModalHandled?: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onOpenCommunity,
  initialOpenAuth = false,
  onAuthModalHandled,
}) => {
  const {
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    sendPasswordReset,
    authError,
    authNotice,
    clearAuthMessages,
    theme,
    toggleTheme,
  } = useAuth();

  const [authModalOpen, setAuthModalOpen] = useState(initialOpenAuth);
  const [authMode, setAuthMode] = useState<AuthModalMode>('signin');

  useEffect(() => {
    if (initialOpenAuth) {
      clearAuthMessages();
      setAuthMode('signin');
      setAuthModalOpen(true);
      onAuthModalHandled?.();
    }
  }, [initialOpenAuth, clearAuthMessages, onAuthModalHandled]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const openAuthModal = (mode: AuthModalMode) => {
    clearAuthMessages();
    setAuthMode(mode);
    setAuthModalOpen(true);
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (authMode === 'signin') {
        const ok = await signInWithEmail(email, password);
        if (ok) setAuthModalOpen(false);
      } else if (authMode === 'register') {
        const ok = await registerWithEmail(name, email, password);
        if (ok) setAuthModalOpen(false);
      } else {
        await sendPasswordReset(email);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF6F1] dark:bg-[#141210] text-[#1E1B18] dark:text-[#F5F0EA] transition-colors">
      {/* Top Bar Contract: Brand — Concise Nav — Single Primary Action */}
      <header className="sticky top-0 z-30 bg-[#FAF6F1]/90 dark:bg-[#141210]/90 backdrop-blur-md border-b border-[#E7DFD5]/80 dark:border-[#2B2621]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a href="#top" className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <span className="w-8 h-8 rounded-xl bg-[#DC624C] text-white flex items-center justify-center shadow-sm">
              <Headphones className="w-4 h-4" />
            </span>
            <span className="font-display text-xl font-semibold tracking-tight">Audiory</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#6F675E] dark:text-[#A89F95]">
            <a href="#experience" className="hover:text-[#1E1B18] dark:hover:text-[#F5F0EA] transition-colors whitespace-nowrap shrink-0">
              Experience
            </a>
            <a href="#modes" className="hover:text-[#1E1B18] dark:hover:text-[#F5F0EA] transition-colors whitespace-nowrap shrink-0">
              Narration
            </a>
            {onOpenCommunity && (
              <button
                type="button"
                onClick={onOpenCommunity}
                className="hover:text-[#DC624C] dark:hover:text-[#F07F68] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Community
              </button>
            )}
            <a href="#privacy" className="hover:text-[#1E1B18] dark:hover:text-[#F5F0EA] transition-colors whitespace-nowrap shrink-0">
              Privacy
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="w-10 h-10 rounded-full flex items-center justify-center text-[#6F675E] dark:text-[#A89F95] hover:bg-[#EFE8DE] dark:hover:bg-[#24201C] transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              onClick={() => openAuthModal('signin')}
              className="px-5 py-2.5 rounded-full bg-[#DC624C] hover:bg-[#C8503B] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
            >
              Sign in
            </button>
          </div>
        </div>
      </header>

      {/* Hero Split */}
      <main id="top">
        <section className="max-w-6xl mx-auto px-6 pt-12 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <ScrollReveal immediate className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#C8503B] dark:text-[#F07F68] mb-4">
                Your private reading & audiobook sanctuary
              </p>
              <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.4rem] font-semibold leading-[1.08] tracking-tight text-[#1E1B18] dark:text-[#F5F0EA] mb-6">
                Read deeply. Listen warmly. All in one private library.
              </h1>
              <p className="text-base sm:text-lg text-[#6F675E] dark:text-[#A89F95] leading-relaxed max-w-xl mb-8">
                Upload your PDF, DOCX, EPUB, or TXT books to read immediately in a distraction-free digital reader—or generate natural AI audiobooks and follow along whenever you want.
              </p>

              {authError && (
                <div className="mb-5 p-3.5 rounded-2xl bg-[#FBE9E5] dark:bg-[#3A221E] text-[#A23B29] dark:text-[#F7A394] text-sm">
                  {authError}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={() => openAuthModal('register')}
                  className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-2xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-sm font-semibold shadow-[0_10px_28px_-10px_rgba(220,98,76,0.55)] transition-all active:scale-[0.98] cursor-pointer"
                >
                  Start 7-day free trial
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  onClick={signInWithGoogle}
                  className="inline-flex items-center gap-2 px-5 py-3.5 rounded-2xl bg-white dark:bg-[#201C18] border border-[#E7DFD5] dark:border-[#342E28] text-sm font-semibold text-[#1E1B18] dark:text-[#F5F0EA] hover:bg-[#F5EFE7] dark:hover:bg-[#28231E] transition-colors cursor-pointer"
                >
                  Continue with Google
                </button>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-[#6F675E] dark:text-[#A89F95]">
                <span>7-day free trial</span>
                <span aria-hidden="true">·</span>
                <span>PDF · DOCX · EPUB</span>
                <span aria-hidden="true">·</span>
                <span>Private owner-only library</span>
                {onOpenCommunity && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={onOpenCommunity}
                      className="font-semibold text-[#DC624C] dark:text-[#F07F68] hover:underline cursor-pointer"
                    >
                      Explore free Community →
                    </button>
                  </>
                )}
              </div>
            </ScrollReveal>

            <div className="lg:col-span-6">
              <div className="relative h-72 sm:h-96 lg:h-full min-h-[340px] rounded-[28px] overflow-hidden shadow-[0_24px_60px_-24px_rgba(30,27,24,0.28)] dark:shadow-[0_24px_60px_-24px_rgba(0,0,0,0.7)]">
                <img
                  src={HERO_IMAGE_URL}
                  alt="Warm sunlit reading chair with headphones and open book"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#1E1B18]/45 via-transparent to-transparent" />
              </div>
            </div>
          </div>
        </section>

        {/* Quiet 3-step Experience */}
        <section id="experience" className="border-t border-[#E7DFD5]/80 dark:border-[#26211C] bg-[#F5EFE7]/60 dark:bg-[#191613]">
          <div className="max-w-6xl mx-auto px-6 py-16 lg:py-20">
            <ScrollReveal className="max-w-xl mb-12">
              <h2 className="font-display text-3xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA] mb-3">
                Built to feel like a real bookshelf
              </h2>
              <p className="text-sm sm:text-base text-[#6F675E] dark:text-[#A89F95] leading-relaxed">
                No cluttered dashboards or robotic converter menus. Just your own books, carefully prepared for focused listening.
              </p>
            </ScrollReveal>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {[
                {
                  icon: BookOpen,
                  step: '01. Upload & read immediately',
                  body: 'Drop in a PDF, DOCX, EPUB, or TXT file. Read with clean chapter navigation, custom typography, highlights, notes, and bookmarks—no audio generation required.',
                },
                {
                  icon: Volume2,
                  step: '02. Generate narration when ready',
                  body: 'Turn any book into Natural studio narration or Immersive narration with adjustable ambient soundscapes.',
                },
                {
                  icon: Headphones,
                  step: '03. Read & listen together',
                  body: 'Track reading and listening progress independently, jump between chapters seamlessly, and follow synchronized narrated segments where available.',
                },
              ].map((item, idx) => (
                <ScrollReveal
                  key={item.step}
                  delayMs={idx === 1 ? 120 : idx === 2 ? 240 : 0}
                  className="bg-white dark:bg-[#201C18] rounded-3xl p-7 shadow-[0_8px_28px_-16px_rgba(30,27,24,0.12)]"
                >
                  <div className="w-11 h-11 rounded-2xl bg-[#FBE9E5] dark:bg-[#35221E] text-[#DC624C] dark:text-[#F07F68] flex items-center justify-center mb-5">
                    <item.icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-semibold text-[#1E1B18] dark:text-[#F5F0EA] mb-2">{item.step}</h3>
                  <p className="text-sm text-[#6F675E] dark:text-[#A89F95] leading-relaxed">{item.body}</p>
                </ScrollReveal>
              ))}
            </div>
          </div>
        </section>

        {/* Two Listening Experiences + Visual Cover Palette */}
        <section id="modes" className="max-w-6xl mx-auto px-6 py-16 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <ScrollReveal className="lg:col-span-5 grid grid-cols-2 gap-4">
              {COVER_PRESETS.map((preset, idx) => (
                <div key={preset.id} className={idx % 2 === 1 ? 'mt-6' : ''}>
                  <BookCover
                    src={preset.url}
                    title={preset.label}
                    className="w-full aspect-[3/4]"
                    roundedClass="rounded-2xl"
                  />
                </div>
              ))}
            </ScrollReveal>

            <ScrollReveal delayMs={120} className="lg:col-span-7 space-y-8">
              <div>
                <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA] mb-3">
                  Three ways to experience every book
                </h2>
                <p className="text-sm sm:text-base text-[#6F675E] dark:text-[#A89F95] leading-relaxed max-w-xl">
                  Use your uploaded books strictly as a digital reader, strictly as audiobooks, or pair both modes side by side.
                </p>
              </div>

              <div className="space-y-6 divide-y divide-[#E7DFD5] dark:divide-[#2A2520]">
                <div className="pt-2">
                  <h3 className="text-lg font-semibold text-[#1E1B18] dark:text-[#F5F0EA] mb-1.5">Distraction-Free Digital Reader</h3>
                  <p className="text-sm text-[#6F675E] dark:text-[#A89F95] leading-relaxed">
                    Ivory, warm sepia, and night themes, customizable fonts and spacing, in-book search, bookmarks, anchored highlights, and personal notes.
                  </p>
                </div>
                <div className="pt-6">
                  <h3 className="text-lg font-semibold text-[#1E1B18] dark:text-[#F5F0EA] mb-1.5">Natural & Immersive Narration</h3>
                  <p className="text-sm text-[#6F675E] dark:text-[#A89F95] leading-relaxed">
                    Poised English narration on its own or paired with subtle soundscapes like Warm Library, Soft Rain, Deep Focus, or your own uploaded atmosphere track.
                  </p>
                </div>
              </div>
            </ScrollReveal>
          </div>
        </section>

        {/* Privacy Pledge */}
        <section id="privacy" className="border-t border-[#E7DFD5]/80 dark:border-[#26211C] bg-[#F5EFE7]/60 dark:bg-[#191613]">
          <ScrollReveal className="max-w-4xl mx-auto px-6 py-16 text-center">
            <div className="w-12 h-12 rounded-2xl bg-white dark:bg-[#24201C] text-[#DC624C] dark:text-[#F07F68] flex items-center justify-center mx-auto mb-5 shadow-sm">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h2 className="font-display text-3xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA] mb-3">
              Private by design
            </h2>
            <p className="text-sm sm:text-base text-[#6F675E] dark:text-[#A89F95] leading-relaxed max-w-xl mx-auto mb-8">
              Every uploaded file and generated audiobook belongs solely to your account. Audiory has no public book marketplace and never exposes your library or audio files to other listeners.
            </p>
            <button
              onClick={() => openAuthModal('register')}
              className="inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl bg-[#1E1B18] dark:bg-[#F5F0EA] text-white dark:text-[#141210] text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer"
            >
              Open Your Library
              <ArrowRight className="w-4 h-4" />
            </button>
          </ScrollReveal>
        </section>
      </main>

      <footer className="border-t border-[#E7DFD5]/80 dark:border-[#26211C] py-8 px-6">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#6F675E] dark:text-[#A89F95]">
          <span className="font-display text-sm text-[#1E1B18] dark:text-[#F5F0EA]">Audiory</span>
          <span>Users are responsible for ensuring they hold rights to upload and convert their personal materials.</span>
        </div>
      </footer>

      {/* Email Sign-In / Registration / Password Recovery Modal */}
      {authModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#1E1B18]/45 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setAuthModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#1E1B18] rounded-[28px] p-7 shadow-[0_28px_70px_-20px_rgba(30,27,24,0.38)] space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
                  {authMode === 'register'
                    ? 'Create your account'
                    : authMode === 'reset'
                    ? 'Reset your password'
                    : 'Welcome back'}
                </h2>
                <p className="text-xs text-[#6F675E] dark:text-[#A89F95] mt-1">
                  {authMode === 'register'
                    ? 'Start with a 7-day free trial tracked securely by our server.'
                    : authMode === 'reset'
                    ? 'Enter your email to receive a password recovery link.'
                    : 'Sign in to access your private audiobook library.'}
                </p>
              </div>
              <button
                onClick={() => setAuthModalOpen(false)}
                aria-label="Close sign in dialog"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[#6F675E] hover:bg-[#FAF6F1] dark:hover:bg-[#2A2520] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {authMode !== 'reset' && (
              <div className="grid grid-cols-2 bg-[#FAF6F1] dark:bg-[#26211C] rounded-2xl p-1">
                {(['signin', 'register'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      clearAuthMessages();
                      setAuthMode(m);
                    }}
                    className={`py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                      authMode === m
                        ? 'bg-white dark:bg-[#1E1B18] text-[#1E1B18] dark:text-[#F5F0EA] shadow-sm'
                        : 'text-[#6F675E] dark:text-[#A89F95]'
                    }`}
                  >
                    {m === 'signin' ? 'Sign in' : 'Create account'}
                  </button>
                ))}
              </div>
            )}

            {authError && (
              <div className="p-3 rounded-2xl bg-[#FBE9E5] dark:bg-[#3A221E] text-[#A23B29] dark:text-[#F7A394] text-xs">
                {authError}
              </div>
            )}
            {authNotice && (
              <div className="p-3 rounded-2xl bg-[#EEF5F0] dark:bg-[#1E2E24] text-[#2F7A4A] dark:text-[#86C99E] text-xs">
                {authNotice}
              </div>
            )}

            <form onSubmit={handleEmailSubmit} className="space-y-3.5">
              {authMode === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-[#6F675E] dark:text-[#A89F95] mb-1">
                    Full name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Tunde Adebayo"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] text-sm focus:outline-none focus:ring-2 focus:ring-[#DC624C]/25"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#6F675E] dark:text-[#A89F95] mb-1">
                  Email address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] text-sm focus:outline-none focus:ring-2 focus:ring-[#DC624C]/25"
                />
              </div>

              {authMode !== 'reset' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-[#6F675E] dark:text-[#A89F95]">
                      Password
                    </label>
                    {authMode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => {
                          clearAuthMessages();
                          setAuthMode('reset');
                        }}
                        className="text-[11px] font-medium text-[#DC624C] hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] text-sm focus:outline-none focus:ring-2 focus:ring-[#DC624C]/25"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-2xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Mail className="w-4 h-4" />
                )}
                {authMode === 'register'
                  ? 'Create account & start 7-day trial'
                  : authMode === 'reset'
                  ? 'Send password reset link'
                  : 'Sign in with email'}
              </button>
            </form>

            {authMode === 'reset' ? (
              <button
                type="button"
                onClick={() => {
                  clearAuthMessages();
                  setAuthMode('signin');
                }}
                className="w-full text-xs font-medium text-[#6F675E] hover:text-[#1E1B18] dark:hover:text-[#F5F0EA] cursor-pointer"
              >
                Back to sign in
              </button>
            ) : (
              <>
                <div className="flex items-center gap-3 text-[11px] text-[#8E857B]">
                  <span className="flex-1 h-px bg-[#EFE7DC] dark:bg-[#2A2520]" />
                  <span>or</span>
                  <span className="flex-1 h-px bg-[#EFE7DC] dark:bg-[#2A2520]" />
                </div>
                <button
                  type="button"
                  onClick={signInWithGoogle}
                  className="w-full py-3 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] text-sm font-semibold text-[#1E1B18] dark:text-[#F5F0EA] hover:bg-[#EFE7DC] dark:hover:bg-[#312A24] cursor-pointer transition-colors"
                >
                  Continue with Google
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
