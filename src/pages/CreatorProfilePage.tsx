import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Edit3,
  Share2,
  Flag,
  UserPlus,
  UserCheck,
  X,
  ImagePlus,
  BookOpen,
  FileText,
  Lock,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  COMMUNITY_TOPICS,
  buildShareUrlForProfile,
  isSafeHttpUrl,
  type CommunityPost,
  type PublicProfile,
  type Publication,
} from '../types/community';
import {
  createResharePost,
  deleteCommunityPost,
  ensurePublicProfile,
  getPublicProfileByUid,
  getPublicProfileByUsername,
  isFollowingUser,
  listAuthorPosts,
  listFollowerIds,
  listFollowingIds,
  listSavedPosts,
  listUserLikedPostIds,
  listUserPublications,
  listUserSavedPostIds,
  toggleFollowCreator,
  toggleLikePost,
  toggleSavePost,
  updatePublicProfile,
} from '../services/communityService';
import { uploadCommunityMedia } from '../services/api';
import { CommunityPostCard } from '../components/CommunityPostCard';
import { ShareModal } from '../components/ShareModal';
import { ReportModal } from '../components/ReportModal';

type ProfileTab = 'posts' | 'articles' | 'snippets' | 'publications' | 'drafts' | 'saved';

interface CreatorProfilePageProps {
  username?: string;
  onBack: () => void;
  onOpenPost: (postId: string) => void;
  onOpenCreator: (username: string) => void;
  onOpenPublication: (slug: string) => void;
  onEditArticle: (post: CommunityPost) => void;
  onRequireAuth?: () => void;
}

export const CreatorProfilePage: React.FC<CreatorProfilePageProps> = ({
  username,
  onBack,
  onOpenPost,
  onOpenCreator,
  onOpenPublication,
  onEditArticle,
  onRequireAuth,
}) => {
  const { user, profile } = useAuth();
  const [myProfile, setMyProfile] = useState<PublicProfile | null>(null);
  const [creator, setCreator] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [savedPosts, setSavedPosts] = useState<CommunityPost[]>([]);
  const [publications, setPublications] = useState<Publication[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [following, setFollowing] = useState(false);
  const [busyFollow, setBusyFollow] = useState(false);
  const [tab, setTab] = useState<ProfileTab>('posts');

  // Modals
  const [editOpen, setEditOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [sharePost, setSharePost] = useState<CommunityPost | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<{
    type: 'profile' | 'post';
    id: string;
    label: string;
  } | null>(null);
  const [connectionsModal, setConnectionsModal] = useState<{
    kind: 'followers' | 'following';
    profiles: PublicProfile[];
    loading: boolean;
  } | null>(null);

  // Edit Profile form
  const [editUsername, setEditUsername] = useState('');
  const [editName, setEditName] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editPhoto, setEditPhoto] = useState('');
  const [editBanner, setEditBanner] = useState('');
  const [editInterests, setEditInterests] = useState<string[]>([]);
  const [editAllowFollows, setEditAllowFollows] = useState(true);
  const [editShowSnippets, setEditShowSnippets] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [editError, setEditError] = useState('');

  const loadProfile = useCallback(async () => {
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

      let target: PublicProfile | null = null;
      if (username) {
        target = await getPublicProfileByUsername(username);
      } else if (viewer) {
        target = viewer;
      }

      if (!target) {
        setCreator(null);
        setError('Creator profile not found.');
        setLoading(false);
        return;
      }

      setCreator(target);
      const ownerView = Boolean(viewer && viewer.uid === target.uid);

      const [authorPosts, pubs, likes, saves, isFol, savedList] = await Promise.all([
        listAuthorPosts(target.uid, ownerView),
        listUserPublications(target.uid),
        viewer ? listUserLikedPostIds(viewer.uid) : Promise.resolve(new Set<string>()),
        viewer ? listUserSavedPostIds(viewer.uid) : Promise.resolve(new Set<string>()),
        viewer && !ownerView ? isFollowingUser(viewer.uid, target.uid) : Promise.resolve(false),
        ownerView && viewer ? listSavedPosts(viewer.uid) : Promise.resolve([]),
      ]);

      setPosts(authorPosts);
      setPublications(pubs);
      setLikedIds(likes);
      setSavedIds(saves);
      setFollowing(isFol);
      setSavedPosts(savedList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load profile.');
    } finally {
      setLoading(false);
    }
  }, [user, profile?.displayName, username]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const isOwner = Boolean(myProfile && creator && myProfile.uid === creator.uid);

  const openEditModal = () => {
    if (!creator) return;
    setEditUsername(creator.username);
    setEditName(creator.displayName);
    setEditBio(creator.bio || '');
    setEditPhoto(creator.photoUrl || '');
    setEditBanner(creator.bannerUrl || '');
    setEditInterests(creator.interests || []);
    setEditAllowFollows(creator.allowFollows !== false);
    setEditShowSnippets(creator.showPublicSnippets !== false);
    setEditError('');
    setEditOpen(true);
  };

  const handleUploadImage = async (
    file: File,
    kind: 'avatar' | 'banner',
  ) => {
    if (kind === 'avatar') setUploadingAvatar(true);
    else setUploadingBanner(true);
    setEditError('');
    try {
      const res = await uploadCommunityMedia(file);
      if (kind === 'avatar') setEditPhoto(res.url);
      else setEditBanner(res.url);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to upload image.');
    } finally {
      if (kind === 'avatar') setUploadingAvatar(false);
      else setUploadingBanner(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creator) return;
    setSavingEdit(true);
    setEditError('');
    try {
      const updated = await updatePublicProfile(creator.uid, creator.username, {
        username: editUsername,
        displayName: editName,
        bio: editBio,
        photoUrl: editPhoto,
        bannerUrl: editBanner,
        interests: editInterests,
        allowFollows: editAllowFollows,
        showPublicSnippets: editShowSnippets,
      });
      setCreator(updated);
      setMyProfile(updated);
      setEditOpen(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Could not save profile changes.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleFollow = async () => {
    if (!user) {
      onRequireAuth?.();
      return;
    }
    if (!myProfile || !creator || isOwner) return;
    setBusyFollow(true);
    try {
      const next = await toggleFollowCreator(myProfile, creator.uid, following);
      setFollowing(next);
      setCreator((prev) =>
        prev
          ? {
              ...prev,
              followersCount: Math.max(0, (prev.followersCount || 0) + (next ? 1 : -1)),
            }
          : prev,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update follow status.');
    } finally {
      setBusyFollow(false);
    }
  };

  const openConnections = async (kind: 'followers' | 'following') => {
    if (!creator) return;
    setConnectionsModal({ kind, profiles: [], loading: true });
    try {
      const ids =
        kind === 'followers'
          ? await listFollowerIds(creator.uid)
          : await listFollowingIds(creator.uid);
      const resolved = await Promise.all(ids.slice(0, 40).map((id) => getPublicProfileByUid(id)));
      setConnectionsModal({
        kind,
        profiles: resolved.filter((p): p is PublicProfile => Boolean(p)),
        loading: false,
      });
    } catch {
      setConnectionsModal({ kind, profiles: [], loading: false });
    }
  };

  const handleToggleLike = async (post: CommunityPost) => {
    if (!user) {
      onRequireAuth?.();
      return;
    }
    if (!myProfile) return;
    const currently = likedIds.has(post.id);
    const next = await toggleLikePost(myProfile, post, currently);
    setLikedIds((prev) => {
      const copy = new Set(prev);
      if (next) copy.add(post.id);
      else copy.delete(post.id);
      return copy;
    });
    const delta = next ? 1 : -1;
    setPosts((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, likesCount: Math.max(0, p.likesCount + delta) } : p)),
    );
  };

  const handleToggleSave = async (post: CommunityPost) => {
    if (!user) {
      onRequireAuth?.();
      return;
    }
    if (!myProfile) return;
    const currently = savedIds.has(post.id);
    const next = await toggleSavePost(myProfile.uid, post.id, currently);
    setSavedIds((prev) => {
      const copy = new Set(prev);
      if (next) copy.add(post.id);
      else copy.delete(post.id);
      return copy;
    });
    if (!next && isOwner) {
      setSavedPosts((prev) => prev.filter((p) => p.id !== post.id));
    }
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

  const handleDeletePost = async (post: CommunityPost) => {
    await deleteCommunityPost(post);
    setPosts((prev) => prev.filter((p) => p.id !== post.id));
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto py-16 text-center text-sm text-[#6F675E] dark:text-[#A89F95]">
        Loading creator profile...
      </div>
    );
  }

  if (!creator) {
    return (
      <div className="max-w-2xl mx-auto py-16 text-center space-y-4">
        <p className="text-sm text-[#6F675E] dark:text-[#A89F95]">{error || 'Profile not found.'}</p>
        <button
          onClick={onBack}
          className="px-4 py-2 rounded-xl bg-[#DC624C] text-white text-sm font-semibold cursor-pointer"
        >
          Back to Community
        </button>
      </div>
    );
  }

  const publishedPosts = posts.filter((p) => p.status === 'published');
  const articlePosts = publishedPosts.filter((p) => p.type === 'article');
  const snippetPosts = publishedPosts.filter(
    (p) => p.type === 'snippet' && (isOwner || creator.showPublicSnippets !== false),
  );
  const draftPosts = posts.filter((p) => p.status === 'draft');

  const visiblePosts =
    tab === 'articles'
      ? articlePosts
      : tab === 'snippets'
      ? snippetPosts
      : tab === 'drafts'
      ? draftPosts
      : tab === 'saved'
      ? savedPosts
      : publishedPosts.filter((p) =>
          p.type === 'snippet' ? isOwner || creator.showPublicSnippets !== false : true,
        );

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
            className="w-10 h-10 rounded-full bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#2C2621] flex items-center justify-center text-[#5A524A] dark:text-[#BFB5AA] cursor-pointer"
            aria-label="Share profile"
          >
            <Share2 className="w-4 h-4" />
          </button>
          {!isOwner && (
            <button
              type="button"
              onClick={() => {
                if (!user) return onRequireAuth?.();
                setReportTarget({
                  type: 'profile',
                  id: creator.uid,
                  label: `@${creator.username}`,
                });
                setReportOpen(true);
              }}
              className="w-10 h-10 rounded-full bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#2C2621] flex items-center justify-center text-[#5A524A] dark:text-[#BFB5AA] cursor-pointer"
              aria-label="Report profile"
            >
              <Flag className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Profile Header Card */}
      <section className="bg-white dark:bg-[#1E1B18] rounded-[28px] overflow-hidden shadow-[0_12px_36px_-18px_rgba(30,27,24,0.14)] border border-[#EFE7DC] dark:border-[#2A2520]">
        <div className="h-36 sm:h-44 bg-gradient-to-br from-[#F3E2D2] via-[#FAF2E8] to-[#EBC8BA] dark:from-[#2B211C] dark:via-[#221D19] dark:to-[#3A2720] relative">
          {creator.bannerUrl && isSafeHttpUrl(creator.bannerUrl) && (
            <img src={creator.bannerUrl} alt="" className="w-full h-full object-cover" />
          )}
        </div>

        <div className="px-6 sm:px-8 pb-7">
          <div className="flex flex-wrap items-end justify-between gap-4 -mt-12 mb-4 relative z-10">
            <div className="w-24 h-24 rounded-full border-4 border-white dark:border-[#1E1B18] bg-[#E8DDD0] dark:bg-[#2C2621] overflow-hidden flex items-center justify-center text-2xl font-display font-semibold text-[#5A524A] dark:text-[#E7DFD5] shadow-md">
              {creator.photoUrl && isSafeHttpUrl(creator.photoUrl) ? (
                <img
                  src={creator.photoUrl}
                  alt={creator.displayName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                (creator.displayName || 'R').slice(0, 1).toUpperCase()
              )}
            </div>

            <div className="flex items-center gap-2 pt-2">
              {isOwner ? (
                <button
                  type="button"
                  onClick={openEditModal}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] text-xs font-semibold hover:border-[#DC624C] cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit profile
                </button>
              ) : creator.allowFollows !== false && myProfile ? (
                <button
                  type="button"
                  disabled={busyFollow}
                  onClick={handleToggleFollow}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors disabled:opacity-60 ${
                    following
                      ? 'bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] text-[#1E1B18] dark:text-[#F5F0EA]'
                      : 'bg-[#DC624C] hover:bg-[#C8503B] text-white'
                  }`}
                >
                  {following ? (
                    <>
                      <UserCheck className="w-3.5 h-3.5" /> Following
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-3.5 h-3.5" /> Follow
                    </>
                  )}
                </button>
              ) : null}
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold">
                {creator.displayName}
              </h1>
              <p className="text-sm font-mono text-[#6F675E] dark:text-[#A89F95]">
                @{creator.username}
              </p>
            </div>

            {creator.isSuspended && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#FBE9E5] dark:bg-[#3A221E] text-[#9A3323] dark:text-[#F7A394] text-xs font-medium">
                <ShieldAlert className="w-4 h-4" />
                This public profile is currently suspended from publishing.
              </div>
            )}

            {creator.bio && (
              <p className="text-sm text-[#3F3933] dark:text-[#DED6CC] leading-relaxed max-w-2xl">
                {creator.bio}
              </p>
            )}

            {creator.interests?.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {creator.interests.map((interest) => (
                  <span
                    key={interest}
                    className="px-2.5 py-1 rounded-lg bg-[#FAF6F1] dark:bg-[#26211C] text-[11px] font-medium text-[#6F675E] dark:text-[#A89F95]"
                  >
                    {interest}
                  </span>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-5 pt-2 text-sm">
              <button
                type="button"
                onClick={() => openConnections('followers')}
                className="hover:text-[#DC624C] cursor-pointer"
              >
                <span className="font-semibold font-mono tabular-nums">
                  {creator.followersCount || 0}
                </span>{' '}
                <span className="text-[#6F675E] dark:text-[#A89F95]">Followers</span>
              </button>
              <button
                type="button"
                onClick={() => openConnections('following')}
                className="hover:text-[#DC624C] cursor-pointer"
              >
                <span className="font-semibold font-mono tabular-nums">
                  {creator.followingCount || 0}
                </span>{' '}
                <span className="text-[#6F675E] dark:text-[#A89F95]">Following</span>
              </button>
              <div>
                <span className="font-semibold font-mono tabular-nums">
                  {publishedPosts.length}
                </span>{' '}
                <span className="text-[#6F675E] dark:text-[#A89F95]">Published</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {error && (
        <div className="p-3.5 rounded-2xl bg-[#FBE9E5] dark:bg-[#3A221E] text-[#9A3323] dark:text-[#F7A394] text-sm">
          {error}
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-[#E7DFD5] dark:border-[#2A2520]">
        {(
          [
            { id: 'posts', label: `Posts (${publishedPosts.length})` },
            { id: 'articles', label: `Articles (${articlePosts.length})` },
            { id: 'snippets', label: `Snippets (${snippetPosts.length})` },
            { id: 'publications', label: `Publications (${publications.length})` },
            ...(isOwner
              ? [
                  { id: 'drafts' as const, label: `Drafts (${draftPosts.length})`, private: true },
                  { id: 'saved' as const, label: `Saved (${savedPosts.length})`, private: true },
                ]
              : []),
          ] as Array<{ id: ProfileTab; label: string; private?: boolean }>
        ).map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`px-4 py-2.5 text-sm font-semibold whitespace-nowrap border-b-2 transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
              tab === item.id
                ? 'border-[#DC624C] text-[#DC624C] dark:text-[#F07F68]'
                : 'border-transparent text-[#6F675E] dark:text-[#A89F95] hover:text-[#1E1B18] dark:hover:text-[#F5F0EA]'
            }`}
          >
            {item.private && <Lock className="w-3 h-3" />}
            {item.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {tab === 'publications' ? (
        publications.length === 0 ? (
          <div className="bg-white dark:bg-[#1E1B18] rounded-3xl p-10 text-center text-sm text-[#6F675E] dark:text-[#A89F95]">
            No publications yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {publications.map((pub) => (
              <button
                key={pub.id}
                onClick={() => onOpenPublication(pub.slug)}
                className="bg-white dark:bg-[#1E1B18] rounded-3xl p-5 text-left border border-[#EFE7DC] dark:border-[#2A2520] hover:border-[#DC624C] transition-colors space-y-3 cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C] overflow-hidden flex items-center justify-center shrink-0">
                    {pub.logoUrl && isSafeHttpUrl(pub.logoUrl) ? (
                      <img src={pub.logoUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <BookOpen className="w-5 h-5 text-[#DC624C]" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="font-display text-lg font-semibold truncate">{pub.title}</p>
                    <p className="text-xs text-[#6F675E] dark:text-[#A89F95] font-mono">
                      {pub.followersCount || 0} subscribers · {pub.articlesCount || 0} articles
                    </p>
                  </div>
                </div>
                {pub.description && (
                  <p className="text-sm text-[#5A524A] dark:text-[#BFB5AA] line-clamp-2">
                    {pub.description}
                  </p>
                )}
              </button>
            ))}
          </div>
        )
      ) : visiblePosts.length === 0 ? (
        <div className="bg-white dark:bg-[#1E1B18] rounded-3xl p-10 text-center space-y-2 text-sm text-[#6F675E] dark:text-[#A89F95]">
          <FileText className="w-6 h-6 mx-auto opacity-50" />
          <p>
            {tab === 'drafts'
              ? 'No saved drafts yet.'
              : tab === 'saved'
              ? 'You have not bookmarked any community posts yet.'
              : 'Nothing published in this section yet.'}
          </p>
        </div>
      ) : tab === 'drafts' ? (
        <div className="space-y-3">
          {draftPosts.map((d) => (
            <div
              key={d.id}
              className="bg-white dark:bg-[#1E1B18] rounded-3xl p-5 border border-[#EFE7DC] dark:border-[#2A2520] flex flex-wrap items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-mono uppercase tracking-wider text-[#DC624C]">
                  Private draft · {d.type}
                </p>
                <p className="font-display text-lg font-semibold truncate">
                  {d.title || d.snippetData?.bookTitle || 'Untitled draft'}
                </p>
                {d.excerpt && (
                  <p className="text-xs text-[#6F675E] dark:text-[#A89F95] truncate max-w-lg">
                    {d.excerpt}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                {d.type === 'article' && (
                  <button
                    onClick={() => onEditArticle(d)}
                    className="px-3.5 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] text-xs font-semibold hover:text-[#DC624C] cursor-pointer"
                  >
                    Continue editing
                  </button>
                )}
                <button
                  onClick={() => handleDeletePost(d)}
                  className="px-3 py-2 rounded-xl text-xs font-semibold text-[#B43726] hover:bg-[#FBE9E5] dark:hover:bg-[#3A221E] cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {visiblePosts.map((post) => (
            <CommunityPostCard
              key={post.id}
              post={post}
              isLiked={likedIds.has(post.id)}
              isSaved={savedIds.has(post.id)}
              isOwner={Boolean(myProfile && post.authorId === myProfile.uid)}
              onOpenPost={(p) => onOpenPost(p.id)}
              onOpenCreator={onOpenCreator}
              onOpenPublication={onOpenPublication}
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
                  label: p.title || `${p.type} by @${p.authorUsername}`,
                });
                setReportOpen(true);
              }}
              onDelete={isOwner ? handleDeletePost : undefined}
            />
          ))}
        </div>
      )}

      {/* Followers / Following Modal */}
      {connectionsModal && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1E1B18] rounded-3xl w-full max-w-md max-h-[80vh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#EFE7DC] dark:border-[#2A2520] flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold capitalize">
                {connectionsModal.kind}
              </h2>
              <button
                onClick={() => setConnectionsModal(null)}
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[#FAF6F1] dark:hover:bg-[#2A2520] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-2">
              {connectionsModal.loading ? (
                <p className="text-sm text-[#6F675E] text-center py-6">Loading...</p>
              ) : connectionsModal.profiles.length === 0 ? (
                <p className="text-sm text-[#6F675E] text-center py-6">
                  No {connectionsModal.kind} yet.
                </p>
              ) : (
                connectionsModal.profiles.map((p) => (
                  <button
                    key={p.uid}
                    onClick={() => {
                      setConnectionsModal(null);
                      onOpenCreator(p.username);
                    }}
                    className="w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-[#FAF6F1] dark:hover:bg-[#26211C] text-left cursor-pointer"
                  >
                    <div className="w-10 h-10 rounded-full bg-[#E8DDD0] dark:bg-[#2C2621] overflow-hidden flex items-center justify-center shrink-0 font-semibold text-sm">
                      {p.photoUrl && isSafeHttpUrl(p.photoUrl) ? (
                        <img src={p.photoUrl} alt="" className="w-full h-full object-cover" />
                      ) : (
                        p.displayName.slice(0, 1).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{p.displayName}</p>
                      <p className="text-xs font-mono text-[#6F675E] dark:text-[#A89F95] truncate">
                        @{p.username}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Profile Modal */}
      {editOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProfile}
            className="bg-white dark:bg-[#1E1B18] rounded-3xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 sm:p-7 space-y-5 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold">Edit Public Profile</h2>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[#FAF6F1] dark:hover:bg-[#2A2520] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editError && (
              <div className="p-3 rounded-xl bg-[#FBE9E5] dark:bg-[#3A221E] text-[#9A3323] dark:text-[#F7A394] text-xs">
                {editError}
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] text-xs font-semibold cursor-pointer">
                <ImagePlus className="w-4 h-4" />
                {uploadingAvatar ? 'Uploading avatar...' : 'Upload avatar'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) handleUploadImage(f, 'avatar');
                  }}
                />
              </label>
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] text-xs font-semibold cursor-pointer">
                <ImagePlus className="w-4 h-4" />
                {uploadingBanner ? 'Uploading banner...' : 'Upload banner'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) handleUploadImage(f, 'banner');
                  }}
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#6F675E] dark:text-[#A89F95]">
                Display Name
              </label>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
                maxLength={80}
                className="w-full rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#DC624C]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#6F675E] dark:text-[#A89F95]">
                Public Username
              </label>
              <div className="flex items-center rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] px-3.5 py-2.5">
                <span className="text-sm font-mono text-[#8E857B] mr-1">@</span>
                <input
                  type="text"
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value)}
                  required
                  maxLength={24}
                  className="w-full bg-transparent text-sm font-mono focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#6F675E] dark:text-[#A89F95]">
                Bio (public)
              </label>
              <textarea
                value={editBio}
                onChange={(e) => setEditBio(e.target.value)}
                rows={3}
                maxLength={320}
                placeholder="Share what kinds of books and ideas you read..."
                className="w-full rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#DC624C]"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-[#6F675E] dark:text-[#A89F95]">
                Reading Interests
              </label>
              <div className="flex flex-wrap gap-1.5">
                {COMMUNITY_TOPICS.map((t) => {
                  const selected = editInterests.includes(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() =>
                        setEditInterests((prev) =>
                          prev.includes(t)
                            ? prev.filter((x) => x !== t)
                            : prev.length < 10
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

            <div className="space-y-3 pt-2 border-t border-[#EFE7DC] dark:border-[#2A2520]">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <p className="text-sm font-medium">Allow new followers</p>
                  <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">
                    Hide or show the Follow button on your public profile.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={editAllowFollows}
                  onChange={(e) => setEditAllowFollows(e.target.checked)}
                  className="w-4 h-4 accent-[#DC624C]"
                />
              </label>
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <p className="text-sm font-medium">Show published snippets</p>
                  <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">
                    Your private library highlights and notes are never public.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={editShowSnippets}
                  onChange={(e) => setEditShowSnippets(e.target.checked)}
                  className="w-4 h-4 accent-[#DC624C]"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[#6F675E] hover:bg-[#FAF6F1] dark:hover:bg-[#26211C] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-5 py-2 rounded-xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {savingEdit ? 'Saving...' : 'Save profile'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ShareModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title={sharePost ? sharePost.title || 'Audiory post' : `${creator.displayName} (@${creator.username})`}
        text={sharePost ? sharePost.excerpt || sharePost.title : creator.bio || ''}
        shareUrl={
          sharePost
            ? `${window.location.origin}/?post=${encodeURIComponent(sharePost.id)}`
            : buildShareUrlForProfile(creator.username)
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
