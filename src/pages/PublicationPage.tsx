import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Share2,
  Flag,
  Settings,
  PenSquare,
  Check,
  Plus,
  X,
  ImagePlus,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  COMMUNITY_TOPICS,
  buildShareUrlForPublication,
  isSafeHttpUrl,
  type CommunityPost,
  type PublicProfile,
  type Publication,
} from '../types/community';
import {
  createResharePost,
  deleteCommunityPost,
  ensurePublicProfile,
  getPublicationBySlug,
  listPublicationPosts,
  listSubscribedPublicationIds,
  listUserLikedPostIds,
  listUserSavedPostIds,
  toggleFollowPublication,
  toggleLikePost,
  toggleSavePost,
  updatePublication,
} from '../services/communityService';
import { uploadCommunityMedia } from '../services/api';
import { CommunityPostCard } from '../components/CommunityPostCard';
import { ShareModal } from '../components/ShareModal';
import { ReportModal } from '../components/ReportModal';

interface PublicationPageProps {
  slug: string;
  onBack: () => void;
  onOpenPost: (postId: string) => void;
  onOpenCreator: (username: string) => void;
  onWriteArticle: (publicationId: string) => void;
  onRequireAuth?: () => void;
}

export const PublicationPage: React.FC<PublicationPageProps> = ({
  slug,
  onBack,
  onOpenPost,
  onOpenCreator,
  onWriteArticle,
  onRequireAuth,
}) => {
  const { user, profile } = useAuth();
  const [myProfile, setMyProfile] = useState<PublicProfile | null>(null);
  const [pub, setPub] = useState<Publication | null>(null);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [subscribed, setSubscribed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busySub, setBusySub] = useState(false);
  const [error, setError] = useState('');

  const [shareOpen, setShareOpen] = useState(false);
  const [sharePost, setSharePost] = useState<CommunityPost | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<{
    type: 'publication' | 'post';
    id: string;
    label: string;
  } | null>(null);

  // Settings modal (owner only)
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editLogo, setEditLogo] = useState('');
  const [editBanner, setEditBanner] = useState('');
  const [editTopics, setEditTopics] = useState<string[]>([]);
  const [editContributors, setEditContributors] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [uploading, setUploading] = useState<'logo' | 'banner' | null>(null);

  const loadPublication = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      let viewer: PublicProfile | null = null;
      if (user) {
        viewer = await ensurePublicProfile({
          uid: user.uid,
          displayName: profile?.displayName || user.displayName || 'Reader',
          photoUrl: user.photoURL || undefined,
        }).catch(() => null);
        setMyProfile(viewer);
      } else {
        setMyProfile(null);
      }

      const found = await getPublicationBySlug(slug);
      if (!found || found.status === 'removed') {
        setPub(null);
        setError('Publication not found.');
        setLoading(false);
        return;
      }

      setPub(found);
      const [pubPosts, likes, saves, subs] = await Promise.all([
        listPublicationPosts(found.id),
        viewer ? listUserLikedPostIds(viewer.uid) : Promise.resolve(new Set<string>()),
        viewer ? listUserSavedPostIds(viewer.uid) : Promise.resolve(new Set<string>()),
        viewer ? listSubscribedPublicationIds(viewer.uid) : Promise.resolve(new Set<string>()),
      ]);
      setPosts(pubPosts);
      setLikedIds(likes);
      setSavedIds(saves);
      setSubscribed(subs.has(found.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load publication.');
    } finally {
      setLoading(false);
    }
  }, [slug, user, profile?.displayName]);

  useEffect(() => {
    loadPublication();
  }, [loadPublication]);

  const isOwner = Boolean(myProfile && pub && myProfile.uid === pub.ownerId);
  const isContributor = Boolean(
    myProfile && pub && (isOwner || (pub.contributorIds || []).includes(myProfile.uid)),
  );

  const openSettings = () => {
    if (!pub) return;
    setEditTitle(pub.title);
    setEditDesc(pub.description || '');
    setEditLogo(pub.logoUrl || '');
    setEditBanner(pub.bannerUrl || '');
    setEditTopics(pub.topics || []);
    setEditContributors((pub.contributorIds || []).join(', '));
    setSettingsOpen(true);
  };

  const handleUploadAsset = async (file: File, kind: 'logo' | 'banner') => {
    setUploading(kind);
    try {
      const res = await uploadCommunityMedia(file);
      if (kind === 'logo') setEditLogo(res.url);
      else setEditBanner(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload image.');
    } finally {
      setUploading(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pub) return;
    setSavingSettings(true);
    try {
      const contributors = editContributors
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 10);
      await updatePublication(pub.id, {
        title: editTitle,
        description: editDesc,
        topics: editTopics,
        logoUrl: editLogo,
        bannerUrl: editBanner,
        contributorIds: contributors,
      });
      setPub((prev) =>
        prev
          ? {
              ...prev,
              title: editTitle,
              description: editDesc,
              topics: editTopics,
              logoUrl: editLogo,
              bannerUrl: editBanner,
              contributorIds: contributors,
            }
          : prev,
      );
      setSettingsOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save publication settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleToggleSub = async () => {
    if (!user) {
      onRequireAuth?.();
      return;
    }
    if (!myProfile || !pub) return;
    setBusySub(true);
    try {
      const next = await toggleFollowPublication(myProfile, pub, subscribed);
      setSubscribed(next);
      setPub((prev) =>
        prev
          ? {
              ...prev,
              followersCount: Math.max(0, (prev.followersCount || 0) + (next ? 1 : -1)),
            }
          : prev,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update subscription.');
    } finally {
      setBusySub(false);
    }
  };

  const handleToggleLike = async (post: CommunityPost) => {
    if (!user) {
      onRequireAuth?.();
      return;
    }
    if (!myProfile) return;
    const next = await toggleLikePost(myProfile, post, likedIds.has(post.id));
    setLikedIds((prev) => {
      const copy = new Set(prev);
      if (next) copy.add(post.id);
      else copy.delete(post.id);
      return copy;
    });
    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id ? { ...p, likesCount: Math.max(0, p.likesCount + (next ? 1 : -1)) } : p,
      ),
    );
  };

  const handleToggleSave = async (post: CommunityPost) => {
    if (!user) {
      onRequireAuth?.();
      return;
    }
    if (!myProfile) return;
    const next = await toggleSavePost(myProfile.uid, post.id, savedIds.has(post.id));
    setSavedIds((prev) => {
      const copy = new Set(prev);
      if (next) copy.add(post.id);
      else copy.delete(post.id);
      return copy;
    });
  };

  const handleReshare = async (post: CommunityPost) => {
    if (!user) {
      onRequireAuth?.();
      return;
    }
    if (!myProfile) return;
    await createResharePost(myProfile, post);
    setPosts((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, resharesCount: p.resharesCount + 1 } : p)),
    );
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto py-16 text-center text-sm text-[#6F675E] dark:text-[#A89F95]">
        Loading publication...
      </div>
    );
  }

  if (!pub) {
    return (
      <div className="max-w-2xl mx-auto py-16 text-center space-y-4">
        <p className="text-sm text-[#6F675E] dark:text-[#A89F95]">
          {error || 'Publication not found.'}
        </p>
        <button
          onClick={onBack}
          className="px-4 py-2 rounded-xl bg-[#DC624C] text-white text-sm font-semibold cursor-pointer"
        >
          Back to Community
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-14">
      <div className="flex items-center justify-between">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#6F675E] dark:text-[#A89F95] hover:text-[#1E1B18] dark:hover:text-[#F5F0EA] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSharePost(null);
              setShareOpen(true);
            }}
            aria-label="Share publication"
            className="w-10 h-10 rounded-full bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#2C2621] flex items-center justify-center text-[#5A524A] dark:text-[#BFB5AA] cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
          </button>
          {isOwner ? (
            <button
              type="button"
              onClick={openSettings}
              aria-label="Publication settings"
              className="w-10 h-10 rounded-full bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#2C2621] flex items-center justify-center text-[#5A524A] dark:text-[#BFB5AA] cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (!user) return onRequireAuth?.();
                setReportTarget({ type: 'publication', id: pub.id, label: pub.title });
                setReportOpen(true);
              }}
              aria-label="Report publication"
              className="w-10 h-10 rounded-full bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#2C2621] flex items-center justify-center text-[#5A524A] dark:text-[#BFB5AA] cursor-pointer"
            >
              <Flag className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Publication Masthead */}
      <section className="bg-white dark:bg-[#1E1B18] rounded-[28px] overflow-hidden shadow-[0_12px_36px_-18px_rgba(30,27,24,0.14)] border border-[#EFE7DC] dark:border-[#2A2520]">
        <div className="h-36 sm:h-44 bg-gradient-to-br from-[#F4E6D6] via-[#FAF5EE] to-[#ECD0C3] dark:from-[#29201A] dark:via-[#221D19] dark:to-[#35241D]">
          {pub.bannerUrl && isSafeHttpUrl(pub.bannerUrl) && (
            <img src={pub.bannerUrl} alt="" className="w-full h-full object-cover" />
          )}
        </div>

        <div className="p-6 sm:p-8 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4 -mt-14 relative z-10">
            <div className="w-20 h-20 rounded-2xl border-4 border-white dark:border-[#1E1B18] bg-[#FAF6F1] dark:bg-[#26211C] overflow-hidden flex items-center justify-center shadow-md">
              {pub.logoUrl && isSafeHttpUrl(pub.logoUrl) ? (
                <img src={pub.logoUrl} alt={pub.title} className="w-full h-full object-cover" />
              ) : (
                <BookOpen className="w-8 h-8 text-[#DC624C]" />
              )}
            </div>

            <div className="flex items-center gap-2 pt-4">
              {isContributor && (
                <button
                  type="button"
                  onClick={() => onWriteArticle(pub.id)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] text-xs font-semibold hover:border-[#DC624C] cursor-pointer"
                >
                  <PenSquare className="w-3.5 h-3.5" />
                  Write article
                </button>
              )}
              {myProfile && !isOwner && (
                <button
                  type="button"
                  disabled={busySub}
                  onClick={handleToggleSub}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-60 ${
                    subscribed
                      ? 'bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] text-[#1E1B18] dark:text-[#F5F0EA]'
                      : 'bg-[#DC624C] hover:bg-[#C8503B] text-white'
                  }`}
                >
                  {subscribed ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Subscribed
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" /> Subscribe
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <h1 className="font-display text-3xl font-semibold">{pub.title}</h1>
            <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">
              Curated by{' '}
              <button
                type="button"
                onClick={() => onOpenCreator(pub.ownerUsername)}
                className="font-semibold text-[#1E1B18] dark:text-[#F5F0EA] hover:text-[#DC624C] cursor-pointer"
              >
                {pub.ownerName} (@{pub.ownerUsername})
              </button>
            </p>
            {pub.description && (
              <p className="text-sm text-[#4A423B] dark:text-[#DAD2C8] leading-relaxed max-w-2xl">
                {pub.description}
              </p>
            )}
          </div>

          {pub.topics?.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {pub.topics.map((t) => (
                <span
                  key={t}
                  className="px-2.5 py-1 rounded-lg bg-[#FAF6F1] dark:bg-[#26211C] text-[11px] font-medium text-[#6F675E] dark:text-[#A89F95]"
                >
                  {t}
                </span>
              ))}
            </div>
          )}

          <div className="flex items-center gap-5 text-xs font-mono text-[#6F675E] dark:text-[#A89F95] pt-1">
            <span>{pub.followersCount || 0} subscribers</span>
            <span>{posts.length} published</span>
          </div>
        </div>
      </section>

      {error && (
        <div className="p-3.5 rounded-2xl bg-[#FBE9E5] dark:bg-[#3A221E] text-[#9A3323] dark:text-[#F7A394] text-sm">
          {error}
        </div>
      )}

      {/* Articles Feed */}
      <div className="space-y-4">
        <h2 className="font-display text-xl font-semibold">Published Issues</h2>
        {posts.length === 0 ? (
          <div className="bg-white dark:bg-[#1E1B18] rounded-3xl p-10 text-center text-sm text-[#6F675E] dark:text-[#A89F95]">
            No articles have been published here yet.
          </div>
        ) : (
          posts.map((post) => (
            <CommunityPostCard
              key={post.id}
              post={post}
              isLiked={likedIds.has(post.id)}
              isSaved={savedIds.has(post.id)}
              isOwner={Boolean(myProfile && post.authorId === myProfile.uid)}
              onOpenPost={(p) => onOpenPost(p.id)}
              onOpenCreator={onOpenCreator}
              onToggleLike={handleToggleLike}
              onToggleSave={handleToggleSave}
              onReshare={handleReshare}
              onShare={(p) => {
                setSharePost(p);
                setShareOpen(true);
              }}
              onReport={(p) => {
                if (!user) return onRequireAuth?.();
                setReportTarget({
                  type: 'post',
                  id: p.id,
                  label: p.title || `${p.type} in ${pub.title}`,
                });
                setReportOpen(true);
              }}
              onDelete={
                myProfile && post.authorId === myProfile.uid
                  ? async (p) => {
                      await deleteCommunityPost(p);
                      setPosts((prev) => prev.filter((item) => item.id !== p.id));
                    }
                  : undefined
              }
            />
          ))
        )}
      </div>

      {/* Settings Modal */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveSettings}
            className="bg-white dark:bg-[#1E1B18] rounded-3xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold">Publication Settings</h2>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[#FAF6F1] dark:hover:bg-[#2A2520] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-3">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] text-xs font-semibold cursor-pointer">
                <ImagePlus className="w-4 h-4" />
                {uploading === 'logo' ? 'Uploading logo...' : 'Upload logo'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) handleUploadAsset(f, 'logo');
                  }}
                />
              </label>
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] text-xs font-semibold cursor-pointer">
                <ImagePlus className="w-4 h-4" />
                {uploading === 'banner' ? 'Uploading banner...' : 'Upload banner'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) handleUploadAsset(f, 'banner');
                  }}
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#6F675E] dark:text-[#A89F95]">Title</label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                required
                maxLength={80}
                className="w-full rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#DC624C]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#6F675E] dark:text-[#A89F95]">
                Description
              </label>
              <textarea
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                rows={3}
                maxLength={400}
                className="w-full rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#DC624C]"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-[#6F675E] dark:text-[#A89F95]">Topics</label>
              <div className="flex flex-wrap gap-1.5">
                {COMMUNITY_TOPICS.map((t) => {
                  const selected = editTopics.includes(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() =>
                        setEditTopics((prev) =>
                          prev.includes(t)
                            ? prev.filter((x) => x !== t)
                            : prev.length < 6
                            ? [...prev, t]
                            : prev,
                        )
                      }
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                        selected
                          ? 'bg-[#DC624C] text-white'
                          : 'bg-[#FAF6F1] dark:bg-[#26211C] text-[#6F675E] dark:text-[#A89F95]'
                      }`}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#6F675E] dark:text-[#A89F95]">
                Contributor user IDs (comma-separated, optional)
              </label>
              <input
                type="text"
                value={editContributors}
                onChange={(e) => setEditContributors(e.target.value)}
                placeholder="uid_1, uid_2"
                className="w-full rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] px-3.5 py-2.5 text-xs font-mono focus:outline-none focus:border-[#DC624C]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[#6F675E] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingSettings}
                className="px-5 py-2 rounded-xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {savingSettings ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ShareModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title={sharePost ? sharePost.title || 'Article' : pub.title}
        text={sharePost ? sharePost.excerpt || sharePost.title : pub.description || ''}
        shareUrl={
          sharePost
            ? `${window.location.origin}/?post=${encodeURIComponent(sharePost.id)}`
            : buildShareUrlForPublication(pub.slug)
        }
        post={sharePost || undefined}
      />

      {reportTarget && (
        <ReportModal
          open={reportOpen}
          onClose={() => setReportOpen(false)}
          reporter={myProfile}
          targetType={reportTarget.type}
          targetId={reportTarget.id}
          targetLabel={reportTarget.label}
        />
      )}
    </div>
  );
};
