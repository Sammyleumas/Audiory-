import React, { useCallback, useEffect, useState } from 'react';
import {
  Moon,
  Sun,
  LogOut,
  HardDrive,
  Shield,
  Check,
  Trash2,
  RefreshCw,
  AlertTriangle,
  WifiOff,
  CreditCard,
  KeyRound,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useSubscription } from '../contexts/SubscriptionContext';
import { fetchServerStorageUsage } from '../services/api';
import {
  getBrowserStorageEstimate,
  getDownloadedBooksSummary,
  getOfflineCacheUsage,
  removeCachedBookAudio,
  type DownloadedBookSummary,
  type StorageEstimateInfo,
} from '../services/offlineStore';
import { flushPendingProgressQueue, getPendingProgressCount } from '../services/syncService';
import { BookCover } from '../components/BookCover';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { formatBytes, type AudioMode, type VoiceId } from '../types/audiory';

interface ProfilePageProps {
  bookCount: number;
  onGoAdmin: () => void;
  onGoSubscription: () => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  bookCount,
  onGoAdmin,
  onGoSubscription,
}) => {
  const {
    user,
    profile,
    isAdmin,
    theme,
    toggleTheme,
    saveProfileUpdates,
    signOutUser,
    sendPasswordReset,
  } = useAuth();
  const { subscription } = useSubscription();
  const [resetSentMsg, setResetSentMsg] = useState('');
  const hasPasswordProvider = Boolean(
    user?.providerData.some((p) => p.providerId === 'password'),
  );

  const [displayName, setDisplayName] = useState(profile?.displayName || user?.displayName || '');
  const [defaultVoice, setDefaultVoice] = useState<VoiceId>(profile?.defaultVoice || 'Kore');
  const [defaultMode, setDefaultMode] = useState<AudioMode>(profile?.defaultMode || 'natural');
  const [savedToast, setSavedToast] = useState(false);
  const [saving, setSaving] = useState(false);

  const [serverBytes, setServerBytes] = useState(0);
  const [cacheInfo, setCacheInfo] = useState({ totalBytes: 0, count: 0 });
  const [downloads, setDownloads] = useState<DownloadedBookSummary[]>([]);
  const [storageEstimate, setStorageEstimate] = useState<StorageEstimateInfo | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');

  const loadStorageAndDownloads = useCallback(async () => {
    fetchServerStorageUsage().then(setServerBytes).catch(() => undefined);
    getOfflineCacheUsage().then(setCacheInfo).catch(() => undefined);
    getDownloadedBooksSummary().then(setDownloads).catch(() => undefined);
    getBrowserStorageEstimate().then(setStorageEstimate).catch(() => undefined);
    setPendingSyncCount(getPendingProgressCount());
  }, []);

  useEffect(() => {
    loadStorageAndDownloads();
  }, [loadStorageAndDownloads]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveProfileUpdates({
        displayName: displayName.trim() || 'Listener',
        defaultVoice,
        defaultMode,
      });
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2200);
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveDownload = async (bookId: string) => {
    await removeCachedBookAudio(bookId);
    await loadStorageAndDownloads();
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    setSyncMessage('');
    try {
      const res = await flushPendingProgressQueue();
      setPendingSyncCount(getPendingProgressCount());
      if (res.failed > 0) {
        setSyncMessage(`Still waiting to sync ${res.failed} book(s). Check your connection.`);
      } else if (res.synced > 0) {
        setSyncMessage(`Synced progress for ${res.synced} book(s) to your cloud library.`);
      } else if (res.skippedOlder > 0) {
        setSyncMessage('Cloud library already had newer listening progress.');
      } else {
        setSyncMessage('Everything is up to date.');
      }
    } finally {
      setSyncing(false);
    }
  };

  const quotaPct =
    storageEstimate?.supported && storageEstimate.quotaBytes > 0
      ? Math.min(100, Math.round((storageEstimate.usageBytes / storageEstimate.quotaBytes) * 100))
      : 0;

  return (
    <div className="max-w-2xl mx-auto space-y-7 pb-10">
      <div>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
          Profile
        </h1>
        <p className="text-sm text-[#6F675E] dark:text-[#A89F95] mt-1">
          Manage your private account, listening preferences, and offline downloads
        </p>
      </div>

      <PWAInstallButton />

      {/* Account Card */}
      <section className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 shadow-[0_8px_28px_-16px_rgba(30,27,24,0.14)] space-y-5">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-full bg-[#EFE7DC] dark:bg-[#2C2621] overflow-hidden flex items-center justify-center shrink-0 text-xl font-display font-semibold text-[#DC624C]">
            {user?.photoURL ? (
              <img src={user.photoURL} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
            ) : (
              (displayName || 'A').charAt(0).toUpperCase()
            )}
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[#1E1B18] dark:text-[#F5F0EA] truncate">
              {profile?.displayName || user?.displayName || 'Listener'}
            </h2>
            <p className="text-xs text-[#6F675E] dark:text-[#A89F95] truncate">{user?.email}</p>
            <p className="text-xs text-[#DC624C] dark:text-[#F07F68] mt-1 tabular-nums">
              {bookCount} {bookCount === 1 ? 'book' : 'books'} in private library
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#EFE7DC] dark:border-[#2A2520]">
          <div>
            <label className="block text-xs font-medium text-[#6F675E] dark:text-[#A89F95] mb-1.5">
              Display name
            </label>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#6F675E] dark:text-[#A89F95] mb-1.5">
              Default narrator voice
            </label>
            <select
              value={defaultVoice}
              onChange={(e) => setDefaultVoice(e.target.value as VoiceId)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] text-sm"
            >
              <option value="Kore">Kore (Female · Warm)</option>
              <option value="Zephyr">Zephyr (Female · Clear)</option>
              <option value="Charon">Charon (Male · Deep)</option>
              <option value="Fenrir">Fenrir (Male · Crisp)</option>
              <option value="Puck">Puck (Male · Expressive)</option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between pt-1">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">Default narration mode</p>
            <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">Used when creating a new audiobook</p>
          </div>
          <div className="inline-flex bg-[#FAF6F1] dark:bg-[#26211C] rounded-xl p-1">
            {(['natural', 'immersive'] as AudioMode[]).map((m) => (
              <button
                key={m}
                onClick={() => setDefaultMode(m)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer transition-colors ${
                  defaultMode === m
                    ? 'bg-white dark:bg-[#1E1B18] text-[#DC624C] shadow-sm'
                    : 'text-[#6F675E] dark:text-[#A89F95]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-[#EFE7DC] dark:border-[#2A2520]">
          <button
            onClick={toggleTheme}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] text-xs font-semibold cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-[#F07F68]" /> : <Moon className="w-4 h-4 text-[#DC624C]" />}
            {theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          </button>

          <button
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            {savedToast ? <><Check className="w-3.5 h-3.5" /> Saved</> : saving ? 'Saving...' : 'Save preferences'}
          </button>
        </div>
      </section>

      {/* Storage & Sync Card */}
      <section className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 shadow-[0_8px_28px_-16px_rgba(30,27,24,0.14)] space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 text-sm font-semibold">
            <HardDrive className="w-4 h-4 text-[#DC624C]" />
            Storage & Sync
          </div>
          <button
            onClick={handleSyncNow}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] text-xs font-semibold hover:bg-[#EFE7DC] dark:hover:bg-[#322C26] cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {pendingSyncCount > 0 ? `Sync now (${pendingSyncCount})` : 'Sync progress'}
          </button>
        </div>

        {syncMessage && (
          <p className="text-xs text-[#6F675E] dark:text-[#A89F95] bg-[#FAF6F1] dark:bg-[#26211C] px-3.5 py-2 rounded-xl">
            {syncMessage}
          </p>
        )}

        <div className="grid grid-cols-2 gap-4 pt-1">
          <div className="p-4 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C]">
            <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">Server audio</p>
            <p className="text-lg font-semibold font-mono tabular-nums mt-1">{formatBytes(serverBytes)}</p>
          </div>
          <div className="p-4 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C]">
            <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">Offline cache</p>
            <p className="text-lg font-semibold font-mono tabular-nums mt-1">
              {formatBytes(cacheInfo.totalBytes)}
            </p>
          </div>
        </div>

        {storageEstimate?.supported && storageEstimate.quotaBytes > 0 ? (
          <div className="space-y-1.5 pt-1">
            <div className="flex justify-between text-xs text-[#6F675E] dark:text-[#A89F95] tabular-nums">
              <span>Device browser storage used</span>
              <span>
                {formatBytes(storageEstimate.usageBytes)} / {formatBytes(storageEstimate.quotaBytes)} ({quotaPct}%)
              </span>
            </div>
            <div className="h-2 rounded-full bg-[#EFE7DC] dark:bg-[#2C2621] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${quotaPct >= 80 ? 'bg-[#B43726]' : 'bg-[#DC624C]'}`}
                style={{ width: `${quotaPct}%` }}
              />
            </div>
            {quotaPct >= 80 && (
              <p className="text-xs text-[#9A3323] dark:text-[#F7A394] inline-flex items-center gap-1.5 pt-1">
                <AlertTriangle className="w-3.5 h-3.5" />
                Device storage is nearly full. Remove unused offline copies below.
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">
            Browser storage quota estimate is not available on this device.
          </p>
        )}
      </section>

      {/* Offline Downloads Manager */}
      <section className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 shadow-[0_8px_28px_-16px_rgba(30,27,24,0.14)] space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 text-sm font-semibold">
            <WifiOff className="w-4 h-4 text-[#DC624C]" />
            Offline Downloads
          </div>
          <span className="text-xs text-[#6F675E] dark:text-[#A89F95] tabular-nums">
            {downloads.length} {downloads.length === 1 ? 'book' : 'books'}
          </span>
        </div>

        {downloads.length === 0 ? (
          <p className="text-xs text-[#6F675E] dark:text-[#A89F95] py-2">
            No audiobooks saved for offline listening yet. Open any ready book and choose “Save for offline”.
          </p>
        ) : (
          <div className="divide-y divide-[#EFE7DC] dark:divide-[#2A2520]">
            {downloads.map((dl) => (
              <div key={dl.bookId} className="py-3 flex items-center gap-3">
                <BookCover
                  src={dl.coverUrl}
                  title={dl.bookTitle}
                  className="w-11 h-14 shrink-0"
                  roundedClass="rounded-lg"
                  shadow={false}
                />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{dl.bookTitle}</p>
                  <p className="text-xs text-[#6F675E] dark:text-[#A89F95] truncate">
                    {dl.author || 'Saved audiobook'}
                  </p>
                  <p className="text-[11px] text-[#8E857B] tabular-nums mt-0.5">
                    {dl.chapterCount} ch · {formatBytes(dl.totalBytes)} ·{' '}
                    {new Date(dl.lastDownloadedAt).toLocaleDateString()}
                  </p>
                </div>
                <button
                  onClick={() => handleRemoveDownload(dl.bookId)}
                  aria-label={`Remove local copy of ${dl.bookTitle}`}
                  title="Remove local copy only (keeps cloud book)"
                  className="px-3 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] text-[#6F675E] hover:text-[#B43726] text-xs font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Remove copy</span>
                </button>
              </div>
            ))}
          </div>
        )}
        <p className="text-[11px] text-[#8E857B]">
          Removing a local copy frees space on this device without deleting the book from your private cloud library.
        </p>
      </section>

      {/* Subscription & Billing Entry */}
      <button
        onClick={onGoSubscription}
        className="w-full bg-white dark:bg-[#1E1B18] rounded-2xl p-4 flex items-center justify-between text-sm font-semibold shadow-sm hover:opacity-90 cursor-pointer"
      >
        <span className="inline-flex items-center gap-2.5">
          <CreditCard className="w-4 h-4 text-[#DC624C]" />
          <span>
            Subscription &amp; Billing
            {subscription && (
              <span className="ml-2 text-xs font-normal text-[#6F675E] dark:text-[#A89F95]">
                {subscription.status === 'trial'
                  ? `${subscription.remainingDays}d left in trial`
                  : subscription.status === 'active'
                  ? 'Active'
                  : 'Trial expired'}
              </span>
            )}
          </span>
        </span>
        <span className="text-xs text-[#DC624C]">Manage</span>
      </button>

      {hasPasswordProvider && user?.email && (
        <div className="bg-white dark:bg-[#1E1B18] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <span className="inline-flex items-center gap-2.5 text-sm font-medium">
            <KeyRound className="w-4 h-4 text-[#DC624C]" />
            Password &amp; security
          </span>
          <button
            onClick={async () => {
              const ok = await sendPasswordReset(user.email!);
              if (ok) setResetSentMsg('Password reset link sent to your email.');
            }}
            className="text-xs font-semibold text-[#DC624C] hover:underline cursor-pointer"
          >
            {resetSentMsg || 'Send reset link'}
          </button>
        </div>
      )}

      {isAdmin && (
        <button
          onClick={onGoAdmin}
          className="w-full bg-white dark:bg-[#1E1B18] rounded-2xl p-4 flex items-center justify-between text-sm font-semibold shadow-sm hover:opacity-90 cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5">
            <Shield className="w-4 h-4 text-[#DC624C]" />
            Open Administration Console
          </span>
          <span className="text-xs text-[#DC624C]">Manage</span>
        </button>
      )}

      <button
        onClick={signOutUser}
        className="w-full py-3.5 rounded-2xl bg-[#F3ECE3] dark:bg-[#26211C] text-[#1E1B18] dark:text-[#F5F0EA] text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#EBDED0] dark:hover:bg-[#312A24] cursor-pointer transition-colors"
      >
        <LogOut className="w-4 h-4" />
        Sign out of Audiory
      </button>

      <p className="text-xs text-center text-[#6F675E] dark:text-[#A89F95] leading-relaxed">
        You are responsible for holding the rights to upload and convert your personal books and documents. Audiory libraries are private to each account.
      </p>
    </div>
  );
};
