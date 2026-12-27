import type { Timestamp } from 'firebase/firestore';

export type PostType =
  | 'snippet'
  | 'reflection'
  | 'article'
  | 'recommendation'
  | 'reading-update';

export type PostStatus = 'draft' | 'published' | 'removed';

export type SnippetTemplateId =
  | 'minimal-editorial'
  | 'classic-literature'
  | 'modern-typography'
  | 'warm-paper'
  | 'dark-editorial'
  | 'clean-minimal'
  | 'creative-gradient'
  | 'magazine-style';

export type SnippetDimensionId =
  | '1080x1080'
  | '1080x1920'
  | '1080x1350'
  | '1200x630';

export type SnippetFontFamily = 'fraunces' | 'georgia' | 'jakarta' | 'mono';

export interface SnippetDesignConfig {
  bgColor: string;
  bgGradientEnd?: string;
  textColor: string;
  accentColor: string;
  fontFamily: SnippetFontFamily;
  fontSizeScale: number; // 0.8 - 1.35
  textAlign: 'left' | 'center';
  verticalAlign: 'top' | 'center' | 'bottom';
  showDecorativeQuote: boolean;
  showBorder: boolean;
  showAttribution: boolean;
  showWatermark: boolean;
}

export interface SnippetData {
  excerpt: string; // capped at 600 chars for copyright safety when publishing
  originalExcerptLength?: number;
  heading?: string;
  reflection?: string;
  bookTitle?: string;
  bookAuthor?: string;
  chapterTitle?: string;
  pageHint?: string;
  template: SnippetTemplateId;
  dimension: SnippetDimensionId;
  design: SnippetDesignConfig;
}

export interface BookAttribution {
  title: string;
  author: string;
  chapterTitle?: string;
  pageHint?: string;
}

export interface ReshareMeta {
  originalAuthorId: string;
  originalAuthorName: string;
  originalAuthorUsername: string;
  originalType: PostType;
  originalTitle: string;
  originalExcerpt: string;
}

export interface PublicProfile {
  uid: string;
  username: string;
  displayName: string;
  bio: string;
  photoUrl: string;
  bannerUrl: string;
  interests: string[];
  allowFollows: boolean;
  showPublicSnippets: boolean;
  followersCount: number;
  followingCount: number;
  postsCount: number;
  isSuspended: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CommunityPost {
  id: string;
  authorId: string;
  authorUsername: string;
  authorName: string;
  authorPhotoUrl: string;
  type: PostType;
  status: PostStatus;
  title: string;
  subtitle: string;
  content: string;
  excerpt: string;
  snippetData?: SnippetData;
  bookAttribution?: BookAttribution;
  publicationId?: string;
  publicationSlug?: string;
  publicationTitle?: string;
  tags: string[];
  coverImageUrl: string;
  reshareOfPostId?: string;
  reshareMeta?: ReshareMeta;
  allowComments: boolean;
  likesCount: number;
  commentsCount: number;
  resharesCount: number;
  publishedAtMs: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CommunityComment {
  id: string;
  postId: string;
  postAuthorId: string;
  authorId: string;
  authorUsername: string;
  authorName: string;
  authorPhotoUrl: string;
  parentCommentId: string;
  body: string;
  status: 'active' | 'removed';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Publication {
  id: string;
  slug: string;
  title: string;
  description: string;
  logoUrl: string;
  bannerUrl: string;
  ownerId: string;
  ownerUsername: string;
  ownerName: string;
  contributorIds: string[];
  topics: string[];
  followersCount: number;
  articlesCount: number;
  status: 'active' | 'removed';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type NotificationType =
  | 'follow'
  | 'like'
  | 'comment'
  | 'reply'
  | 'reshare'
  | 'publication'
  | 'new_post'
  | 'moderation';

export interface CommunityNotification {
  id: string;
  recipientId: string;
  actorId: string;
  actorName: string;
  actorUsername: string;
  actorPhotoUrl: string;
  type: NotificationType;
  targetType: 'post' | 'comment' | 'profile' | 'publication';
  targetId: string;
  message: string;
  read: boolean;
  createdAt?: Timestamp;
}

export type ReportCategory =
  | 'spam'
  | 'harassment'
  | 'impersonation'
  | 'copyright'
  | 'inappropriate'
  | 'misinformation'
  | 'other';

export interface CommunityReport {
  id: string;
  reporterId: string;
  reporterName: string;
  targetType: 'post' | 'comment' | 'profile' | 'publication';
  targetId: string;
  targetLabel: string;
  category: ReportCategory;
  details: string;
  status: 'open' | 'reviewed' | 'resolved' | 'dismissed';
  resolutionNote: string;
  reviewedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CommunityGuidelinesConfig {
  title: string;
  rulesText: string;
  snippetMaxChars: number;
  updatedBy: string;
  updatedAt?: Timestamp;
}

export interface NotificationPreferences {
  follows: boolean;
  likes: boolean;
  comments: boolean;
  reshares: boolean;
  publications: boolean;
  newPosts: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  follows: true,
  likes: true,
  comments: true,
  reshares: true,
  publications: true,
  newPosts: true,
};

export interface SnippetStudioSeed {
  excerpt: string;
  bookTitle?: string;
  bookAuthor?: string;
  chapterTitle?: string;
  pageHint?: string;
  existingPost?: CommunityPost;
}

export const SNIPPET_DIMENSIONS: Record<
  SnippetDimensionId,
  { label: string; ratioLabel: string; width: number; height: number; aspectClass: string }
> = {
  '1080x1080': { label: 'Square Post', ratioLabel: '1:1', width: 1080, height: 1080, aspectClass: 'aspect-square' },
  '1080x1350': { label: 'Editorial Portrait', ratioLabel: '4:5', width: 1080, height: 1350, aspectClass: 'aspect-[4/5]' },
  '1080x1920': { label: 'Story / Status', ratioLabel: '9:16', width: 1080, height: 1920, aspectClass: 'aspect-[9/16]' },
  '1200x630': { label: 'Social Link Card', ratioLabel: '16:9', width: 1200, height: 630, aspectClass: 'aspect-[1200/630]' },
};

export interface SnippetTemplatePreset {
  id: SnippetTemplateId;
  name: string;
  tagline: string;
  design: SnippetDesignConfig;
}

export const SNIPPET_TEMPLATES: SnippetTemplatePreset[] = [
  {
    id: 'minimal-editorial',
    name: 'Minimal Editorial',
    tagline: 'Warm ivory, coral rule, calm serif',
    design: {
      bgColor: '#FAF6F1',
      textColor: '#1E1B18',
      accentColor: '#DC624C',
      fontFamily: 'fraunces',
      fontSizeScale: 1.0,
      textAlign: 'left',
      verticalAlign: 'center',
      showDecorativeQuote: true,
      showBorder: false,
      showAttribution: true,
      showWatermark: true,
    },
  },
  {
    id: 'classic-literature',
    name: 'Classic Literature',
    tagline: 'Double-ruled parchment & antique ink',
    design: {
      bgColor: '#F3EBDC',
      textColor: '#2B231B',
      accentColor: '#9C6B3B',
      fontFamily: 'georgia',
      fontSizeScale: 1.0,
      textAlign: 'center',
      verticalAlign: 'center',
      showDecorativeQuote: true,
      showBorder: true,
      showAttribution: true,
      showWatermark: true,
    },
  },
  {
    id: 'modern-typography',
    name: 'Modern Typography',
    tagline: 'Bold sans hierarchy with left bar',
    design: {
      bgColor: '#FFFFFF',
      textColor: '#141210',
      accentColor: '#DC624C',
      fontFamily: 'jakarta',
      fontSizeScale: 1.05,
      textAlign: 'left',
      verticalAlign: 'center',
      showDecorativeQuote: false,
      showBorder: false,
      showAttribution: true,
      showWatermark: true,
    },
  },
  {
    id: 'warm-paper',
    name: 'Warm Paper',
    tagline: 'Sunlit sandstone & earthy cocoa ink',
    design: {
      bgColor: '#EFE4D4',
      textColor: '#3B2F26',
      accentColor: '#B85A3F',
      fontFamily: 'fraunces',
      fontSizeScale: 1.0,
      textAlign: 'left',
      verticalAlign: 'center',
      showDecorativeQuote: true,
      showBorder: true,
      showAttribution: true,
      showWatermark: true,
    },
  },
  {
    id: 'dark-editorial',
    name: 'Dark Editorial',
    tagline: 'Deep espresso charcoal & coral accent',
    design: {
      bgColor: '#1B1815',
      textColor: '#F5EFE7',
      accentColor: '#F07F68',
      fontFamily: 'fraunces',
      fontSizeScale: 1.0,
      textAlign: 'left',
      verticalAlign: 'center',
      showDecorativeQuote: true,
      showBorder: false,
      showAttribution: true,
      showWatermark: true,
    },
  },
  {
    id: 'clean-minimal',
    name: 'Clean Minimal',
    tagline: 'Gallery white, generous whitespace',
    design: {
      bgColor: '#FCFBFA',
      textColor: '#23201D',
      accentColor: '#8B8177',
      fontFamily: 'jakarta',
      fontSizeScale: 0.96,
      textAlign: 'center',
      verticalAlign: 'center',
      showDecorativeQuote: false,
      showBorder: true,
      showAttribution: true,
      showWatermark: false,
    },
  },
  {
    id: 'creative-gradient',
    name: 'Creative Gradient',
    tagline: 'Soft apricot to warm terracotta wash',
    design: {
      bgColor: '#F6DFC9',
      bgGradientEnd: '#E8A58C',
      textColor: '#2D1C15',
      accentColor: '#9E3E2A',
      fontFamily: 'fraunces',
      fontSizeScale: 1.02,
      textAlign: 'left',
      verticalAlign: 'center',
      showDecorativeQuote: true,
      showBorder: false,
      showAttribution: true,
      showWatermark: true,
    },
  },
  {
    id: 'magazine-style',
    name: 'Magazine Style',
    tagline: 'Masthead rule & editorial pull-quote',
    design: {
      bgColor: '#F7F3ED',
      textColor: '#181614',
      accentColor: '#DC624C',
      fontFamily: 'georgia',
      fontSizeScale: 1.06,
      textAlign: 'left',
      verticalAlign: 'top',
      showDecorativeQuote: true,
      showBorder: true,
      showAttribution: true,
      showWatermark: true,
    },
  },
];

export const COMMUNITY_TOPICS = [
  'Literature',
  'African Writers',
  'History',
  'Essays',
  'Self-Growth',
  'Science',
  'Philosophy',
  'Business',
  'Poetry',
  'Memoir',
  'Technology',
  'Faith & Ethics',
];

export const REPORT_CATEGORIES: Array<{ id: ReportCategory; label: string; description: string }> = [
  { id: 'copyright', label: 'Copyright infringement', description: 'Unauthorized full-chapter or book copying' },
  { id: 'spam', label: 'Spam', description: 'Repetitive promotions or misleading links' },
  { id: 'harassment', label: 'Harassment', description: 'Targeted abuse, threats, or bullying' },
  { id: 'impersonation', label: 'Impersonation', description: 'Pretending to be another reader or author' },
  { id: 'inappropriate', label: 'Inappropriate content', description: 'Offensive, explicit, or unsafe material' },
  { id: 'misinformation', label: 'Misinformation / deceptive', description: 'Deliberately false or deceptive claims' },
  { id: 'other', label: 'Other', description: 'Another community guideline concern' },
];

export const SNIPPET_COPYRIGHT_MAX_CHARS = 600;

export function sanitizeUsername(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
}

export function sanitizeSlug(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('/api/community/media/')) return true;
  if (trimmed.startsWith('/api/covers/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function buildRelativeTime(ms: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'just now';
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function buildShareUrlForPost(postId: string): string {
  if (typeof window === 'undefined') return `/?post=${encodeURIComponent(postId)}`;
  return `${window.location.origin}/?post=${encodeURIComponent(postId)}`;
}

export function buildShareUrlForProfile(username: string): string {
  if (typeof window === 'undefined') return `/?u=${encodeURIComponent(username)}`;
  return `${window.location.origin}/?u=${encodeURIComponent(username)}`;
}

export function buildShareUrlForPublication(slug: string): string {
  if (typeof window === 'undefined') return `/?pub=${encodeURIComponent(slug)}`;
  return `${window.location.origin}/?pub=${encodeURIComponent(slug)}`;
}

export function makeCompositeId(a: string, b: string): string {
  return `${a}__${b}`;
}
