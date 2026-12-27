import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  HardDrive,
  Users,
  Activity,
  FileText,
  RotateCcw,
  UserX,
  UserCheck,
  CreditCard,
  ShieldAlert,
  Flag,
  Trash2,
  RotateCw,
  Save,
  Scale,
} from 'lucide-react';
import { LegalComplianceTab } from '../components/LegalComplianceTab';
import { useAuth } from '../contexts/AuthContext';
import {
  adminListAllBooks,
  adminListAllJobs,
  adminListAllUsers,
  adminResetJobForRetry,
  adminSetUserDisabled,
  listAdminAuditLogs,
} from '../services/libraryService';
import {
  fetchAdminStorageSummary,
  fetchAdminSubscriptions,
  fetchHealth,
} from '../services/api';
import {
  formatBytes,
  type AdminAuditLogRecord,
  type AdminSubscriptionsSnapshot,
  type AudioJobRecord,
  type BookRecord,
  type UserProfile,
} from '../types/audiory';
import {
  adminListAllPostsForModeration,
  adminListCommunityReports,
  adminResolveReport,
  adminSaveCommunityGuidelines,
  adminSetPostStatus,
  adminSetProfileSuspended,
  getCommunityGuidelines,
  listPublicProfiles,
} from '../services/communityService';
import type {
  CommunityGuidelinesConfig,
  CommunityPost,
  CommunityReport,
  PublicProfile,
} from '../types/community';

interface AdminPageProps {
  onBack: () => void;
}

type AdminTab = 'overview' | 'subscriptions' | 'users' | 'jobs' | 'moderation' | 'legal' | 'audit';
type JobFilter = 'all' | 'active' | 'completed' | 'failed';

export const AdminPage: React.FC<AdminPageProps> = ({ onBack }) => {
  const { user } = useAuth();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [jobFilter, setJobFilter] = useState<JobFilter>('all');

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [jobs, setJobs] = useState<AudioJobRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogRecord[]>([]);
  const [health, setHealth] = useState<{
    uptimeSec: number;
    ttsConfigured: boolean;
    ttsModel: string;
    storageWritable: boolean;
    maxUploadMb: number;
  } | null>(null);
  const [storageSummary, setStorageSummary] = useState<{
    totalBytes: number;
    fileCount: number;
    userCountWithAudio: number;
  } | null>(null);
  const [subSnapshot, setSubSnapshot] = useState<AdminSubscriptionsSnapshot | null>(null);
  const [reports, setReports] = useState<CommunityReport[]>([]);
  const [modPosts, setModPosts] = useState<CommunityPost[]>([]);
  const [creatorProfiles, setCreatorProfiles] = useState<PublicProfile[]>([]);
  const [guidelines, setGuidelines] = useState<CommunityGuidelinesConfig | null>(null);
  const [guideTitle, setGuideTitle] = useState('');
  const [guideRules, setGuideRules] = useState('');
  const [guideMaxChars, setGuideMaxChars] = useState(600);

  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [u, b, j, h, st, logs, subs, reps, mPosts, cProfs, guide] = await Promise.all([
        adminListAllUsers(),
        adminListAllBooks(),
        adminListAllJobs(),
        fetchHealth(),
        fetchAdminStorageSummary().catch(() => null),
        listAdminAuditLogs().catch(() => []),
        fetchAdminSubscriptions().catch(() => null),
        adminListCommunityReports().catch(() => []),
        adminListAllPostsForModeration().catch(() => []),
        listPublicProfiles(100).catch(() => []),
        getCommunityGuidelines().catch(() => null),
      ]);
      setUsers(u);
      setBooks(b);
      setJobs(j);
      setHealth(h);
      setStorageSummary(st);
      setAuditLogs(logs);
      setSubSnapshot(subs);
      setReports(reps);
      setModPosts(mPosts);
      setCreatorProfiles(cProfs);
      if (guide) {
        setGuidelines(guide);
        setGuideTitle(guide.title);
        setGuideRules(guide.rulesText);
        setGuideMaxChars(guide.snippetMaxChars || 600);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleToggleUserDisabled = async (target: UserProfile) => {
    if (!user) return;
    if (target.uid === user.uid) {
      setError('You cannot disable your own administrator account.');
      return;
    }
    setBusyId(target.uid);
    setError('');
    setNotice('');
    try {
      const nextDisabled = !target.isDisabled;
      await adminSetUserDisabled({
        actorUid: user.uid,
        actorEmail: user.email || '',
        targetUid: target.uid,
        targetEmail: target.email,
        isDisabled: nextDisabled,
      });
      setUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, isDisabled: nextDisabled } : u)),
      );
      const logs = await listAdminAuditLogs().catch(() => []);
      setAuditLogs(logs);
      setNotice(`${nextDisabled ? 'Disabled' : 'Re-enabled'} ${target.email}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update account status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRetryJob = async (job: AudioJobRecord) => {
    if (!user) return;
    setBusyId(job.id);
    setError('');
    setNotice('');
    try {
      await adminResetJobForRetry({
        actorUid: user.uid,
        actorEmail: user.email || '',
        jobId: job.id,
      });
      setJobs((prev) =>
        prev.map((j) =>
          j.id === job.id
            ? {
                ...j,
                status: 'queued',
                currentStep: 'Queued for retry by administrator',
                errorMessage: '',
                retryCount: (j.retryCount || 0) + 1,
              }
            : j,
        ),
      );
      const logs = await listAdminAuditLogs().catch(() => []);
      setAuditLogs(logs);
      setNotice(`Job for "${job.bookTitle}" reset to queued for safe retry.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset failed job.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveReport = async (
    rep: CommunityReport,
    status: 'resolved' | 'dismissed',
  ) => {
    if (!user) return;
    setBusyId(rep.id);
    setError('');
    setNotice('');
    try {
      await adminResolveReport({
        actorUid: user.uid,
        actorEmail: user.email || '',
        report: rep,
        status,
        resolutionNote: status === 'resolved' ? 'Reviewed and actioned by moderator.' : 'No violation found.',
      });
      setReports((prev) =>
        prev.map((r) => (r.id === rep.id ? { ...r, status, reviewedBy: user.email || '' } : r)),
      );
      setAuditLogs(await listAdminAuditLogs().catch(() => []));
      setNotice(`Report marked as ${status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update report.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSetPostModStatus = async (
    post: CommunityPost,
    status: 'published' | 'removed',
  ) => {
    if (!user) return;
    setBusyId(post.id);
    setError('');
    setNotice('');
    try {
      await adminSetPostStatus({
        actorUid: user.uid,
        actorEmail: user.email || '',
        postId: post.id,
        status,
        reason: status === 'removed' ? 'Moderation review' : 'Restored after review',
      });
      setModPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, status } : p)));
      setAuditLogs(await listAdminAuditLogs().catch(() => []));
      setNotice(`Post ${status === 'removed' ? 'removed' : 'restored'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update post status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleCreatorSuspended = async (target: PublicProfile) => {
    if (!user) return;
    if (target.uid === user.uid) {
      setError('You cannot suspend your own creator profile.');
      return;
    }
    setBusyId(target.uid);
    setError('');
    setNotice('');
    try {
      const next = !target.isSuspended;
      await adminSetProfileSuspended({
        actorUid: user.uid,
        actorEmail: user.email || '',
        targetUid: target.uid,
        targetUsername: target.username,
        isSuspended: next,
      });
      setCreatorProfiles((prev) =>
        prev.map((p) => (p.uid === target.uid ? { ...p, isSuspended: next } : p)),
      );
      setAuditLogs(await listAdminAuditLogs().catch(() => []));
      setNotice(`${next ? 'Suspended' : 'Restored'} @${target.username}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update creator status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveGuidelines = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setBusyId('guidelines');
    setError('');
    setNotice('');
    try {
      await adminSaveCommunityGuidelines({
        actorUid: user.uid,
        actorEmail: user.email || '',
        title: guideTitle,
        rulesText: guideRules,
        snippetMaxChars: guideMaxChars,
      });
      setGuidelines({
        title: guideTitle,
        rulesText: guideRules,
        snippetMaxChars: guideMaxChars,
        updatedBy: user.uid,
      });
      setAuditLogs(await listAdminAuditLogs().catch(() => []));
      setNotice('Community guidelines saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save guidelines.');
    } finally {
      setBusyId(null);
    }
  };

  const openReportsCount = reports.filter((r) => r.status === 'open').length;

  const booksCountByUser = books.reduce<Record<string, number>>((acc, b) => {
    acc[b.ownerId] = (acc[b.ownerId] || 0) + 1;
    return acc;
  }, {});

  const failedJobs = jobs.filter((j) => j.status === 'failed');
  const activeJobs = jobs.filter((j) => j.status === 'queued' || j.status === 'running');
  const completedJobs = jobs.filter((j) => j.status === 'completed');

  const filteredJobs = jobs.filter((j) => {
    if (jobFilter === 'active') return j.status === 'queued' || j.status === 'running';
    if (jobFilter === 'completed') return j.status === 'completed';
    if (jobFilter === 'failed') return j.status === 'failed';
    return true;
  });

  const formatTimestamp = (ts?: { toMillis?: () => number } | null) => {
    const ms = ts?.toMillis?.();
    if (!ms) return '—';
    return new Date(ms).toLocaleString();
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-10">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            aria-label="Back to profile"
            className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-[#EFE8DE] dark:hover:bg-[#24201C] cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="font-display text-3xl font-semibold">Admin Console</h1>
            <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">
              Authorized platform health, accounts, jobs, and audit trail
            </p>
          </div>
        </div>
        <button
          onClick={loadAll}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-[#1E1B18] text-xs font-semibold cursor-pointer shadow-sm"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {(
          [
            { id: 'overview', label: 'Overview', icon: Activity },
            {
              id: 'subscriptions',
              label: `Subscriptions (${subSnapshot?.counts.total ?? 0})`,
              icon: CreditCard,
            },
            { id: 'users', label: `Users (${users.length})`, icon: Users },
            { id: 'jobs', label: `Jobs (${jobs.length})`, icon: HardDrive },
            {
              id: 'moderation',
              label: `Moderation (${openReportsCount})`,
              icon: ShieldAlert,
            },
            {
              id: 'legal',
              label: 'Legal & Compliance',
              icon: Scale,
            },
            { id: 'audit', label: `Audit Log (${auditLogs.length})`, icon: FileText },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`px-4 py-2.5 rounded-2xl text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                active
                  ? 'bg-[#DC624C] text-white shadow-sm'
                  : 'bg-white dark:bg-[#1E1B18] text-[#6F675E] dark:text-[#A89F95] hover:text-[#1E1B18] dark:hover:text-[#F5F0EA]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-[#FBE9E5] dark:bg-[#3A221E] text-[#9A3323] dark:text-[#F7A394] text-sm">
          {error}
        </div>
      )}

      {notice && (
        <div className="p-3.5 rounded-2xl bg-[#EEF5F0] dark:bg-[#1E2E24] text-[#2F7A4A] dark:text-[#86C99E] text-xs font-medium">
          {notice}
        </div>
      )}

      {/* OVERVIEW TAB */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Registered Users', value: users.length },
              {
                label: 'Active Subscribers',
                value: subSnapshot?.counts.activeSubscribers ?? 0,
              },
              { label: 'Users on Trial', value: subSnapshot?.counts.onTrial ?? 0 },
              { label: 'Expired Trials', value: subSnapshot?.counts.trialExpired ?? 0 },
              {
                label: 'Generated Audiobooks',
                value: books.filter((b) => b.audioStatus === 'ready').length,
              },
              { label: 'Uploaded Books', value: books.length },
              { label: 'Active Jobs', value: activeJobs.length },
              { label: 'Failed Jobs', value: failedJobs.length },
            ].map((stat) => (
              <div
                key={stat.label}
                className="bg-white dark:bg-[#1E1B18] rounded-3xl p-5 shadow-[0_8px_24px_-16px_rgba(30,27,24,0.12)]"
              >
                <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">{stat.label}</p>
                <p className="text-3xl font-semibold font-mono tabular-nums mt-1">{stat.value}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {health && (
              <div className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 space-y-3 shadow-[0_8px_24px_-16px_rgba(30,27,24,0.12)]">
                <h2 className="font-display text-lg font-semibold">Live Service Probes</h2>
                <div className="space-y-2.5 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-[#6F675E] dark:text-[#A89F95]">Speech engine</span>
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      {health.ttsConfigured ? (
                        <CheckCircle2 className="w-4 h-4 text-[#2F7A4A]" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-[#DC624C]" />
                      )}
                      {health.ttsConfigured ? 'Ready' : 'Not configured'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#6F675E] dark:text-[#A89F95]">TTS model</span>
                    <span className="font-mono text-xs">{health.ttsModel}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#6F675E] dark:text-[#A89F95]">Audio storage writable</span>
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      {health.storageWritable ? (
                        <CheckCircle2 className="w-4 h-4 text-[#2F7A4A]" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-[#B43726]" />
                      )}
                      {health.storageWritable ? 'Yes' : 'No'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#6F675E] dark:text-[#A89F95]">Server uptime</span>
                    <span className="font-mono text-xs tabular-nums">
                      {Math.floor(health.uptimeSec / 60)}m {health.uptimeSec % 60}s
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#6F675E] dark:text-[#A89F95]">Upload limit</span>
                    <span className="font-mono text-xs tabular-nums">{health.maxUploadMb} MB</span>
                  </div>
                </div>
              </div>
            )}

            <div className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 space-y-3 shadow-[0_8px_24px_-16px_rgba(30,27,24,0.12)]">
              <h2 className="font-display text-lg font-semibold">Audio Storage Summary</h2>
              {storageSummary ? (
                <div className="space-y-2.5 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-[#6F675E] dark:text-[#A89F95]">Total stored audio</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {formatBytes(storageSummary.totalBytes)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#6F675E] dark:text-[#A89F95]">Chapter WAV files</span>
                    <span className="font-mono tabular-nums">{storageSummary.fileCount}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#6F675E] dark:text-[#A89F95]">Accounts with audio</span>
                    <span className="font-mono tabular-nums">{storageSummary.userCountWithAudio}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#6F675E] dark:text-[#A89F95]">Completed jobs</span>
                    <span className="font-mono tabular-nums">{completedJobs.length}</span>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">
                  Storage metrics are currently unavailable.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUBSCRIPTIONS TAB */}
      {tab === 'subscriptions' && (
        <div className="space-y-6">
          <section className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 space-y-4 shadow-[0_8px_24px_-16px_rgba(30,27,24,0.12)]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-semibold">Trials &amp; Subscriptions</h2>
                <p className="text-xs text-[#6F675E] dark:text-[#A89F95] mt-0.5">
                  Billing provider: <span className="font-mono">{subSnapshot?.billingConfig.provider || 'none'}</span> · Webhook configured:{' '}
                  <span className="font-semibold">
                    {subSnapshot?.billingConfig.webhookConfigured ? 'Yes' : 'No'}
                  </span>
                </p>
              </div>
              <span className="text-xs text-[#6F675E] dark:text-[#A89F95] tabular-nums">
                {subSnapshot?.counts.uniqueTrialEmails ?? 0} unique trial emails tracked
              </span>
            </div>

            {!subSnapshot || subSnapshot.subscriptions.length === 0 ? (
              <p className="text-sm text-[#6F675E] dark:text-[#A89F95]">
                No server-tracked trial or subscription records yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#EFE7DC] dark:border-[#2A2520] text-xs text-[#6F675E] dark:text-[#A89F95]">
                      <th className="pb-2.5 pr-4 font-medium">Account</th>
                      <th className="pb-2.5 pr-4 font-medium">Status</th>
                      <th className="pb-2.5 pr-4 font-medium">Trial Started</th>
                      <th className="pb-2.5 pr-4 font-medium">Expires</th>
                      <th className="pb-2.5 font-medium text-right">Remaining</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE7DC] dark:divide-[#2A2520]">
                    {subSnapshot.subscriptions.map((s) => (
                      <tr key={s.uid}>
                        <td className="py-3 pr-4">
                          <p className="font-medium truncate max-w-[220px]">{s.email || s.uid}</p>
                        </td>
                        <td className="py-3 pr-4 text-xs font-semibold capitalize">
                          <span
                            className={
                              s.status === 'active'
                                ? 'text-[#2F7A4A]'
                                : s.status === 'trial'
                                ? 'text-[#DC624C]'
                                : 'text-[#B43726]'
                            }
                          >
                            {s.status.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="py-3 pr-4 text-xs text-[#6F675E] dark:text-[#A89F95] tabular-nums whitespace-nowrap">
                          {new Date(s.trialStartedAtMs).toLocaleDateString()}
                        </td>
                        <td className="py-3 pr-4 text-xs text-[#6F675E] dark:text-[#A89F95] tabular-nums whitespace-nowrap">
                          {new Date(s.currentPeriodEndMs || s.trialExpiresAtMs).toLocaleDateString()}
                        </td>
                        <td className="py-3 text-right text-xs font-mono tabular-nums">
                          {s.remainingMs > 0 ? `${s.remainingDays}d` : '0d'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 space-y-3 shadow-[0_8px_24px_-16px_rgba(30,27,24,0.12)]">
            <h3 className="font-display text-lg font-semibold">Recent Verified Webhook Events</h3>
            {!subSnapshot || subSnapshot.recentWebhookEvents.length === 0 ? (
              <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">
                No billing webhook events processed yet.
              </p>
            ) : (
              <div className="divide-y divide-[#EFE7DC] dark:divide-[#2A2520]">
                {subSnapshot.recentWebhookEvents.map((ev) => (
                  <div key={`${ev.provider}-${ev.eventId}`} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-mono font-medium">{ev.eventType}</p>
                      <p className="text-[#6F675E] dark:text-[#A89F95]">
                        {ev.provider} · {ev.outcome}
                      </p>
                    </div>
                    <span className="font-mono text-[#8E857B] tabular-nums">
                      {new Date(ev.processedAtMs).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* USERS TAB */}
      {tab === 'users' && (
        <section className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 space-y-4 shadow-[0_8px_24px_-16px_rgba(30,27,24,0.12)]">
          <h2 className="font-display text-xl font-semibold">Accounts</h2>
          {users.length === 0 ? (
            <p className="text-sm text-[#6F675E] dark:text-[#A89F95]">No registered users found.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EFE7DC] dark:border-[#2A2520] text-xs text-[#6F675E] dark:text-[#A89F95]">
                    <th className="pb-2.5 pr-4 font-medium">User</th>
                    <th className="pb-2.5 pr-4 font-medium">Joined</th>
                    <th className="pb-2.5 pr-4 font-medium">Books</th>
                    <th className="pb-2.5 pr-4 font-medium">Status</th>
                    <th className="pb-2.5 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE7DC] dark:divide-[#2A2520]">
                  {users.map((u) => (
                    <tr key={u.uid}>
                      <td className="py-3 pr-4">
                        <p className="font-medium truncate max-w-[200px]">{u.displayName}</p>
                        <p className="text-xs text-[#6F675E] dark:text-[#A89F95] truncate max-w-[220px]">
                          {u.email}
                        </p>
                      </td>
                      <td className="py-3 pr-4 text-xs text-[#6F675E] dark:text-[#A89F95] tabular-nums whitespace-nowrap">
                        {formatTimestamp(u.createdAt)}
                      </td>
                      <td className="py-3 pr-4 text-xs font-mono tabular-nums">
                        {booksCountByUser[u.uid] || 0}
                      </td>
                      <td className="py-3 pr-4 text-xs">
                        {u.isDisabled ? (
                          <span className="text-[#B43726] font-semibold">Disabled</span>
                        ) : (
                          <span className="text-[#2F7A4A] font-medium">Active</span>
                        )}
                      </td>
                      <td className="py-3 text-right">
                        {u.uid !== user?.uid && (
                          <button
                            onClick={() => handleToggleUserDisabled(u)}
                            disabled={busyId === u.uid}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] text-xs font-semibold hover:bg-[#EFE7DC] dark:hover:bg-[#322C26] cursor-pointer disabled:opacity-50"
                          >
                            {u.isDisabled ? (
                              <>
                                <UserCheck className="w-3.5 h-3.5 text-[#2F7A4A]" /> Enable
                              </>
                            ) : (
                              <>
                                <UserX className="w-3.5 h-3.5 text-[#B43726]" /> Disable
                              </>
                            )}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* JOBS TAB */}
      {tab === 'jobs' && (
        <section className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 space-y-4 shadow-[0_8px_24px_-16px_rgba(30,27,24,0.12)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xl font-semibold">Audio Generation Jobs</h2>
            <div className="inline-flex bg-[#FAF6F1] dark:bg-[#26211C] rounded-xl p-1 text-xs">
              {(['all', 'active', 'completed', 'failed'] as JobFilter[]).map((f) => (
                <button
                  key={f}
                  onClick={() => setJobFilter(f)}
                  className={`px-3 py-1 rounded-lg font-semibold capitalize cursor-pointer ${
                    jobFilter === f
                      ? 'bg-white dark:bg-[#1E1B18] text-[#DC624C] shadow-sm'
                      : 'text-[#6F675E] dark:text-[#A89F95]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {filteredJobs.length === 0 ? (
            <p className="text-sm text-[#6F675E] dark:text-[#A89F95]">
              No jobs match this filter.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EFE7DC] dark:border-[#2A2520] text-xs text-[#6F675E] dark:text-[#A89F95]">
                    <th className="pb-2.5 pr-4 font-medium">Book</th>
                    <th className="pb-2.5 pr-4 font-medium">Mode / Voice</th>
                    <th className="pb-2.5 pr-4 font-medium">Progress</th>
                    <th className="pb-2.5 pr-4 font-medium">Status</th>
                    <th className="pb-2.5 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE7DC] dark:divide-[#2A2520]">
                  {filteredJobs.map((job) => (
                    <tr key={job.id}>
                      <td className="py-3 pr-4">
                        <p className="font-medium truncate max-w-[200px]">{job.bookTitle}</p>
                        {job.errorMessage && (
                          <p className="text-[11px] text-[#B43726] truncate max-w-[260px]">
                            {job.errorMessage}
                          </p>
                        )}
                        <p className="text-[11px] text-[#8E857B] tabular-nums">
                          Updated {formatTimestamp(job.updatedAt)}
                        </p>
                      </td>
                      <td className="py-3 pr-4 text-xs text-[#6F675E] dark:text-[#A89F95] capitalize whitespace-nowrap">
                        {job.audioMode} · {job.voiceName}
                      </td>
                      <td className="py-3 pr-4 text-xs font-mono tabular-nums whitespace-nowrap">
                        {job.completedChapters}/{job.totalChapters} ch
                        {job.retryCount > 0 ? ` (r${job.retryCount})` : ''}
                      </td>
                      <td className="py-3 pr-4 text-xs capitalize font-medium">
                        <span
                          className={
                            job.status === 'failed'
                              ? 'text-[#B43726]'
                              : job.status === 'completed'
                              ? 'text-[#2F7A4A]'
                              : 'text-[#DC624C]'
                          }
                        >
                          {job.status}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        {job.status === 'failed' && (
                          <button
                            onClick={() => handleRetryJob(job)}
                            disabled={busyId === job.id}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] text-xs font-semibold hover:bg-[#FBE9E5] hover:text-[#DC624C] cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Reset retry
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* MODERATION TAB */}
      {tab === 'moderation' && (
        <div className="space-y-6">
          {/* Reports Queue */}
          <section className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 space-y-4 shadow-[0_8px_24px_-16px_rgba(30,27,24,0.12)]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-semibold">Community Reports Queue</h2>
                <p className="text-xs text-[#6F675E] dark:text-[#A89F95] mt-0.5">
                  {openReportsCount} open report{openReportsCount === 1 ? '' : 's'} awaiting review
                </p>
              </div>
              <Flag className="w-5 h-5 text-[#DC624C]" />
            </div>

            {reports.length === 0 ? (
              <p className="text-sm text-[#6F675E] dark:text-[#A89F95]">
                No community reports have been submitted yet.
              </p>
            ) : (
              <div className="divide-y divide-[#EFE7DC] dark:divide-[#2A2520]">
                {reports.map((rep) => (
                  <div key={rep.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`px-2 py-0.5 rounded-lg font-semibold uppercase tracking-wide ${
                            rep.category === 'copyright'
                              ? 'bg-[#FBE9E5] dark:bg-[#3A221E] text-[#9A3323] dark:text-[#F7A394]'
                              : 'bg-[#FAF6F1] dark:bg-[#26211C] text-[#6F675E] dark:text-[#A89F95]'
                          }`}
                        >
                          {rep.category}
                        </span>
                        <span className="font-mono text-[#8E857B]">
                          {rep.targetType} · {rep.targetLabel}
                        </span>
                        <span
                          className={`font-semibold capitalize ${
                            rep.status === 'open'
                              ? 'text-[#DC624C]'
                              : rep.status === 'resolved'
                              ? 'text-[#2F7A4A]'
                              : 'text-[#8E857B]'
                          }`}
                        >
                          {rep.status}
                        </span>
                      </div>
                      {rep.details && (
                        <p className="text-sm text-[#3F3933] dark:text-[#DED6CC]">{rep.details}</p>
                      )}
                      <p className="text-[11px] text-[#8E857B]">
                        Reported by {rep.reporterName} · {formatTimestamp(rep.createdAt)}
                      </p>
                    </div>
                    {rep.status === 'open' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === rep.id}
                          onClick={() => handleResolveReport(rep, 'resolved')}
                          className="px-3 py-1.5 rounded-xl bg-[#EEF5F0] dark:bg-[#1E2E24] text-[#2F7A4A] dark:text-[#86C99E] text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          Resolve
                        </button>
                        <button
                          type="button"
                          disabled={busyId === rep.id}
                          onClick={() => handleResolveReport(rep, 'dismissed')}
                          className="px-3 py-1.5 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] text-[#6F675E] text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          Dismiss
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Posts Moderation */}
          <section className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 space-y-4 shadow-[0_8px_24px_-16px_rgba(30,27,24,0.12)]">
            <h2 className="font-display text-xl font-semibold">Recent Community Posts</h2>
            {modPosts.length === 0 ? (
              <p className="text-sm text-[#6F675E] dark:text-[#A89F95]">No community posts yet.</p>
            ) : (
              <div className="divide-y divide-[#EFE7DC] dark:divide-[#2A2520]">
                {modPosts.slice(0, 25).map((p) => (
                  <div key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 max-w-lg">
                      <p className="text-sm font-semibold truncate">
                        {p.title || p.snippetData?.bookTitle || `${p.type} post`}
                      </p>
                      <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">
                        @{p.authorUsername} · {p.type} ·{' '}
                        <span
                          className={
                            p.status === 'removed'
                              ? 'text-[#B43726] font-semibold'
                              : p.status === 'published'
                              ? 'text-[#2F7A4A]'
                              : 'text-[#8E857B]'
                          }
                        >
                          {p.status}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {p.status !== 'removed' ? (
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={() => handleSetPostModStatus(p, 'removed')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FBE9E5] dark:bg-[#3A221E] text-[#B43726] dark:text-[#F7A394] text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={() => handleSetPostModStatus(p, 'published')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EEF5F0] dark:bg-[#1E2E24] text-[#2F7A4A] dark:text-[#86C99E] text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                          Restore
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Creator Profiles Suspension */}
          <section className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 space-y-4 shadow-[0_8px_24px_-16px_rgba(30,27,24,0.12)]">
            <h2 className="font-display text-xl font-semibold">Creator Profiles</h2>
            {creatorProfiles.length === 0 ? (
              <p className="text-sm text-[#6F675E] dark:text-[#A89F95]">
                No public creator profiles created yet.
              </p>
            ) : (
              <div className="divide-y divide-[#EFE7DC] dark:divide-[#2A2520]">
                {creatorProfiles.map((cp) => (
                  <div key={cp.uid} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold">{cp.displayName}</p>
                      <p className="text-xs font-mono text-[#6F675E] dark:text-[#A89F95]">
                        @{cp.username} · {cp.followersCount || 0} followers ·{' '}
                        <span className={cp.isSuspended ? 'text-[#B43726] font-semibold' : 'text-[#2F7A4A]'}>
                          {cp.isSuspended ? 'Suspended' : 'Active'}
                        </span>
                      </p>
                    </div>
                    {cp.uid !== user?.uid && (
                      <button
                        type="button"
                        disabled={busyId === cp.uid}
                        onClick={() => handleToggleCreatorSuspended(cp)}
                        className="px-3 py-1.5 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] text-xs font-semibold hover:bg-[#EFE7DC] cursor-pointer disabled:opacity-50"
                      >
                        {cp.isSuspended ? 'Restore creator' : 'Suspend creator'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Community Guidelines & Snippet Limit */}
          <form
            onSubmit={handleSaveGuidelines}
            className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 space-y-4 shadow-[0_8px_24px_-16px_rgba(30,27,24,0.12)]"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-xl font-semibold">
                Community Guidelines &amp; Copyright Limit
              </h2>
              {guidelines && (
                <span className="text-[11px] font-mono text-[#8E857B]">
                  Snippet cap: {guidelines.snippetMaxChars} chars
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2 space-y-1.5">
                <label className="text-xs font-semibold text-[#6F675E] dark:text-[#A89F95]">
                  Title
                </label>
                <input
                  type="text"
                  value={guideTitle}
                  onChange={(e) => setGuideTitle(e.target.value)}
                  maxLength={120}
                  className="w-full rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#DC624C]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#6F675E] dark:text-[#A89F95]">
                  Snippet max characters
                </label>
                <input
                  type="number"
                  min={100}
                  max={1000}
                  value={guideMaxChars}
                  onChange={(e) => setGuideMaxChars(Number(e.target.value))}
                  className="w-full rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:border-[#DC624C]"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#6F675E] dark:text-[#A89F95]">
                Guidelines text
              </label>
              <textarea
                rows={5}
                value={guideRules}
                onChange={(e) => setGuideRules(e.target.value)}
                maxLength={8000}
                className="w-full rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] px-3.5 py-2.5 text-sm leading-relaxed focus:outline-none focus:border-[#DC624C]"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busyId === 'guidelines'}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                Save guidelines
              </button>
            </div>
          </form>
        </div>
      )}

      {/* LEGAL & COMPLIANCE TAB */}
      {tab === 'legal' && user && (
        <LegalComplianceTab
          actorUid={user.uid}
          actorEmail={user.email || ''}
          onAuditChanged={() => {
            listAdminAuditLogs()
              .then((logs) => setAuditLogs(logs))
              .catch(() => undefined);
          }}
        />
      )}

      {/* AUDIT LOG TAB */}
      {tab === 'audit' && (
        <section className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 space-y-4 shadow-[0_8px_24px_-16px_rgba(30,27,24,0.12)]">
          <h2 className="font-display text-xl font-semibold">Immutable Audit Trail</h2>
          {auditLogs.length === 0 ? (
            <p className="text-sm text-[#6F675E] dark:text-[#A89F95]">
              No administrative actions have been logged yet.
            </p>
          ) : (
            <div className="divide-y divide-[#EFE7DC] dark:divide-[#2A2520]">
              {auditLogs.map((log) => (
                <div key={log.id} className="py-3 flex flex-wrap items-start justify-between gap-2 text-sm">
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-medium text-[#1E1B18] dark:text-[#F5F0EA]">{log.detail}</p>
                    <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">
                      <span className="font-mono">{log.action}</span> · by {log.actorEmail}
                    </p>
                  </div>
                  <span className="text-[11px] font-mono text-[#8E857B] tabular-nums shrink-0">
                    {formatTimestamp(log.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
