import type { Timestamp } from 'firebase/firestore';

export type ThemeMode = 'light' | 'dark';
export type AudioMode = 'natural' | 'immersive';
export type VoiceId = 'Kore' | 'Charon' | 'Fenrir' | 'Puck' | 'Zephyr';
export type AmbiencePreset =
  | 'none'
  | 'warm-library'
  | 'soft-rain'
  | 'deep-focus'
  | 'dusk-breeze'
  | 'coastal-waves'
  | 'custom';

export interface CustomAmbienceItem {
  id: string;
  name: string;
  ext: 'mp3' | 'wav' | 'ogg' | 'm4a';
  mimeType: string;
  sizeBytes: number;
  createdAtMs: number;
}
export type FileFormat = 'pdf' | 'docx' | 'epub' | 'txt';
export type ProcessingStatus = 'processing' | 'ready' | 'error';
export type BookAudioStatus = 'none' | 'queued' | 'generating' | 'ready' | 'error';
export type JobStatus = 'queued' | 'running' | 'completed' | 'failed';
export type ReadingTheme = 'light' | 'sepia' | 'dark';
export type ReadingFontFamily = 'serif' | 'literary' | 'sans' | 'mono';
export type ReadingWidth = 'narrow' | 'medium' | 'wide';
export type ReadingTextAlign = 'left' | 'justify';
export type ReadingStatus = 'none' | 'processing' | 'ready' | 'error';
export type AnnotationType = 'bookmark' | 'highlight' | 'note';
export type HighlightColor = 'none' | 'amber' | 'coral' | 'sage' | 'sky';

export interface ReadingPreferences {
  theme: ReadingTheme;
  fontFamily: ReadingFontFamily;
  fontSize: number;
  lineHeight: number;
  paragraphSpacing: number;
  readingWidth: ReadingWidth;
  textAlign: ReadingTextAlign;
}

export const DEFAULT_READING_PREFERENCES: ReadingPreferences = {
  theme: 'light',
  fontFamily: 'serif',
  fontSize: 18,
  lineHeight: 1.75,
  paragraphSpacing: 1.0,
  readingWidth: 'medium',
  textAlign: 'left',
};

export interface ReadingBlock {
  id: string;
  type: 'heading' | 'paragraph' | 'list' | 'table' | 'blockquote' | 'page-marker';
  level?: 1 | 2 | 3 | 4;
  text: string;
  items?: string[];
  ordered?: boolean;
  rows?: string[][];
  pageNumber?: number;
}

export interface ChapterAlignmentSegment {
  index: number;
  startSec: number;
  endSec: number;
  text: string;
}

export interface ChapterAlignmentData {
  available: boolean;
  granularity?: 'segment';
  durationSec?: number;
  generatedAtMs?: number;
  segments?: ChapterAlignmentSegment[];
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoUrl?: string;
  theme: ThemeMode;
  defaultVoice: VoiceId;
  defaultMode: AudioMode;
  defaultSpeed: number;
  defaultNarrationVolume: number;
  defaultAmbienceVolume: number;
  defaultAmbienceEnabled: boolean;
  copyrightAcknowledged: boolean;
  readingPreferences?: ReadingPreferences;
  notificationPreferences?: {
    follows: boolean;
    likes: boolean;
    comments: boolean;
    reshares: boolean;
    publications: boolean;
    newPosts: boolean;
  };
  isDisabled?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AdminAuditLogRecord {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType:
    | 'user'
    | 'job'
    | 'book'
    | 'settings'
    | 'post'
    | 'comment'
    | 'profile'
    | 'publication'
    | 'report'
    | 'guidelines'
    | 'legal-issue'
    | 'legal-doc'
    | 'legal-jurisdiction'
    | 'legal-assessment';
  targetId: string;
  detail: string;
  createdAt?: Timestamp;
}

export interface BookRecord {
  id: string;
  ownerId: string;
  title: string;
  author: string;
  originalFilename: string;
  fileType: FileFormat;
  fileSizeBytes: number;
  category: string;
  description: string;
  language: 'English';
  coverUrl: string;
  processingStatus: ProcessingStatus;
  audioStatus: BookAudioStatus;
  errorMessage: string;
  audioMode: AudioMode;
  voiceName: VoiceId;
  ambiencePreset: AmbiencePreset;
  customAmbienceId?: string;
  customAmbienceName?: string;
  chapterCount: number;
  hasChapters: boolean;
  totalWordCount: number;
  estimatedDurationSec: number;
  actualDurationSec: number;
  isLiked: boolean;
  isFinished: boolean;
  currentChapterIndex: number;
  currentPositionSec: number;
  progressPercent: number;
  lastPlayedAtMs: number;
  hasReadingContent?: boolean;
  readingStatus?: ReadingStatus;
  hasOriginalFile?: boolean;
  originalFileId?: string;
  originalFileExt?: FileFormat;
  totalPages?: number;
  readingChapterIndex?: number;
  readingBlockIndex?: number;
  readingProgressPercent?: number;
  readingFinished?: boolean;
  lastReadAtMs?: number;
  totalReadingTimeSec?: number;
  isSample: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BookChapterRecord {
  id: string;
  ownerId: string;
  bookId: string;
  index: number;
  title: string;
  contentText: string;
  wordCount: number;
  estimatedDurationSec: number;
  actualDurationSec: number;
  audioStatus: 'none' | 'generating' | 'ready' | 'error';
  audioReady: boolean;
  audioSizeBytes: number;
  errorMessage: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BookmarkRecord {
  id: string;
  ownerId: string;
  bookId: string;
  chapterId: string;
  chapterIndex: number;
  chapterTitle: string;
  positionSec: number;
  note: string;
  createdAt?: Timestamp;
}

export interface ReadingAnnotationRecord {
  id: string;
  ownerId: string;
  bookId: string;
  chapterId: string;
  chapterIndex: number;
  chapterTitle: string;
  blockIndex: number;
  startOffset: number;
  endOffset: number;
  type: AnnotationType;
  color: HighlightColor;
  selectedText: string;
  note: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AudioJobRecord {
  id: string;
  ownerId: string;
  bookId: string;
  bookTitle: string;
  audioMode: AudioMode;
  voiceName: VoiceId;
  ambiencePreset: AmbiencePreset;
  status: JobStatus;
  totalChapters: number;
  completedChapters: number;
  totalChunks: number;
  completedChunks: number;
  currentStep: string;
  errorMessage: string;
  retryCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface VoiceOption {
  id: VoiceId;
  name: string;
  gender: 'Female' | 'Male';
  tone: string;
  bestFor: string;
  previewLine: string;
}

export interface ExtractedDocumentResponse {
  ok: boolean;
  fileType: FileFormat;
  originalFilename: string;
  fileSizeBytes: number;
  originalFileId?: string;
  originalFileExt?: FileFormat;
  embeddedCoverUrl?: string;
  title: string;
  author: string;
  category: string;
  description: string;
  suggestedAmbience: AmbiencePreset;
  chapters: Array<{
    index: number;
    title: string;
    contentText: string;
    blocks?: ReadingBlock[];
    wordCount: number;
    estimatedDurationSec: number;
    pageStart?: number;
    pageEnd?: number;
  }>;
  hasChapters: boolean;
  totalWordCount: number;
  totalPages?: number;
  estimatedDurationSec: number;
  isScannedLikely: boolean;
  warning: string;
}

export type SubscriptionStatus =
  | 'trial'
  | 'active'
  | 'trial_expired'
  | 'cancelled'
  | 'past_due'
  | 'expired';

export interface SubscriptionView {
  uid: string;
  email: string;
  status: SubscriptionStatus;
  planCode: string | null;
  provider: string | null;
  trialStartedAtMs: number;
  trialExpiresAtMs: number;
  currentPeriodEndMs: number | null;
  cancelAtPeriodEnd: boolean;
  serverNowMs: number;
  trialDurationDays: 7;
  remainingMs: number;
  remainingDays: number;
  remainingHours: number;
  isTrialExpiringSoon: boolean;
  hasAccess: boolean;
  trialAlreadyConsumed: boolean;
}

export interface PaymentTransactionItem {
  id: string;
  provider: string;
  providerReference: string;
  amountMinor: number;
  currency: string;
  status: 'succeeded' | 'failed' | 'refunded';
  eventType: string;
  createdAtMs: number;
}

export interface BillingConfigInfo {
  configured: boolean;
  provider: 'none' | 'paystack' | 'flutterwave' | 'stripe';
  checkoutAvailable: boolean;
  webhookConfigured: boolean;
  message: string;
}

export interface WebhookEventItem {
  eventId: string;
  provider: string;
  eventType: string;
  verified: boolean;
  processedAtMs: number;
  outcome: string;
}

export interface AdminSubscriptionsSnapshot {
  counts: {
    total: number;
    onTrial: number;
    trialExpired: number;
    activeSubscribers: number;
    cancelled: number;
    pastDue: number;
    expired: number;
    uniqueTrialEmails: number;
  };
  subscriptions: SubscriptionView[];
  recentTransactions: PaymentTransactionItem[];
  recentWebhookEvents: WebhookEventItem[];
  billingConfig: BillingConfigInfo;
}

export type AppView =
  | 'home'
  | 'library'
  | 'community'
  | 'post-detail'
  | 'article-editor'
  | 'creator-profile'
  | 'publication'
  | 'notifications'
  | 'create'
  | 'profile'
  | 'subscription'
  | 'book-detail'
  | 'reader'
  | 'generate'
  | 'player'
  | 'admin';

export const COVER_PRESETS: Array<{ id: string; label: string; url: string }> = [
  { id: 'lagos-dusk', label: 'Warm Dusk Street', url: '/src/assets/images/cover_lagos_dusk_1798321171531.jpg' },
  { id: 'savanna-morning', label: 'Savanna Sunrise', url: '/src/assets/images/cover_savanna_morning_1798321171181.jpg' },
  { id: 'quiet-study', label: 'Sunlit Study', url: '/src/assets/images/cover_quiet_study_1798321172071.jpg' },
  { id: 'coastal-tide', label: 'Coastal Horizon', url: '/src/assets/images/cover_coastal_tide_1798321171558.jpg' },
];

export const AMBIENCE_LABELS: Record<AmbiencePreset, { label: string; description: string }> = {
  none: { label: 'None', description: 'Pure narration only' },
  'warm-library': { label: 'Warm Library', description: 'Soft airy room tone and gentle warmth' },
  'soft-rain': { label: 'Soft Rain', description: 'Calm distant rainfall for cozy listening' },
  'deep-focus': { label: 'Deep Focus', description: 'Ultra-subtle steady harmonic bed for study' },
  'dusk-breeze': { label: 'Evening Breeze', description: 'Gentle warm pad for storytelling' },
  'coastal-waves': { label: 'Coastal Tide', description: 'Slow rolling ocean swell for calm prose' },
  custom: { label: 'Custom Sound', description: 'Your uploaded background atmosphere track' },
};

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationHuman(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  if (safe < 60) return `${safe} sec`;
  const hrs = Math.floor(safe / 3600);
  const mins = Math.round((safe % 3600) / 60);
  if (hrs === 0) return `${mins} min`;
  return mins > 0 ? `${hrs} hr ${mins} min` : `${hrs} hr`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function pickCoverForCategory(category: string): string {
  const lower = (category || '').toLowerCase();
  if (/academic|study|science|business|textbook|engineering|law|essay|history/.test(lower)) {
    return COVER_PRESETS[2].url;
  }
  if (/coastal|calm|relax|health|poetry|memoir|biography/.test(lower)) {
    return COVER_PRESETS[3].url;
  }
  if (/nature|travel|classic|philosophy|africa|savanna/.test(lower)) {
    return COVER_PRESETS[1].url;
  }
  return COVER_PRESETS[0].url;
}
