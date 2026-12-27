import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Heart,
  MessageCircle,
  Repeat2,
  Bookmark,
  Share2,
  Flag,
  BookOpen,
  Trash2,
  Edit3,
  Send,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  buildRelativeTime,
  buildShareUrlForPost,
  isSafeHttpUrl,
  type CommunityComment,
  type CommunityPost,
  type PublicProfile,
} from '../types/community';
import {
  addCommentToPost,
  createResharePost,
  deleteCommunityPost,
  ensurePublicProfile,
  getCommunityPost,
  listPostComments,
  listUserLikedPostIds,
  listUserSavedPostIds,
  removeComment,
  toggleLikePost,
  toggleSavePost,
  updateCommentBody,
} from '../services/communityService';
import { SnippetCard } from '../components/SnippetCard';
import { RichArticleBody } from '../components/RichArticleBody';
import { ShareModal } from '../components/ShareModal';
import { ReportModal } from '../components/ReportModal';

interface PostDetailPageProps {
  postId: string;
  onBack: () => void;
  onOpenCreator: (username: string) => void;
  onOpenPublication: (slug: string) => void;
  onEditArticle: (post: CommunityPost) => void;
  onOpenPost: (postId: string) => void;
  onRequireAuth?: () => void;
}

export const PostDetailPage: React.FC<PostDetailPageProps> = ({
  postId,
  onBack,
  onOpenCreator,
  onOpenPublication,
  onEditArticle,
  onOpenPost,
  onRequireAuth,
}) => {
  const { user, profile, isAdmin } = useAuth();
  const [me, setMe] = useState<PublicProfile | null>(null);
  const [post, setPost] = useState<CommunityPost | null>(null);
  const [comments, setComments] = useState<CommunityComment[]>([]);
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<CommunityComment | null>(null);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingBody, setEditingBody] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);

  const [shareOpen, setShareOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<{
    type: 'post' | 'comment';
    id: string;
    label: string;
  } | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [found, cmtList] = await Promise.all([
        getCommunityPost(postId),
        listPostComments(postId),
      ]);
      setPost(found);
      setComments(cmtList);
      if (user && found) {
        const [myProf, lIds, sIds] = await Promise.all([
          ensurePublicProfile({
            uid: user.uid,
            displayName: profile?.displayName || user.displayName || 'Reader',
            photoUrl: user.photoURL || undefined,
          }).catch(() => null),
          listUserLikedPostIds(user.uid),
          listUserSavedPostIds(user.uid),
        ]);
        setMe(myProf);
        setLiked(lIds.has(found.id));
        setSaved(sIds.has(found.id));
      } else {
        setMe(null);
        setLiked(false);
        setSaved(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load this post.');
    } finally {
      setLoading(false);
    }
  }, [postId, user, profile?.displayName]);

  useEffect(() => {
    load();
  }, [load]);

  const requireAuth = () => {
    if (!user) {
      if (onRequireAuth) onRequireAuth();
      else showToast('Sign in to participate.');
      return false;
    }
    return true;
  };

  const handleToggleLike = async () => {
    if (!requireAuth()) return;
    if (!post || !me) return showToast('Verify your email to like posts.');
    const prev = liked;
    setLiked(!prev);
    setPost((p) => (p ? { ...p, likesCount: Math.max(0, (p.likesCount || 0) + (prev ? -1 : 1)) } : p));
    try {
      await toggleLikePost(me, post, prev);
    } catch {
      await load();
    }
  };

  const handleToggleSave = async () => {
    if (!requireAuth()) return;
    if (!post || !user) return;
    const prev = saved;
    setSaved(!prev);
    try {
      await toggleSavePost(user.uid, post.id, prev);
      showToast(prev ? 'Removed from saved.' : 'Saved privately.');
    } catch {
      setSaved(prev);
    }
  };

  const handleReshare = async () => {
    if (!requireAuth()) return;
    if (!post || !me) return showToast('Verify your email to reshare.');
    try {
      await createResharePost(me, post);
      setPost((p) => (p ? { ...p, resharesCount: (p.resharesCount || 0) + 1 } : p));
      showToast('Reshared to your followers.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not reshare.');
    }
  };

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireAuth()) return;
    if (!post || !me || !commentText.trim()) return;
    setSubmittingComment(true);
    try {
      await addCommentToPost({
        actor: me,
        post,
        body: commentText,
        parentComment: replyTo,
      });
      setCommentText('');
      setReplyTo(null);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to post comment.');
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleSaveCommentEdit = async (commentId: string) => {
    try {
      await updateCommentBody(commentId, editingBody);
      setComments((prev) =>
        prev.map((c) => (c.id === commentId ? { ...c, body: editingBody.trim() } : c)),
      );
      setEditingCommentId(null);
      setEditingBody('');
      showToast('Comment updated.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to edit comment.');
    }
  };

  const handleDeleteComment = async (cmt: CommunityComment) => {
    try {
      await removeComment(cmt);
      setComments((prev) => prev.filter((c) => c.id !== cmt.id));
      setPost((p) => (p ? { ...p, commentsCount: Math.max(0, (p.commentsCount || 0) - 1) } : p));
      showToast('Comment removed.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to remove comment.');
    }
  };

  const handleDeletePost = async () => {
    if (!post) return;
    await deleteCommunityPost(post);
    onBack();
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto space-y-5 py-6">
        <div className="h-10 w-24 rounded-xl audiory-shimmer" />
        <div className="h-72 rounded-3xl audiory-shimmer" />
      </div>
    );
  }

  if (error || !post) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center space-y-4">
        <p className="font-display text-2xl font-semibold">Post unavailable</p>
        <p className="text-sm text-[#6F675E] dark:text-[#A89F95]">
          {error || 'This post may have been removed or made private.'}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="px-5 py-2.5 rounded-xl bg-[#DC624C] text-white text-xs font-semibold cursor-pointer"
        >
          Back to Community
        </button>
      </div>
    );
  }

  const isOwner = Boolean(user && post.authorId === user.uid);
  const topLevelComments = comments.filter((c) => !c.parentCommentId);
  const repliesByParent = comments.reduce<Record<string, CommunityComment[]>>((acc, c) => {
    if (c.parentCommentId) {
      acc[c.parentCommentId] = acc[c.parentCommentId] || [];
      acc[c.parentCommentId].push(c);
    }
    return acc;
  }, {});

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-12">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#6F675E] dark:text-[#A89F95] hover:text-[#1E1B18] dark:hover:text-[#F5F0EA] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
        <div className="flex items-center gap-2">
          {isOwner && post.type === 'article' && (
            <button
              type="button"
              onClick={() => onEditArticle(post)}
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#312B25] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" /> Edit
            </button>
          )}
          {(isOwner || isAdmin) && (
            <button
              type="button"
              onClick={handleDeletePost}
              className="px-3 py-1.5 rounded-xl bg-[#FBE9E5] dark:bg-[#3A221E] text-[#B43726] dark:text-[#F7A394] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete
            </button>
          )}
        </div>
      </div>

      <article className="bg-white dark:bg-[#1E1B18] rounded-[32px] p-6 sm:p-10 shadow-[0_12px_36px_-20px_rgba(30,27,24,0.16)] border border-[#EDE5DA] dark:border-[#2C2621] space-y-6">
        {/* Author Header */}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onOpenCreator(post.authorUsername)}
            className="flex items-center gap-3 text-left cursor-pointer"
          >
            <div className="w-11 h-11 rounded-full bg-[#EFE7DC] dark:bg-[#2C2621] flex items-center justify-center font-display font-semibold text-[#DC624C] overflow-hidden shrink-0">
              {isSafeHttpUrl(post.authorPhotoUrl) ? (
                <img src={post.authorPhotoUrl} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              ) : (
                post.authorName.charAt(0).toUpperCase()
              )}
            </div>
            <div>
              <p className="text-sm font-semibold">{post.authorName}</p>
              <p className="text-xs text-[#8E857B]">
                @{post.authorUsername} · {buildRelativeTime(post.publishedAtMs || Date.now())}
                {post.publicationTitle && post.publicationSlug && (
                  <>
                    {' · '}
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenPublication(post.publicationSlug!);
                      }}
                      className="text-[#DC624C] font-semibold hover:underline"
                    >
                      {post.publicationTitle}
                    </span>
                  </>
                )}
              </p>
            </div>
          </button>

          {!isOwner && (
            <button
              type="button"
              onClick={() => {
                if (!requireAuth()) return;
                setReportTarget({
                  type: 'post',
                  id: post.id,
                  label: post.title || post.excerpt.slice(0, 80),
                });
              }}
              className="p-2 rounded-full text-[#8E857B] hover:text-[#DC624C] hover:bg-[#FAF6F1] dark:hover:bg-[#26211C] cursor-pointer"
              aria-label="Report post"
            >
              <Flag className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Cover & Title */}
        {post.title && (
          <div className="space-y-2">
            <h1 className="font-display text-3xl sm:text-4xl font-semibold leading-tight text-[#1E1B18] dark:text-[#F5F0EA]">
              {post.title}
            </h1>
            {post.subtitle && (
              <p className="text-base sm:text-lg text-[#6F675E] dark:text-[#A89F95] leading-relaxed">
                {post.subtitle}
              </p>
            )}
          </div>
        )}

        {post.type === 'article' && isSafeHttpUrl(post.coverImageUrl) && (
          <img
            src={post.coverImageUrl}
            alt={post.title || ''}
            className="w-full rounded-2xl object-cover max-h-[460px]"
          />
        )}

        {/* Snippet Card */}
        {post.type === 'snippet' && post.snippetData && (
          <SnippetCard snippet={post.snippetData} mode="preview" className="max-w-lg mx-auto" />
        )}

        {/* Reshare Reference */}
        {post.reshareOfPostId && post.reshareMeta && (
          <button
            type="button"
            onClick={() => onOpenPost(post.reshareOfPostId!)}
            className="w-full text-left p-5 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] hover:border-[#DC624C]/60 space-y-1.5 cursor-pointer"
          >
            <p className="text-xs text-[#6F675E]">
              Originally by <span className="font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">{post.reshareMeta.originalAuthorName}</span> (@{post.reshareMeta.originalAuthorUsername})
            </p>
            {post.reshareMeta.originalTitle && (
              <p className="font-display text-lg font-semibold">{post.reshareMeta.originalTitle}</p>
            )}
            <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">{post.reshareMeta.originalExcerpt}</p>
          </button>
        )}

        {/* Article / Post Body */}
        {post.content && (
          post.type === 'article' ? (
            <RichArticleBody content={post.content} />
          ) : (
            <p className="text-[16px] leading-[1.8] whitespace-pre-wrap text-[#2A2520] dark:text-[#E5DDD3]">
              {post.content}
            </p>
          )
        )}

        {post.bookAttribution?.title && (
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C] text-xs text-[#6F675E] dark:text-[#A89F95]">
            <BookOpen className="w-4 h-4 text-[#DC624C]" />
            <span className="font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
              {post.bookAttribution.title}
            </span>
            {post.bookAttribution.author && <span>by {post.bookAttribution.author}</span>}
          </div>
        )}

        {/* Actions Bar */}
        <div className="pt-5 border-t border-[#F0E8DE] dark:border-[#2A2520] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleLike}
              className={`px-3.5 py-2 rounded-xl inline-flex items-center gap-1.5 font-semibold cursor-pointer ${
                liked ? 'bg-[#FDF2EF] dark:bg-[#2F211E] text-[#DC624C]' : 'bg-[#FAF6F1] dark:bg-[#26211C]'
              }`}
            >
              <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
              {post.likesCount || 0}
            </button>
            <span className="px-3.5 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] inline-flex items-center gap-1.5 font-semibold">
              <MessageCircle className="w-4 h-4" />
              {post.commentsCount || 0}
            </span>
            <button
              type="button"
              onClick={handleReshare}
              className="px-3.5 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] inline-flex items-center gap-1.5 font-semibold cursor-pointer"
            >
              <Repeat2 className="w-4 h-4" />
              {post.resharesCount || 0}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleSave}
              className={`px-3.5 py-2 rounded-xl inline-flex items-center gap-1.5 font-semibold cursor-pointer ${
                saved ? 'bg-[#FDF2EF] dark:bg-[#2F211E] text-[#DC624C]' : 'bg-[#FAF6F1] dark:bg-[#26211C]'
              }`}
            >
              <Bookmark className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
              {saved ? 'Saved' : 'Save'}
            </button>
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-[#1E1B18] dark:bg-[#F5F0EA] text-white dark:text-[#1E1B18] inline-flex items-center gap-1.5 font-semibold cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              Share
            </button>
          </div>
        </div>
      </article>

      {/* Discussion / Comments */}
      {post.allowComments && (
        <section className="bg-white dark:bg-[#1E1B18] rounded-[28px] p-6 sm:p-8 border border-[#EDE5DA] dark:border-[#2C2621] space-y-6">
          <h2 className="font-display text-xl font-semibold">
            Discussion ({comments.length})
          </h2>

          <form onSubmit={handleSubmitComment} className="space-y-2.5">
            {replyTo && (
              <div className="flex items-center justify-between text-xs bg-[#FAF6F1] dark:bg-[#26211C] px-3 py-1.5 rounded-lg">
                <span>Replying to @{replyTo.authorUsername}</span>
                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  className="text-[#DC624C] font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
            <div className="flex gap-2">
              <textarea
                rows={2}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                maxLength={2000}
                placeholder="Write a thoughtful comment…"
                className="flex-1 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] p-3 text-sm outline-none resize-none"
              />
              <button
                type="submit"
                disabled={submittingComment || !commentText.trim()}
                className="px-4 rounded-2xl bg-[#DC624C] text-white text-xs font-semibold inline-flex items-center gap-1.5 self-end py-3 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                Post
              </button>
            </div>
          </form>

          {topLevelComments.length === 0 ? (
            <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">
              No comments yet. Start the conversation above.
            </p>
          ) : (
            <div className="divide-y divide-[#F0E8DE] dark:divide-[#2A2520]">
              {topLevelComments.map((cmt) => {
                const canModerate = Boolean(
                  user && (cmt.authorId === user.uid || post.authorId === user.uid || isAdmin),
                );
                const replies = repliesByParent[cmt.id] || [];
                return (
                  <div key={cmt.id} className="py-4 space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenCreator(cmt.authorUsername)}
                          className="text-xs font-semibold hover:text-[#DC624C] cursor-pointer"
                        >
                          {cmt.authorName}{' '}
                          <span className="font-normal text-[#8E857B]">
                            @{cmt.authorUsername} · {buildRelativeTime(cmt.createdAt?.toMillis?.() || Date.now())}
                          </span>
                        </button>
                        <div className="flex items-center gap-2 text-[11px] text-[#8E857B]">
                          <button
                            type="button"
                            onClick={() => setReplyTo(cmt)}
                            className="hover:text-[#DC624C] cursor-pointer"
                          >
                            Reply
                          </button>
                          {user?.uid === cmt.authorId && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCommentId(cmt.id);
                                setEditingBody(cmt.body);
                              }}
                              className="hover:text-[#DC624C] cursor-pointer"
                            >
                              Edit
                            </button>
                          )}
                          {canModerate ? (
                            <button
                              type="button"
                              onClick={() => handleDeleteComment(cmt)}
                              className="hover:text-[#B43726] cursor-pointer"
                            >
                              Remove
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                if (!requireAuth()) return;
                                setReportTarget({
                                  type: 'comment',
                                  id: cmt.id,
                                  label: cmt.body.slice(0, 80),
                                });
                              }}
                              className="hover:text-[#DC624C] cursor-pointer"
                            >
                              Report
                            </button>
                          )}
                        </div>
                      </div>

                      {editingCommentId === cmt.id ? (
                        <div className="space-y-2 pt-1">
                          <textarea
                            rows={2}
                            value={editingBody}
                            onChange={(e) => setEditingBody(e.target.value)}
                            className="w-full rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] p-2 text-xs outline-none"
                          />
                          <div className="flex gap-2 justify-end">
                            <button
                              type="button"
                              onClick={() => setEditingCommentId(null)}
                              className="text-xs text-[#6F675E] cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveCommentEdit(cmt.id)}
                              className="px-3 py-1 rounded-lg bg-[#DC624C] text-white text-xs font-semibold cursor-pointer"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-sm text-[#2A2520] dark:text-[#E5DDD3] leading-relaxed whitespace-pre-wrap">
                          {cmt.body}
                        </p>
                      )}
                    </div>

                    {replies.length > 0 && (
                      <div className="pl-5 border-l border-[#E7DFD5] dark:border-[#312B25] space-y-2.5">
                        {replies.map((rep) => (
                          <div key={rep.id} className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => onOpenCreator(rep.authorUsername)}
                                className="text-xs font-semibold hover:text-[#DC624C] cursor-pointer"
                              >
                                {rep.authorName}{' '}
                                <span className="font-normal text-[#8E857B]">
                                  @{rep.authorUsername}
                                </span>
                              </button>
                              {(user?.uid === rep.authorId || user?.uid === post.authorId || isAdmin) && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteComment(rep)}
                                  className="text-[11px] text-[#8E857B] hover:text-[#B43726] cursor-pointer"
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                            <p className="text-xs text-[#453E37] dark:text-[#D5CBC0] leading-relaxed">
                              {rep.body}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      <ShareModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title={post.title || post.snippetData?.bookTitle || 'Audiory Post'}
        text={post.excerpt}
        shareUrl={buildShareUrlForPost(post.id)}
        post={post}
      />

      <ReportModal
        open={Boolean(reportTarget)}
        onClose={() => setReportTarget(null)}
        reporter={me}
        targetType={reportTarget?.type || 'post'}
        targetId={reportTarget?.id || ''}
        targetLabel={reportTarget?.label || ''}
      />

      {toast && (
        <div className="fixed bottom-20 lg:bottom-8 left-1/2 -translate-x-1/2 z-[90] px-4 py-2 rounded-full bg-[#1E1B18] text-white text-xs font-medium shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
};
