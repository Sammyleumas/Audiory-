import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CheckCheck,
  Heart,
  MessageCircle,
  Repeat2,
  UserPlus,
  BookOpen,
  ShieldAlert,
  Sparkles,
  SlidersHorizontal,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  buildRelativeTime,
  type CommunityNotification,
  type NotificationPreferences,
  type NotificationType,
} from '../types/community';
import {
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/communityService';

interface NotificationsPageProps {
  onOpenPost: (postId: string) => void;
  onOpenCreator: (username: string) => void;
  onOpenPublication: (slug: string) => void;
  onUnreadCountChange?: (count: number) => void;
}

const NOTIF_ICON: Record<NotificationType, React.ElementType> = {
  follow: UserPlus,
  like: Heart,
  comment: MessageCircle,
  reply: MessageCircle,
  reshare: Repeat2,
  publication: BookOpen,
  new_post: Sparkles,
  moderation: ShieldAlert,
};

export const NotificationsPage: React.FC<NotificationsPageProps> = ({
  onOpenPost,
  onOpenCreator,
  onOpenPublication,
  onUnreadCountChange,
}) => {
  const { user, profile, saveProfileUpdates } = useAuth();
  const [items, setItems] = useState<CommunityNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [showPrefs, setShowPrefs] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [notice, setNotice] = useState('');

  const [prefs, setPrefs] = useState<NotificationPreferences>(
    profile?.notificationPreferences || DEFAULT_NOTIFICATION_PREFERENCES,
  );

  useEffect(() => {
    if (profile?.notificationPreferences) {
      setPrefs(profile.notificationPreferences);
    }
  }, [profile?.notificationPreferences]);

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const list = await listUserNotifications(user.uid);
      setItems(list);
      onUnreadCountChange?.(list.filter((n) => !n.read).length);
    } finally {
      setLoading(false);
    }
  }, [user, onUnreadCountChange]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const unreadCount = items.filter((n) => !n.read).length;

  const handleOpenItem = async (notif: CommunityNotification) => {
    if (!notif.read) {
      setItems((prev) => prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n)));
      onUnreadCountChange?.(Math.max(0, unreadCount - 1));
      markNotificationRead(notif.id).catch(() => undefined);
    }
    if (notif.targetType === 'post' || notif.targetType === 'comment') {
      onOpenPost(notif.targetId);
    } else if (notif.targetType === 'profile') {
      onOpenCreator(notif.targetId);
    } else if (notif.targetType === 'publication') {
      onOpenPublication(notif.targetId);
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0) return;
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    onUnreadCountChange?.(0);
    await markAllNotificationsRead(items);
  };

  const handleTogglePref = async (key: keyof NotificationPreferences) => {
    const next: NotificationPreferences = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    setSavingPrefs(true);
    setNotice('');
    try {
      await saveProfileUpdates({ notificationPreferences: next });
      setNotice('Notification preferences updated.');
    } finally {
      setSavingPrefs(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-14">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold">Notifications</h1>
          <p className="text-sm text-[#6F675E] dark:text-[#A89F95] mt-0.5">
            Activity across your posts, followers, and publications
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPrefs((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#2C2621] text-xs font-semibold cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Preferences
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#DC624C] text-white text-xs font-semibold cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Mark all read
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-2xl bg-[#EEF5F0] dark:bg-[#1E2E24] text-[#2F7A4A] dark:text-[#86C99E] text-xs font-medium">
          {notice}
        </div>
      )}

      {showPrefs && (
        <section className="bg-white dark:bg-[#1E1B18] rounded-[28px] p-6 border border-[#EFE7DC] dark:border-[#2A2520] space-y-3 shadow-[0_8px_24px_-16px_rgba(30,27,24,0.1)]">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold">Alert Preferences</h2>
            {savingPrefs && (
              <span className="text-[11px] font-mono text-[#8E857B]">Saving...</span>
            )}
          </div>
          {(
            [
              { key: 'follows', label: 'New followers' },
              { key: 'likes', label: 'Likes on your posts and snippets' },
              { key: 'comments', label: 'Comments and replies' },
              { key: 'reshares', label: 'Reshares of your writing' },
              { key: 'publications', label: 'New publication subscribers' },
              { key: 'newPosts', label: 'New posts from creators you follow' },
            ] as Array<{ key: keyof NotificationPreferences; label: string }>
          ).map((row) => (
            <label
              key={row.key}
              className="flex items-center justify-between gap-3 py-2 border-b last:border-b-0 border-[#EFE7DC] dark:border-[#2A2520] cursor-pointer"
            >
              <span className="text-sm">{row.label}</span>
              <input
                type="checkbox"
                checked={prefs[row.key]}
                onChange={() => handleTogglePref(row.key)}
                className="w-4 h-4 accent-[#DC624C]"
              />
            </label>
          ))}
        </section>
      )}

      <section className="bg-white dark:bg-[#1E1B18] rounded-[28px] border border-[#EFE7DC] dark:border-[#2A2520] divide-y divide-[#EFE7DC] dark:divide-[#2A2520] overflow-hidden shadow-[0_10px_30px_-18px_rgba(30,27,24,0.12)]">
        {loading ? (
          <div className="p-10 text-center text-sm text-[#6F675E] dark:text-[#A89F95]">
            Loading notifications...
          </div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center space-y-2 text-[#6F675E] dark:text-[#A89F95]">
            <Bell className="w-7 h-7 mx-auto opacity-45" />
            <p className="text-sm font-medium">You&apos;re all caught up</p>
            <p className="text-xs">
              When readers follow you, like a snippet, comment, or reshare your writing, it will appear here.
            </p>
          </div>
        ) : (
          items.map((n) => {
            const Icon = NOTIF_ICON[n.type] || Bell;
            const ms = n.createdAt?.toMillis?.() || Date.now();
            return (
              <button
                key={n.id}
                onClick={() => handleOpenItem(n)}
                className={`w-full px-5 py-4 flex items-start gap-3.5 text-left transition-colors cursor-pointer ${
                  n.read
                    ? 'hover:bg-[#FAF6F1] dark:hover:bg-[#24201C]'
                    : 'bg-[#FDF4F0] dark:bg-[#261D19] hover:bg-[#FBEAE3] dark:hover:bg-[#2E221D]'
                }`}
              >
                <div className="w-10 h-10 rounded-full bg-[#FAF6F1] dark:bg-[#2A2520] flex items-center justify-center text-[#DC624C] shrink-0 mt-0.5">
                  <Icon className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-[#1E1B18] dark:text-[#F5F0EA] leading-snug">
                    {n.message}
                  </p>
                  <p className="text-xs text-[#8E857B] mt-1 font-mono">
                    {buildRelativeTime(ms)}
                  </p>
                </div>
                {!n.read && (
                  <span
                    aria-label="Unread"
                    className="w-2.5 h-2.5 rounded-full bg-[#DC624C] shrink-0 mt-2"
                  />
                )}
              </button>
            );
          })
        )}
      </section>
    </div>
  );
};
