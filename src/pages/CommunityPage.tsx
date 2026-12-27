import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Search,
  Sparkles,
  FileText,
  Quote,
  BookOpen,
  Plus,
  Users,
  X,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  COMMUNITY_TOPICS,
  buildShareUrlForPost,
  isSafeHttpUrl,
  type CommunityPost,
  type PostType,
  type PublicProfile,
  type Publication,
  type SnippetStudioSeed,
} from '../types/community';
import {
  createOrPublishPost,
  createPublication,
  createResharePost,
  deleteCommunityPost,
  ensurePublicProfile,
  getCommunityGuidelines,
  listActivePublications,
  listFollowingIds,
  listPublicProfiles,
  listPublishedPosts,
  listSubscribedPublicationIds,
  listUserLikedPostIds,
  listUserSavedPostIds,
  toggleFollowCreator,
  toggleFollowPublication,
  toggleLikePost,
  toggleSavePost,
} from '../services/communityService';
import { CommunityPostCard } from '../components/CommunityPostCard';
import { SnippetStudio } from '../components/SnippetStudio';
import { ShareModal } from '../components/ShareModal';
import { ReportModal } from '../components/ReportModal';

type FeedTab = 'for-you' | 'following' | 'latest' | 'trending' | 'publications';

interface CommunityPageProps {
  onOpenPost: (postId: string) => void;
  onOpenCreator: (username: string) => void;
  onOpenPublication: (slug: string) => void;
  onOpenArticleEditor: (publicationId?: string) => void;
  onRequireAuth?: () => void;
}

const PAGE_SIZE = 12;

export const CommunityPage: React.FC<CommunityPageProps> = ({
  onOpenPost,
  onOpenCreator,
  onOpenPublication,
  onOpenArticleEditor,
  onRequireAuth,
}) => {
  const { user, profile } = useAuth();
  const [tab, setTab] = useState<FeedTab>('for-you');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTopic, setActiveTopic] = useState<string>('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const [me, setMe] = useState<PublicProfile | null>(null);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [publications, setPublications] = useState<Publication[]>([]);
  const [creators, setCreators] = useState<PublicProfile[]>([]);
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [subscribedPubIds, setSubscribedPubIds] = useState<Set<string>>(new Set());
  const [guidelinesText, setGuidelinesText] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Quick Post Composer
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerType, setComposerType] = useState<Exclude<PostType, 'snippet' | 'article'>>('reflection');
  const [composerTitle, setComposerTitle] = useState('');
  const [composerContent, setComposerContent] = useState('');
  const [composerBookTitle, setComposerBookTitle] = useState('');
  const [composerBookAuthor, setComposerBookAuthor] = useState('');
  const [composerTags, setComposerTags] = useState('');
  const [posting, setPosting] = useState(false);

  // Create Publication Modal
  const [pubModalOpen, setPubModalOpen] = useState(false);
  const [pubTitle, setPubTitle] = useState('');
  const [pubSlug, setPubSlug] = useState('');
  const [pubDesc, setPubDesc] = useState('');
  const [pubTopics, setPubTopics] = useState<string[]>([]);
  const [creatingPub, setCreatingPub] = useState(false);

  // Snippet Studio, Share, Report, Reshare
  const [snippetSeed, setSnippetSeed] = useState<SnippetStudioSeed | null>(null);
  const [sharePost, setSharePost] = useState<CommunityPost | null>(null);
  const [reportTarget, setReportTarget] = useState<CommunityPost | null>(null);
  const [reshareTarget, setReshareTarget] = useState<CommunityPost | null>(null);
  const [reshareNote, setReshareNote] = useState('');
  const [guidelinesOpen, setGuidelinesOpen] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2800);
  };

  const loadCommunity = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [postList, pubList, creatorList, guide] = await Promise.all([
        listPublishedPosts(100),
        listActivePublications(40),
        listPublicProfiles(40),
        getCommunityGuidelines(),
      ]);
      setPosts(postList);
      setPublications(pubList);
      setCreators(creatorList);
      setGuidelinesText(guide.rulesText);

      if (user) {
        const myProf = await ensurePublicProfile({
          uid: user.uid,
          displayName: profile?.displayName || user.displayName || 'Reader',
          photoUrl: user.photoURL || undefined,
        }).catch(() => null);
        setMe(myProf);

        const [fIds, lIds, sIds, pIds] = await Promise.all([
          listFollowingIds(user.uid).catch(() => [] as string[]),
          listUserLikedPostIds(user.uid).catch(() => new Set<string>()),
          listUserSavedPostIds(user.uid).catch(() => new Set<string>()),
          listSubscribedPublicationIds(user.uid).catch(() => new Set<string>()),
        ]);
        setFollowingIds(new Set(fIds));
        setLikedIds(lIds);
        setSavedIds(sIds);
        setSubscribedPubIds(pIds);
      } else {
        setMe(null);
        setFollowingIds(new Set());
        setLikedIds(new Set());
        setSavedIds(new Set());
        setSubscribedPubIds(new Set());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load the community feed right now.');
    } finally {
      setLoading(false);
    }
  }, [user, profile?.displayName]);

  useEffect(() => {
    loadCommunity();
  }, [loadCommunity]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = [...posts];

    if (tab === 'following') {
      list = list.filter((p) => followingIds.has(p.authorId) || p.authorId === user?.uid);
    }

    if (activeTopic) {
      const low = activeTopic.toLowerCase();
      list = list.filter(
        (p) =>
          p.tags?.some((t) => t.toLowerCase() === low) ||
          p.title?.toLowerCase().includes(low) ||
          p.bookAttribution?.title?.toLowerCase().includes(low),
      );
    }

    if (q) {
      list = list.filter((p) => {
        const haystack = [
          p.title,
          p.subtitle,
          p.content,
          p.excerpt,
          p.authorName,
          p.authorUsername,
          p.publicationTitle,
          p.bookAttribution?.title,
          p.bookAttribution?.author,
          p.snippetData?.excerpt,
          ...(p.tags || []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      });
    }

    if (tab === 'trending') {
      list.sort((a, b) => {
        const scoreA = (a.likesCount || 0) * 2 + (a.commentsCount || 0) * 3 + (a.resharesCount || 0) * 3;
        const scoreB = (b.likesCount || 0) * 2 + (b.commentsCount || 0) * 3 + (b.resharesCount || 0) * 3;
        if (scoreB !== scoreA) return scoreB - scoreA;
        return (b.publishedAtMs || 0) - (a.publishedAtMs || 0);
      });
    } else if (tab === 'for-you') {
      // Gently prioritize followed authors + recent articles/snippets + engagement
      list.sort((a, b) => {
        const boostA = (followingIds.has(a.authorId) ? 20 : 0) + (a.type === 'article' ? 4 : a.type === 'snippet' ? 3 : 0) + (a.likesCount || 0);
        const boostB = (followingIds.has(b.authorId) ? 20 : 0) + (b.type === 'article' ? 4 : b.type === 'snippet' ? 3 : 0) + (b.likesCount || 0);
        const recencyA = (a.publishedAtMs || 0) / (1000 * 60 * 60 * 12);
        const recencyB = (b.publishedAtMs || 0) / (1000 * 60 * 60 * 12);
        return boostB + recencyB - (boostA + recencyA);
      });
    } else {
      list.sort((a, b) => (b.publishedAtMs || 0) - (a.publishedAtMs || 0));
    }

    return list;
  }, [posts, tab, followingIds, user?.uid, activeTopic, searchQuery]);

  const filteredPublications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return publications.filter((pub) => {
      const matchTopic = !activeTopic || pub.topics?.includes(activeTopic);
      const matchQuery =
        !q ||
        `${pub.title} ${pub.description} ${pub.ownerName} ${pub.slug}`.toLowerCase().includes(q);
      return matchTopic && matchQuery;
    });
  }, [publications, searchQuery, activeTopic]);

  const suggestedCreators = useMemo(() => {
    return creators.filter((c) => c.uid !== user?.uid && !c.isSuspended).slice(0, 5);
  }, [creators, user?.uid]);

  const handleQuickPublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!me) {
      showToast('Please verify your email to publish.');
      return;
    }
    if (!composerContent.trim()) return;
    setPosting(true);
    try {
      const tags = composerTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 8);
      await createOrPublishPost({
        author: me,
        type: composerType,
        status: 'published',
        title: composerTitle.trim(),
        content: composerContent.trim(),
        bookAttribution: composerBookTitle.trim()
          ? { title: composerBookTitle.trim(), author: composerBookAuthor.trim() }
          : undefined,
        tags,
      });
      setComposerOpen(false);
      setComposerTitle('');
      setComposerContent('');
      setComposerBookTitle('');
      setComposerBookAuthor('');
      setComposerTags('');
      showToast('Published to Community.');
      await loadCommunity();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish post.');
    } finally {
      setPosting(false);
    }
  };

  const handleCreatePublication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!me) return;
    setCreatingPub(true);
    setError('');
    try {
      const created = await createPublication({
        owner: me,
        title: pubTitle,
        slug: pubSlug || undefined,
        description: pubDesc,
        topics: pubTopics,
      });
      setPubModalOpen(false);
      setPubTitle('');
      setPubSlug('');
      setPubDesc('');
      setPubTopics([]);
      showToast(`Created "${created.title}".`);
      onOpenPublication(created.slug);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create publication.');
    } finally {
      setCreatingPub(false);
    }
  };

  const requireSignedIn = (): boolean => {
    if (!user) {
      if (onRequireAuth) onRequireAuth();
      else showToast('Sign in to participate in the community.');
      return false;
    }
    return true;
  };

  const handleToggleLike = async (post: CommunityPost) => {
    if (!requireSignedIn()) return;
    if (!me) return showToast('Please verify your email to like posts.');
    const wasLiked = likedIds.has(post.id);
    setLikedIds((prev) => {
      const next = new Set(prev);
      wasLiked ? next.delete(post.id) : next.add(post.id);
      return next;
    });
    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? { ...p, likesCount: Math.max(0, (p.likesCount || 0) + (wasLiked ? -1 : 1)) }
          : p,
      ),
    );
    try {
      await toggleLikePost(me, post, wasLiked);
    } catch {
      await loadCommunity();
    }
  };

  const handleToggleSave = async (post: CommunityPost) => {
    if (!requireSignedIn() || !user) return;
    const wasSaved = savedIds.has(post.id);
    setSavedIds((prev) => {
      const next = new Set(prev);
      wasSaved ? next.delete(post.id) : next.add(post.id);
      return next;
    });
    try {
      await toggleSavePost(user.uid, post.id, wasSaved);
      showToast(wasSaved ? 'Removed from saved posts.' : 'Saved to your private bookmarks.');
    } catch {
      await loadCommunity();
    }
  };

  const handleConfirmReshare = async () => {
    if (!requireSignedIn()) return;
    if (!me || !reshareTarget) return;
    try {
      await createResharePost(me, reshareTarget, reshareNote);
      setReshareTarget(null);
      setReshareNote('');
      showToast('Reshared to your followers.');
      await loadCommunity();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not reshare.');
    }
  };

  const handleDeletePost = async (post: CommunityPost) => {
    try {
      await deleteCommunityPost(post);
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
      showToast('Post deleted.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete post.');
    }
  };

  const handleFollowToggle = async (target: PublicProfile) => {
    if (!requireSignedIn()) return;
    if (!me) return showToast('Verify your email to follow creators.');
    const wasFollowing = followingIds.has(target.uid);
    setFollowingIds((prev) => {
      const next = new Set(prev);
      wasFollowing ? next.delete(target.uid) : next.add(target.uid);
      return next;
    });
    try {
      await toggleFollowCreator(me, target.uid, wasFollowing);
    } catch {
      await loadCommunity();
    }
  };

  const handlePubFollowToggle = async (pub: Publication) => {
    if (!requireSignedIn()) return;
    if (!me) return showToast('Verify your email to subscribe.');
    const wasSub = subscribedPubIds.has(pub.id);
    setSubscribedPubIds((prev) => {
      const next = new Set(prev);
      wasSub ? next.delete(pub.id) : next.add(pub.id);
      return next;
    });
    setPublications((prev) =>
      prev.map((p) =>
        p.id === pub.id
          ? { ...p, followersCount: Math.max(0, (p.followersCount || 0) + (wasSub ? -1 : 1)) }
          : p,
      ),
    );
    try {
      await toggleFollowPublication(me, pub, wasSub);
    } catch {
      await loadCommunity();
    }
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Editorial Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#DC624C] mb-1">
            Audiory Community
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
            Ideas worth keeping
          </h1>
          <p className="text-sm text-[#6F675E] dark:text-[#A89F95] mt-1 max-w-xl">
            Curated book snippets, thoughtful reflections, long-form essays, and reader-led publications.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (!requireSignedIn()) return;
              setSnippetSeed({ excerpt: '' });
            }}
            className="px-4 py-2.5 rounded-2xl bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#312B25] text-xs font-semibold inline-flex items-center gap-1.5 hover:border-[#DC624C] cursor-pointer transition-colors"
          >
            <Quote className="w-3.5 h-3.5 text-[#DC624C]" />
            Snippet Studio
          </button>
          <button
            type="button"
            onClick={() => {
              if (!requireSignedIn()) return;
              onOpenArticleEditor();
            }}
            className="px-4 py-2.5 rounded-2xl bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#312B25] text-xs font-semibold inline-flex items-center gap-1.5 hover:border-[#DC624C] cursor-pointer transition-colors"
          >
            <FileText className="w-3.5 h-3.5 text-[#DC624C]" />
            Write Article
          </button>
          <button
            type="button"
            onClick={() => {
              if (!requireSignedIn()) return;
              setComposerOpen(true);
            }}
            className="px-4 py-2.5 rounded-2xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            New Post
          </button>
        </div>
      </div>

      {/* Tabs + Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E7DFD5] dark:border-[#28231E] pb-3">
        <div className="flex items-center gap-1 overflow-x-auto pb-1 lg:pb-0">
          {(
            [
              { id: 'for-you', label: 'For You' },
              { id: 'following', label: 'Following' },
              { id: 'latest', label: 'Latest' },
              { id: 'trending', label: 'Trending' },
              { id: 'publications', label: 'Publications' },
            ] as Array<{ id: FeedTab; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setVisibleCount(PAGE_SIZE);
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                tab === item.id
                  ? 'bg-[#DC624C] text-white'
                  : 'text-[#6F675E] dark:text-[#A89F95] hover:bg-[#EFE8DE] dark:hover:bg-[#24201C]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 lg:w-72">
            <Search className="w-4 h-4 text-[#8E857B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search essays, snippets, creators…"
              className="w-full pl-9 pr-4 py-2 rounded-full bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#312B25] text-xs outline-none focus:border-[#DC624C]"
            />
          </div>
          <button
            type="button"
            onClick={loadCommunity}
            aria-label="Refresh feed"
            className="w-9 h-9 rounded-full bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#312B25] flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Topic Filter Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setActiveTopic('')}
          className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer ${
            !activeTopic
              ? 'bg-[#1E1B18] dark:bg-[#F5F0EA] text-white dark:text-[#1E1B18]'
              : 'bg-white dark:bg-[#1E1B18] text-[#6F675E] dark:text-[#A89F95] border border-[#E7DFD5] dark:border-[#2C2621]'
          }`}
        >
          All topics
        </button>
        {COMMUNITY_TOPICS.map((topic) => (
          <button
            key={topic}
            type="button"
            onClick={() => setActiveTopic(activeTopic === topic ? '' : topic)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer ${
              activeTopic === topic
                ? 'bg-[#1E1B18] dark:bg-[#F5F0EA] text-white dark:text-[#1E1B18]'
                : 'bg-white dark:bg-[#1E1B18] text-[#6F675E] dark:text-[#A89F95] border border-[#E7DFD5] dark:border-[#2C2621]'
            }`}
          >
            {topic}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-[#FBE9E5] dark:bg-[#3A221E] text-[#9A3323] dark:text-[#F7A394] text-xs">
          {error}
        </div>
      )}

      {/* Main 2-column Editorial Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_310px] gap-7 items-start">
        {/* Feed Column */}
        <div className="space-y-5 min-w-0">
          {tab === 'publications' ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-semibold">Reader Publications</h2>
                <button
                  type="button"
                  onClick={() => {
                    if (!requireSignedIn()) return;
                    setPubModalOpen(true);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-[#DC624C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Start publication
                </button>
              </div>
              {loading ? (
                <div className="grid gap-4">
                  {[1, 2].map((n) => (
                    <div key={n} className="h-32 rounded-3xl audiory-shimmer" />
                  ))}
                </div>
              ) : filteredPublications.length === 0 ? (
                <div className="bg-white dark:bg-[#1E1B18] rounded-3xl p-10 text-center space-y-3 border border-[#E7DFD5] dark:border-[#2C2621]">
                  <BookOpen className="w-9 h-9 text-[#DC624C] mx-auto opacity-80" />
                  <h3 className="font-display text-xl font-semibold">No publications yet</h3>
                  <p className="text-xs text-[#6F675E] dark:text-[#A89F95] max-w-sm mx-auto">
                    Launch the first curated reading publication on Audiory and publish serialized essays around topics you love.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (!requireSignedIn()) return;
                      setPubModalOpen(true);
                    }}
                    className="px-5 py-2.5 rounded-xl bg-[#DC624C] text-white text-xs font-semibold cursor-pointer"
                  >
                    Create a publication
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {filteredPublications.map((pub) => {
                    const isSub = subscribedPubIds.has(pub.id);
                    return (
                      <div
                        key={pub.id}
                        className="bg-white dark:bg-[#1E1B18] rounded-3xl p-5 border border-[#EDE5DA] dark:border-[#2C2621] space-y-3 flex flex-col justify-between"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenPublication(pub.slug)}
                          className="text-left space-y-2 cursor-pointer"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-11 h-11 rounded-2xl bg-[#EFE7DC] dark:bg-[#2C2621] flex items-center justify-center font-display font-semibold text-lg text-[#DC624C] shrink-0 overflow-hidden">
                              {isSafeHttpUrl(pub.logoUrl) ? (
                                <img src={pub.logoUrl} alt="" className="w-full h-full object-cover" />
                              ) : (
                                pub.title.charAt(0).toUpperCase()
                              )}
                            </div>
                            <div className="min-w-0">
                              <h3 className="font-display text-lg font-semibold truncate">{pub.title}</h3>
                              <p className="text-[11px] text-[#8E857B] truncate">by @{pub.ownerUsername}</p>
                            </div>
                          </div>
                          {pub.description && (
                            <p className="text-xs text-[#6F675E] dark:text-[#A89F95] line-clamp-2 leading-relaxed">
                              {pub.description}
                            </p>
                          )}
                        </button>
                        <div className="flex items-center justify-between pt-2 border-t border-[#F0E8DE] dark:border-[#2A2520]">
                          <span className="text-[11px] text-[#8E857B] tabular-nums">
                            {pub.followersCount || 0} subscribers · {pub.articlesCount || 0} articles
                          </span>
                          <button
                            type="button"
                            onClick={() => handlePubFollowToggle(pub)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                              isSub
                                ? 'bg-[#EFE7DC] dark:bg-[#2A241F] text-[#1E1B18] dark:text-[#F5F0EA]'
                                : 'bg-[#DC624C] text-white'
                            }`}
                          >
                            {isSub ? 'Subscribed' : 'Subscribe'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : loading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-52 rounded-3xl audiory-shimmer" />
              ))}
            </div>
          ) : filteredPosts.length === 0 ? (
            <div className="bg-white dark:bg-[#1E1B18] rounded-3xl p-10 text-center space-y-3 border border-[#E7DFD5] dark:border-[#2C2621]">
              <Sparkles className="w-9 h-9 text-[#DC624C] mx-auto opacity-80" />
              <h3 className="font-display text-xl font-semibold">
                {tab === 'following'
                  ? 'Your Following feed is quiet'
                  : searchQuery || activeTopic
                  ? 'No matching posts found'
                  : 'Be the first to share a reflection'}
              </h3>
              <p className="text-xs text-[#6F675E] dark:text-[#A89F95] max-w-sm mx-auto leading-relaxed">
                {tab === 'following'
                  ? !user
                    ? 'Sign in for free to follow readers and writers and build a personalized feed.'
                    : 'Follow readers and writers from Discover to see their latest book snippets and essays here.'
                  : 'Turn a favorite passage into a quote card in Snippet Studio, or write your first essay.'}
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                {tab === 'following' && !user ? (
                  <button
                    type="button"
                    onClick={() => requireSignedIn()}
                    className="px-5 py-2.5 rounded-xl bg-[#DC624C] text-white text-xs font-semibold cursor-pointer"
                  >
                    Sign in to follow readers
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        if (!requireSignedIn()) return;
                        setSnippetSeed({ excerpt: '' });
                      }}
                      className="px-4 py-2.5 rounded-xl bg-[#DC624C] text-white text-xs font-semibold cursor-pointer"
                    >
                      Open Snippet Studio
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!requireSignedIn()) return;
                        setComposerOpen(true);
                      }}
                      className="px-4 py-2.5 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] text-xs font-semibold cursor-pointer"
                    >
                      Write a reflection
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <>
              {filteredPosts.slice(0, visibleCount).map((post) => (
                <CommunityPostCard
                  key={post.id}
                  post={post}
                  isLiked={likedIds.has(post.id)}
                  isSaved={savedIds.has(post.id)}
                  isOwner={Boolean(user && post.authorId === user.uid)}
                  onOpenPost={(p) => onOpenPost(p.id)}
                  onOpenCreator={onOpenCreator}
                  onOpenPublication={onOpenPublication}
                  onToggleLike={handleToggleLike}
                  onToggleSave={handleToggleSave}
                  onReshare={(p) => {
                    if (!requireSignedIn()) return;
                    setReshareTarget(p);
                  }}
                  onShare={(p) => setSharePost(p)}
                  onReport={(p) => {
                    if (!requireSignedIn()) return;
                    setReportTarget(p);
                  }}
                  onDelete={handleDeletePost}
                />
              ))}
              {visibleCount < filteredPosts.length && (
                <div className="text-center pt-2">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                    className="px-6 py-2.5 rounded-2xl bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#312B25] text-xs font-semibold hover:border-[#DC624C] cursor-pointer"
                  >
                    Load more ({filteredPosts.length - visibleCount} remaining)
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Right Discovery Rail */}
        <aside className="space-y-5 lg:sticky lg:top-6">
          {!user ? (
            <div className="bg-white dark:bg-[#1E1B18] rounded-3xl p-5 border border-[#EDE5DA] dark:border-[#2C2621] space-y-3">
              <h3 className="font-display text-lg font-semibold">Open to everyone</h3>
              <p className="text-xs text-[#6F675E] dark:text-[#A89F95] leading-relaxed">
                Audiory Community is free to read without a subscription. Sign in whenever you want to publish essays, create quote snippets, comment, or follow readers.
              </p>
              <button
                type="button"
                onClick={() => requireSignedIn()}
                className="w-full py-2.5 rounded-xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                Sign in to join
              </button>
            </div>
          ) : me ? (
            <div className="bg-white dark:bg-[#1E1B18] rounded-3xl p-5 border border-[#EDE5DA] dark:border-[#2C2621] space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-[#EFE7DC] dark:bg-[#2C2621] flex items-center justify-center font-display font-semibold text-[#DC624C] overflow-hidden shrink-0">
                  {isSafeHttpUrl(me.photoUrl) ? (
                    <img src={me.photoUrl} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  ) : (
                    me.displayName.charAt(0).toUpperCase()
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{me.displayName}</p>
                  <p className="text-xs text-[#8E857B] truncate">@{me.username}</p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#F0E8DE] dark:border-[#2A2520] text-center">
                <div>
                  <p className="text-sm font-mono font-semibold tabular-nums">{me.postsCount || 0}</p>
                  <p className="text-[10px] text-[#8E857B]">Posts</p>
                </div>
                <div>
                  <p className="text-sm font-mono font-semibold tabular-nums">{me.followersCount || 0}</p>
                  <p className="text-[10px] text-[#8E857B]">Followers</p>
                </div>
                <div>
                  <p className="text-sm font-mono font-semibold tabular-nums">{me.followingCount || 0}</p>
                  <p className="text-[10px] text-[#8E857B]">Following</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenCreator(me.username)}
                className="w-full py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] text-xs font-semibold hover:bg-[#EFE7DC] dark:hover:bg-[#312A24] cursor-pointer"
              >
                View public profile
              </button>
            </div>
          ) : null}

          {/* Readers to Follow */}
          <div className="bg-white dark:bg-[#1E1B18] rounded-3xl p-5 border border-[#EDE5DA] dark:border-[#2C2621] space-y-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#8E857B]">
              <Users className="w-3.5 h-3.5 text-[#DC624C]" />
              Readers to follow
            </div>
            {suggestedCreators.length === 0 ? (
              <p className="text-xs text-[#6F675E] dark:text-[#A89F95] leading-relaxed">
                As readers publish profiles and essays, creators to follow will appear here.
              </p>
            ) : (
              <div className="space-y-3">
                {suggestedCreators.map((c) => {
                  const isFol = followingIds.has(c.uid);
                  return (
                    <div key={c.uid} className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenCreator(c.username)}
                        className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                      >
                        <div className="w-8 h-8 rounded-full bg-[#EFE7DC] dark:bg-[#2C2621] flex items-center justify-center text-xs font-display font-semibold text-[#DC624C] shrink-0 overflow-hidden">
                          {isSafeHttpUrl(c.photoUrl) ? (
                            <img src={c.photoUrl} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                          ) : (
                            c.displayName.charAt(0).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{c.displayName}</p>
                          <p className="text-[11px] text-[#8E857B] truncate">@{c.username}</p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleFollowToggle(c)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 cursor-pointer ${
                          isFol
                            ? 'bg-[#EFE7DC] dark:bg-[#2A241F] text-[#6F675E] dark:text-[#A89F95]'
                            : 'bg-[#DC624C] text-white'
                        }`}
                      >
                        {isFol ? 'Following' : 'Follow'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-[#1E1B18] rounded-3xl p-5 border border-[#EDE5DA] dark:border-[#2C2621] space-y-2.5">
            <h3 className="font-display text-base font-semibold">Start a publication</h3>
            <p className="text-xs text-[#6F675E] dark:text-[#A89F95] leading-relaxed">
              Collect your essays, book notes, and themes into a clean Substack-style home.
            </p>
            <button
              type="button"
              onClick={() => {
                if (!requireSignedIn()) return;
                setPubModalOpen(true);
              }}
              className="w-full py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] text-xs font-semibold hover:bg-[#EFE7DC] dark:hover:bg-[#312A24] cursor-pointer"
            >
              Create publication
            </button>
            <button
              type="button"
              onClick={() => setGuidelinesOpen(true)}
              className="w-full text-[11px] text-[#8E857B] hover:text-[#DC624C] pt-1 cursor-pointer"
            >
              Read community guidelines
            </button>
          </div>
        </aside>
      </div>

      {/* Quick Post Composer Modal */}
      {composerOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setComposerOpen(false)}
        >
          <form
            onSubmit={handleQuickPublish}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg bg-white dark:bg-[#1E1B18] rounded-t-3xl sm:rounded-3xl p-6 space-y-4 shadow-2xl border border-[#E7DFD5] dark:border-[#2E2823]"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-semibold">Share with Community</h3>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[#F3ECE3] dark:hover:bg-[#2A241F] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 bg-[#FAF6F1] dark:bg-[#26211C] p-1 rounded-xl text-xs font-semibold">
              {(
                [
                  { id: 'reflection', label: 'Reflection' },
                  { id: 'recommendation', label: 'Recommend' },
                  { id: 'reading-update', label: 'Reading Update' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setComposerType(t.id)}
                  className={`py-2 rounded-lg cursor-pointer ${
                    composerType === t.id ? 'bg-white dark:bg-[#1E1B18] text-[#DC624C] shadow-sm' : 'text-[#6F675E]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <input
              value={composerTitle}
              maxLength={180}
              onChange={(e) => setComposerTitle(e.target.value)}
              placeholder="Headline (optional)"
              className="w-full rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] px-3.5 py-2.5 text-sm outline-none"
            />
            <textarea
              rows={5}
              required
              value={composerContent}
              onChange={(e) => setComposerContent(e.target.value)}
              placeholder={
                composerType === 'recommendation'
                  ? 'Why should fellow readers pick up this book?'
                  : composerType === 'reading-update'
                  ? 'What chapter or idea are you exploring today?'
                  : 'Share a thought from your reading…'
              }
              className="w-full rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] p-3.5 text-sm leading-relaxed outline-none resize-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={composerBookTitle}
                onChange={(e) => setComposerBookTitle(e.target.value)}
                placeholder="Book title (optional)"
                className="rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] px-3 py-2 text-xs outline-none"
              />
              <input
                value={composerBookAuthor}
                onChange={(e) => setComposerBookAuthor(e.target.value)}
                placeholder="Author (optional)"
                className="rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] px-3 py-2 text-xs outline-none"
              />
            </div>
            <input
              value={composerTags}
              onChange={(e) => setComposerTags(e.target.value)}
              placeholder="Topics separated by commas (e.g., Literature, History)"
              className="w-full rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] px-3 py-2 text-xs outline-none"
            />
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[#6F675E] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={posting}
                className="px-5 py-2.5 rounded-xl bg-[#DC624C] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {posting ? 'Publishing...' : 'Publish post'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create Publication Modal */}
      {pubModalOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setPubModalOpen(false)}
        >
          <form
            onSubmit={handleCreatePublication}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white dark:bg-[#1E1B18] rounded-t-3xl sm:rounded-3xl p-6 space-y-4 shadow-2xl border border-[#E7DFD5] dark:border-[#2E2823]"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-semibold">Start a Publication</h3>
              <button
                type="button"
                onClick={() => setPubModalOpen(false)}
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[#F3ECE3] dark:hover:bg-[#2A241F] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              required
              minLength={2}
              maxLength={80}
              value={pubTitle}
              onChange={(e) => setPubTitle(e.target.value)}
              placeholder="Publication name (e.g., Lagos Margin Notes)"
              className="w-full rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] px-3.5 py-2.5 text-sm outline-none"
            />
            <input
              maxLength={48}
              value={pubSlug}
              onChange={(e) => setPubSlug(e.target.value)}
              placeholder="URL handle (optional, e.g., lagos-margin-notes)"
              className="w-full rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] px-3.5 py-2 text-xs font-mono outline-none"
            />
            <textarea
              rows={3}
              maxLength={400}
              value={pubDesc}
              onChange={(e) => setPubDesc(e.target.value)}
              placeholder="What will readers find in this publication?"
              className="w-full rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] p-3 text-xs outline-none resize-none"
            />
            <div className="flex flex-wrap gap-1.5">
              {COMMUNITY_TOPICS.slice(0, 8).map((t) => {
                const active = pubTopics.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() =>
                      setPubTopics((prev) =>
                        active ? prev.filter((x) => x !== t) : [...prev, t].slice(0, 6),
                      )
                    }
                    className={`px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer ${
                      active ? 'bg-[#DC624C] text-white' : 'bg-[#FAF6F1] dark:bg-[#26211C] text-[#6F675E]'
                    }`}
                  >
                    {t}
                  </button>
                );
              })}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPubModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[#6F675E] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingPub}
                className="px-5 py-2 rounded-xl bg-[#DC624C] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {creatingPub ? 'Creating...' : 'Create publication'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reshare Modal */}
      {reshareTarget && (
        <div
          className="fixed inset-0 z-[75] bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setReshareTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white dark:bg-[#1E1B18] rounded-t-3xl sm:rounded-3xl p-6 space-y-4 shadow-2xl"
          >
            <h3 className="font-display text-xl font-semibold">Reshare to your followers</h3>
            <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">
              Attributes @{reshareTarget.authorUsername} without duplicating the full post.
            </p>
            <textarea
              rows={3}
              value={reshareNote}
              onChange={(e) => setReshareNote(e.target.value)}
              placeholder="Add your commentary (optional)…"
              className="w-full rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] p-3 text-xs outline-none resize-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReshareTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[#6F675E] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReshare}
                className="px-5 py-2 rounded-xl bg-[#DC624C] text-white text-xs font-semibold cursor-pointer"
              >
                Reshare
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Guidelines Modal */}
      {guidelinesOpen && (
        <div
          className="fixed inset-0 z-[75] bg-black/45 flex items-center justify-center p-4"
          onClick={() => setGuidelinesOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#1E1B18] rounded-3xl p-6 space-y-4 shadow-2xl"
          >
            <h3 className="font-display text-xl font-semibold">Community Guidelines</h3>
            <p className="text-xs text-[#453E37] dark:text-[#D5CBC0] whitespace-pre-wrap leading-relaxed">
              {guidelinesText}
            </p>
            <button
              type="button"
              onClick={() => setGuidelinesOpen(false)}
              className="w-full py-2.5 rounded-xl bg-[#DC624C] text-white text-xs font-semibold cursor-pointer"
            >
              Understood
            </button>
          </div>
        </div>
      )}

      {/* Snippet Studio */}
      {snippetSeed && (
        <SnippetStudio
          open={Boolean(snippetSeed)}
          onClose={() => setSnippetSeed(null)}
          seed={snippetSeed}
          creatorProfile={me}
          onPublished={async (_id, status) => {
            showToast(status === 'published' ? 'Snippet published to Community.' : 'Snippet saved as draft.');
            if (status === 'published') await loadCommunity();
          }}
        />
      )}

      {/* Share Modal */}
      <ShareModal
        open={Boolean(sharePost)}
        onClose={() => setSharePost(null)}
        title={sharePost?.title || sharePost?.snippetData?.bookTitle || 'Audiory Community Post'}
        text={sharePost?.excerpt || ''}
        shareUrl={sharePost ? buildShareUrlForPost(sharePost.id) : ''}
        post={sharePost || undefined}
      />

      {/* Report Modal */}
      <ReportModal
        open={Boolean(reportTarget)}
        onClose={() => setReportTarget(null)}
        reporter={me}
        targetType="post"
        targetId={reportTarget?.id || ''}
        targetLabel={reportTarget?.title || reportTarget?.excerpt?.slice(0, 80) || 'Community post'}
      />

      {toast && (
        <div className="fixed bottom-20 lg:bottom-8 left-1/2 -translate-x-1/2 z-[90] px-4 py-2 rounded-full bg-[#1E1B18] text-white text-xs font-medium shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
};
