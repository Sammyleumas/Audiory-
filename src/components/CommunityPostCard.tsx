import React from 'react';
import {
  Heart,
  MessageCircle,
  Repeat2,
  Bookmark,
  Share2,
  Flag,
  BookOpen,
  FileText,
  Sparkles,
  Quote,
  Trash2,
} from 'lucide-react';
import {
  buildRelativeTime,
  isSafeHttpUrl,
  type CommunityPost,
  type PostType,
} from '../types/community';
import { SnippetCard } from './SnippetCard';

interface CommunityPostCardProps {
  post: CommunityPost;
  isLiked: boolean;
  isSaved: boolean;
  isOwner: boolean;
  onOpenPost: (post: CommunityPost) => void;
  onOpenCreator: (username: string) => void;
  onOpenPublication?: (slug: string) => void;
  onToggleLike: (post: CommunityPost) => void;
  onToggleSave: (post: CommunityPost) => void;
  onReshare: (post: CommunityPost) => void;
  onShare: (post: CommunityPost) => void;
  onReport: (post: CommunityPost) => void;
  onDelete?: (post: CommunityPost) => void;
}

const TYPE_META: Record<PostType, { label: string; icon: React.ElementType }> = {
  snippet: { label: 'Snippet', icon: Quote },
  reflection: { label: 'Reflection', icon: Sparkles },
  article: { label: 'Article', icon: FileText },
  recommendation: { label: 'Recommendation', icon: BookOpen },
  'reading-update': { label: 'Reading Update', icon: BookOpen },
};

export const CommunityPostCard: React.FC<CommunityPostCardProps> = ({
  post,
  isLiked,
  isSaved,
  isOwner,
  onOpenPost,
  onOpenCreator,
  onOpenPublication,
  onToggleLike,
  onToggleSave,
  onReshare,
  onShare,
  onReport,
  onDelete,
}) => {
  const meta = TYPE_META[post.type] || TYPE_META.reflection;
  const MetaIcon = meta.icon;
  const timestampMs = post.publishedAtMs || post.createdAt?.toMillis?.() || Date.now();
  const isReshare = Boolean(post.reshareOfPostId && post.reshareMeta);

  return (
    <article className="bg-white dark:bg-[#1E1B18] rounded-3xl p-5 sm:p-6 shadow-[0_8px_28px_-18px_rgba(30,27,24,0.14)] border border-[#EDE5DA]/80 dark:border-[#2C2621] space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onOpenCreator(post.authorUsername)}
            className="w-10 h-10 rounded-full bg-[#EFE7DC] dark:bg-[#2C2621] overflow-hidden flex items-center justify-center shrink-0 text-sm font-display font-semibold text-[#DC624C] cursor-pointer"
          >
            {isSafeHttpUrl(post.authorPhotoUrl) ? (
              <img src={post.authorPhotoUrl} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
            ) : (
              (post.authorName || 'R').charAt(0).toUpperCase()
            )}
          </button>
          <div className="min-w-0">
            <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5">
              <button
                type="button"
                onClick={() => onOpenCreator(post.authorUsername)}
                className="text-sm font-semibold text-[#1E1B18] dark:text-[#F5F0EA] hover:text-[#DC624C] cursor-pointer truncate"
              >
                {post.authorName}
              </button>
              <span className="text-xs text-[#8E857B]">@{post.authorUsername}</span>
              <span className="text-xs text-[#8E857B]">· {buildRelativeTime(timestampMs)}</span>
            </div>
            <div className="flex items-center flex-wrap gap-2 text-[11px] text-[#6F675E] dark:text-[#A89F95] mt-0.5">
              <span className="inline-flex items-center gap-1">
                <MetaIcon className="w-3 h-3 text-[#DC624C]" />
                {isReshare ? 'Reshared' : meta.label}
              </span>
              {post.publicationTitle && post.publicationSlug && onOpenPublication && (
                <>
                  <span>in</span>
                  <button
                    type="button"
                    onClick={() => onOpenPublication(post.publicationSlug!)}
                    className="font-semibold text-[#DC624C] hover:underline cursor-pointer"
                  >
                    {post.publicationTitle}
                  </button>
                </>
              )}
              {post.status === 'draft' && (
                <span className="px-2 py-0.5 rounded-full bg-[#F3ECE3] dark:bg-[#2A241F] font-semibold">
                  Draft
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isOwner && onDelete ? (
            <button
              type="button"
              onClick={() => onDelete(post)}
              aria-label="Delete post"
              title="Delete post"
              className="w-8 h-8 rounded-full flex items-center justify-center text-[#8E857B] hover:text-[#B43726] hover:bg-[#FBE9E5] dark:hover:bg-[#3A221E] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onReport(post)}
              aria-label="Report post"
              title="Report post"
              className="w-8 h-8 rounded-full flex items-center justify-center text-[#8E857B] hover:text-[#DC624C] hover:bg-[#FAF6F1] dark:hover:bg-[#2A241F] cursor-pointer"
            >
              <Flag className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="space-y-3">
        {isReshare && post.reshareMeta ? (
          <>
            {post.content && (
              <p className="text-sm text-[#1E1B18] dark:text-[#F5F0EA] leading-relaxed whitespace-pre-wrap">
                {post.content}
              </p>
            )}
            <button
              type="button"
              onClick={() => onOpenPost({ ...post, id: post.reshareOfPostId! })}
              className="w-full text-left p-4 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] hover:border-[#DC624C]/50 transition-colors space-y-1.5 cursor-pointer"
            >
              <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">
                Originally by <span className="font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">{post.reshareMeta.originalAuthorName}</span>{' '}
                @{post.reshareMeta.originalAuthorUsername}
              </p>
              {post.reshareMeta.originalTitle && (
                <p className="font-display text-base font-semibold">{post.reshareMeta.originalTitle}</p>
              )}
              {post.reshareMeta.originalExcerpt && (
                <p className="text-xs text-[#6F675E] dark:text-[#A89F95] line-clamp-3 leading-relaxed">
                  {post.reshareMeta.originalExcerpt}
                </p>
              )}
            </button>
          </>
        ) : post.type === 'snippet' && post.snippetData ? (
          <>
            <button
              type="button"
              onClick={() => onOpenPost(post)}
              className="w-full text-left cursor-pointer block hover:opacity-[0.98] transition-opacity"
            >
              <SnippetCard snippet={post.snippetData} mode="feed" />
            </button>
            {post.content && (
              <p className="text-sm text-[#1E1B18] dark:text-[#F5F0EA] leading-relaxed whitespace-pre-wrap">
                {post.content}
              </p>
            )}
          </>
        ) : (
          <button
            type="button"
            onClick={() => onOpenPost(post)}
            className="w-full text-left space-y-2.5 cursor-pointer block group"
          >
            {post.type === 'article' && isSafeHttpUrl(post.coverImageUrl) && (
              <div className="w-full aspect-[16/9] rounded-2xl overflow-hidden bg-[#EFE7DC] dark:bg-[#26211C]">
                <img
                  src={post.coverImageUrl}
                  alt={post.title || ''}
                  className="w-full h-full object-cover group-hover:scale-[1.01] transition-transform duration-300"
                />
              </div>
            )}
            {post.title && (
              <h3 className="font-display text-xl sm:text-2xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA] group-hover:text-[#DC624C] transition-colors leading-snug">
                {post.title}
              </h3>
            )}
            {post.subtitle && (
              <p className="text-sm text-[#6F675E] dark:text-[#A89F95] leading-relaxed">
                {post.subtitle}
              </p>
            )}
            {post.type === 'article' ? (
              <p className="text-sm text-[#575048] dark:text-[#B8AFA5] leading-relaxed line-clamp-3">
                {post.excerpt}
              </p>
            ) : (
              <p className="text-sm text-[#1E1B18] dark:text-[#F5F0EA] leading-relaxed whitespace-pre-wrap line-clamp-6">
                {post.content}
              </p>
            )}
            {post.bookAttribution?.title && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] text-xs text-[#6F675E] dark:text-[#A89F95]">
                <BookOpen className="w-3.5 h-3.5 text-[#DC624C] shrink-0" />
                <span className="font-medium text-[#1E1B18] dark:text-[#F5F0EA] truncate">
                  {post.bookAttribution.title}
                </span>
                {post.bookAttribution.author && (
                  <span className="truncate">by {post.bookAttribution.author}</span>
                )}
              </div>
            )}
          </button>
        )}

        {post.tags && post.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {post.tags.map((tag) => (
              <span
                key={tag}
                className="text-[11px] font-medium text-[#6F675E] dark:text-[#A89F95] bg-[#FAF6F1] dark:bg-[#26211C] px-2.5 py-0.5 rounded-full"
              >
                #{tag}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Action Bar */}
      {post.status === 'published' && (
        <div className="pt-3 border-t border-[#F0E8DE] dark:border-[#2A2520] flex items-center justify-between gap-2 text-xs text-[#6F675E] dark:text-[#A89F95]">
          <div className="flex items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => onToggleLike(post)}
              className={`min-h-[36px] px-2.5 rounded-xl inline-flex items-center gap-1.5 font-medium transition-colors cursor-pointer ${
                isLiked
                  ? 'text-[#DC624C] bg-[#FDF2EF] dark:bg-[#2F211E]'
                  : 'hover:bg-[#FAF6F1] dark:hover:bg-[#26211C]'
              }`}
            >
              <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
              <span className="tabular-nums">{post.likesCount || 0}</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenPost(post)}
              className="min-h-[36px] px-2.5 rounded-xl inline-flex items-center gap-1.5 font-medium hover:bg-[#FAF6F1] dark:hover:bg-[#26211C] transition-colors cursor-pointer"
            >
              <MessageCircle className="w-4 h-4" />
              <span className="tabular-nums">{post.commentsCount || 0}</span>
            </button>

            <button
              type="button"
              onClick={() => onReshare(post)}
              className="min-h-[36px] px-2.5 rounded-xl inline-flex items-center gap-1.5 font-medium hover:bg-[#FAF6F1] dark:hover:bg-[#26211C] transition-colors cursor-pointer"
            >
              <Repeat2 className="w-4 h-4" />
              <span className="tabular-nums">{post.resharesCount || 0}</span>
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onToggleSave(post)}
              aria-label={isSaved ? 'Remove from saved' : 'Save post'}
              className={`min-h-[36px] w-9 rounded-xl inline-flex items-center justify-center transition-colors cursor-pointer ${
                isSaved
                  ? 'text-[#DC624C] bg-[#FDF2EF] dark:bg-[#2F211E]'
                  : 'hover:bg-[#FAF6F1] dark:hover:bg-[#26211C]'
              }`}
            >
              <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => onShare(post)}
              aria-label="Share post"
              className="min-h-[36px] w-9 rounded-xl inline-flex items-center justify-center hover:bg-[#FAF6F1] dark:hover:bg-[#26211C] transition-colors cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </article>
  );
};
