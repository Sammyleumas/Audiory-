import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider, testFirestoreConnection, ADMIN_EMAIL } from '../services/firebase';
import { getOrCreateUserProfile, updateUserProfile } from '../services/libraryService';
import type { ThemeMode, UserProfile } from '../types/audiory';

function friendlyAuthMessage(err: unknown): string {
  const code = (err as { code?: string } | null)?.code || '';
  if (code === 'auth/email-already-in-use') return 'An account with this email already exists. Try signing in instead.';
  if (code === 'auth/invalid-email') return 'Please enter a valid email address.';
  if (code === 'auth/weak-password') return 'Please choose a password with at least 6 characters.';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Incorrect email or password. Please check your details and try again.';
  }
  if (code === 'auth/too-many-requests') return 'Too many attempts. Please wait a moment and try again.';
  if (code === 'auth/operation-not-allowed') {
    return 'Email and password sign-in must be enabled in your Firebase Authentication console.';
  }
  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Sign-in is blocked because "${host}" is not listed under Authorized domains in Firebase Console (Authentication → Settings → Authorized domains). Add "${host}" there and try again.`;
  }
  if (code === 'auth/popup-blocked') {
    return 'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.';
  }
  if (code === 'auth/popup-closed-by-user') return '';
  return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  isAdmin: boolean;
  authError: string;
  authNotice: string;
  theme: ThemeMode;
  clearAuthMessages: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<boolean>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<boolean>;
  sendPasswordReset: (email: string) => Promise<boolean>;
  resendVerificationEmail: () => Promise<boolean>;
  refreshAuthUser: () => Promise<void>;
  signOutUser: () => Promise<void>;
  saveProfileUpdates: (
    updates: Partial<
      Pick<
        UserProfile,
        | 'displayName'
        | 'theme'
        | 'defaultVoice'
        | 'defaultMode'
        | 'defaultSpeed'
        | 'defaultNarrationVolume'
        | 'defaultAmbienceVolume'
        | 'defaultAmbienceEnabled'
        | 'copyrightAcknowledged'
        | 'readingPreferences'
        | 'notificationPreferences'
      >
    >,
  ) => Promise<void>;
  toggleTheme: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('audiory_theme') : null;
    return saved === 'dark' ? 'dark' : 'light';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    window.localStorage.setItem('audiory_theme', theme);
  }, [theme]);

  useEffect(() => {
    testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthError('');
      if (nextUser) {
        try {
          const prof = await getOrCreateUserProfile({
            uid: nextUser.uid,
            email: nextUser.email || '',
            displayName: nextUser.displayName || 'Listener',
            photoUrl: nextUser.photoURL || undefined,
          });
          setProfile(prof);
          if (prof.theme === 'dark' || prof.theme === 'light') {
            setTheme(prof.theme);
          }
        } catch (err) {
          console.error('Failed to load user profile:', err);
          setAuthError('Unable to load your profile right now. Please refresh and try again.');
        }
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const clearAuthMessages = useCallback(() => {
    setAuthError('');
    setAuthNotice('');
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError('');
    setAuthNotice('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = friendlyAuthMessage(err);
      if (msg) setAuthError(msg);
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string): Promise<boolean> => {
    setAuthError('');
    setAuthNotice('');
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      return true;
    } catch (err) {
      setAuthError(friendlyAuthMessage(err));
      return false;
    }
  }, []);

  const registerWithEmail = useCallback(
    async (name: string, email: string, password: string): Promise<boolean> => {
      setAuthError('');
      setAuthNotice('');
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        const cleanName = name.trim() || 'Listener';
        await updateProfile(cred.user, { displayName: cleanName }).catch(() => undefined);
        await sendEmailVerification(cred.user).catch(() => undefined);
        setAuthNotice('Account created. We sent a verification link to your email address.');
        return true;
      } catch (err) {
        setAuthError(friendlyAuthMessage(err));
        return false;
      }
    },
    [],
  );

  const sendPasswordReset = useCallback(async (email: string): Promise<boolean> => {
    setAuthError('');
    setAuthNotice('');
    if (!email.trim()) {
      setAuthError('Please enter your email address first.');
      return false;
    }
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setAuthNotice('If an account exists for that email, a password reset link has been sent.');
      return true;
    } catch (err) {
      setAuthError(friendlyAuthMessage(err));
      return false;
    }
  }, []);

  const resendVerificationEmail = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    setAuthError('');
    setAuthNotice('');
    try {
      await sendEmailVerification(auth.currentUser);
      setAuthNotice('Verification email sent. Check your inbox and spam folder.');
      return true;
    } catch (err) {
      setAuthError(friendlyAuthMessage(err));
      return false;
    }
  }, []);

  const refreshAuthUser = useCallback(async () => {
    if (!auth.currentUser) return;
    await reload(auth.currentUser).catch(() => undefined);
    setUser(auth.currentUser);
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
    setProfile(null);
    setAuthError('');
    setAuthNotice('');
  }, []);

  const saveProfileUpdates = useCallback(
    async (
      updates: Partial<
        Pick<
          UserProfile,
          | 'displayName'
          | 'theme'
          | 'defaultVoice'
          | 'defaultMode'
          | 'defaultSpeed'
          | 'defaultNarrationVolume'
          | 'defaultAmbienceVolume'
          | 'defaultAmbienceEnabled'
          | 'copyrightAcknowledged'
          | 'readingPreferences'
          | 'notificationPreferences'
        >
      >,
    ) => {
      if (!user) return;
      await updateUserProfile(user.uid, updates);
      setProfile((prev) => (prev ? { ...prev, ...updates } : prev));
      if (updates.theme) {
        setTheme(updates.theme);
      }
    },
    [user],
  );

  const toggleTheme = useCallback(() => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (user && profile) {
      updateUserProfile(user.uid, { theme: next }).catch(() => undefined);
      setProfile((prev) => (prev ? { ...prev, theme: next } : prev));
    }
  }, [theme, user, profile]);

  const isAdmin = Boolean(user && user.emailVerified && user.email === ADMIN_EMAIL);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        isAdmin,
        authError,
        authNotice,
        theme,
        clearAuthMessages,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        sendPasswordReset,
        resendVerificationEmail,
        refreshAuthUser,
        signOutUser,
        saveProfileUpdates,
        toggleTheme,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
