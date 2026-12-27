import { auth } from './firebase';
import type {
  AdminSubscriptionsSnapshot,
  AudioMode,
  BillingConfigInfo,
  ChapterAlignmentData,
  CustomAmbienceItem,
  ExtractedDocumentResponse,
  PaymentTransactionItem,
  SubscriptionView,
  VoiceId,
  VoiceOption,
} from '../types/audiory';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function getBearerHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to perform this action.');
  }
  const token = await user.getIdToken();
  return { Authorization: `Bearer ${token}` };
}

export async function fetchHealth(): Promise<{
  ok: boolean;
  uptimeSec: number;
  ttsConfigured: boolean;
  ttsProvider: string;
  ttsModel: string;
  storageWritable: boolean;
  maxUploadMb: number;
}> {
  const res = await fetch('/api/health');
  if (!res.ok) throw new Error('Unable to reach server health check.');
  return res.json();
}

export async function fetchVoices(): Promise<{
  configured: boolean;
  model: string;
  voices: VoiceOption[];
}> {
  const res = await fetch('/api/tts/voices');
  if (!res.ok) throw new Error('Unable to load voices.');
  return res.json();
}

export async function uploadAndExtractDocument(
  file: File,
  onProgress?: (pct: number) => void,
  signal?: AbortSignal,
): Promise<ExtractedDocumentResponse> {
  const headers = await getBearerHeaders();

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/books/extract');
    xhr.setRequestHeader('Authorization', headers.Authorization);

    if (signal) {
      signal.addEventListener('abort', () => xhr.abort());
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(data as ExtractedDocumentResponse);
        } else {
          reject(new Error(data.error || 'Document extraction failed.'));
        }
      } catch {
        reject(new Error('Unexpected response while processing document.'));
      }
    };

    xhr.onerror = () => reject(new Error('Network error during document upload.'));
    xhr.onabort = () => reject(new Error('Upload cancelled.'));

    const formData = new FormData();
    formData.append('file', file);
    xhr.send(formData);
  });
}

export async function fetchVoicePreviewBlob(voice: VoiceId, mode: AudioMode): Promise<Blob> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/tts/preview', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ voice, mode }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Could not generate voice preview.');
  }
  return res.blob();
}

export async function planChapterChunks(text: string): Promise<{ chunkCount: number }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/tts/plan-chunks', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Unable to plan narration chunks.');
  }
  return res.json();
}

export async function synthesizeChapterAudio(params: {
  bookId: string;
  chapterId: string;
  text: string;
  voice: VoiceId;
  mode: AudioMode;
  category?: string;
}): Promise<{
  ok: boolean;
  chunksProcessed: number;
  totalChunksInChapter: number;
  wasTruncated: boolean;
  durationSec: number;
  sizeBytes: number;
  audioUrl: string;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/tts/synthesize-chapter', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data.error || 'Chapter narration generation failed.',
      res.status,
      data.code,
    );
  }
  return data;
}

export async function signChapterAudioUrl(bookId: string, chapterId: string): Promise<string> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/audio/sign-url', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ bookId, chapterId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Unable to access private audio stream.');
  }
  return data.url as string;
}

export async function deleteBookServerAudio(bookId: string): Promise<void> {
  const headers = await getBearerHeaders();
  await fetch(`/api/audio/${encodeURIComponent(bookId)}`, {
    method: 'DELETE',
    headers,
  }).catch(() => undefined);
}

export async function fetchServerStorageUsage(): Promise<number> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/storage/usage', { headers });
  if (!res.ok) return 0;
  const data = await res.json();
  return Number(data.bytes || 0);
}

export async function downloadFullAudiobook(
  bookId: string,
  bookTitle: string,
  chapterIds: string[],
): Promise<Blob> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/audio/download-full', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ bookId, bookTitle, chapterIds }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(
      data.error || 'Could not assemble complete audiobook download.',
      res.status,
      data.code,
    );
  }
  return res.blob();
}

export async function fetchAdminStorageSummary(): Promise<{
  totalBytes: number;
  fileCount: number;
  userCountWithAudio: number;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/admin/storage-summary', { headers });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Unable to read storage summary.');
  }
  return res.json();
}

export async function uploadCoverImage(file: File): Promise<{
  ok: boolean;
  coverId: string;
  coverUrl: string;
  sizeBytes: number;
}> {
  const headers = await getBearerHeaders();
  const formData = new FormData();
  formData.append('cover', file);
  const res = await fetch('/api/books/cover', {
    method: 'POST',
    headers,
    body: formData,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Could not upload cover image.');
  }
  return data;
}

export async function listCustomAmbienceSounds(): Promise<CustomAmbienceItem[]> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/audio/ambience', { headers });
  if (!res.ok) return [];
  const data = await res.json().catch(() => ({}));
  return Array.isArray(data.items) ? (data.items as CustomAmbienceItem[]) : [];
}

export async function uploadCustomAmbienceSound(
  file: File,
  label?: string,
): Promise<{ item: CustomAmbienceItem; url: string }> {
  const headers = await getBearerHeaders();
  const formData = new FormData();
  formData.append('sound', file);
  if (label && label.trim()) {
    formData.append('label', label.trim());
  }
  const res = await fetch('/api/audio/ambience', {
    method: 'POST',
    headers,
    body: formData,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Could not upload background atmosphere sound.');
  }
  return { item: data.item as CustomAmbienceItem, url: data.url as string };
}

export async function signCustomAmbienceUrl(ambienceId: string): Promise<string> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/audio/ambience/sign-url', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ambienceId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Unable to stream custom atmosphere sound.');
  }
  return data.url as string;
}

export async function deleteCustomAmbienceSound(ambienceId: string): Promise<void> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/audio/ambience/${encodeURIComponent(ambienceId)}`, {
    method: 'DELETE',
    headers,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Could not delete custom sound.');
  }
}

export async function fetchSubscriptionStatus(): Promise<{
  subscription: SubscriptionView;
  transactions: PaymentTransactionItem[];
  billingConfig: BillingConfigInfo;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/subscription/status', { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data.error || 'Unable to load subscription status.', res.status, data.code);
  }
  return data;
}

export async function requestBillingCheckout(): Promise<{
  ok?: boolean;
  checkoutUrl?: string;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/billing/checkout', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data.error || 'Live payment checkout is not yet configured.',
      res.status,
      data.code,
    );
  }
  return data;
}

export async function cancelActiveSubscription(): Promise<SubscriptionView> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/billing/cancel', {
    method: 'POST',
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data.error || 'Unable to cancel subscription.', res.status, data.code);
  }
  return data.subscription as SubscriptionView;
}

export async function fetchAdminSubscriptions(): Promise<AdminSubscriptionsSnapshot> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/admin/subscriptions', { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data.error || 'Unable to load subscription overview.', res.status, data.code);
  }
  return data as AdminSubscriptionsSnapshot;
}

export async function fetchChapterAlignment(
  bookId: string,
  chapterId: string,
): Promise<ChapterAlignmentData> {
  const headers = await getBearerHeaders();
  const res = await fetch(
    `/api/audio/alignment/${encodeURIComponent(bookId)}/${encodeURIComponent(chapterId)}`,
    { headers },
  );
  if (!res.ok) {
    return { available: false };
  }
  const data = await res.json().catch(() => ({ available: false }));
  return data as ChapterAlignmentData;
}

export async function signOriginalDocumentUrl(
  fileId: string,
  ext: string,
  filename?: string,
): Promise<string> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/books/original/sign-url', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileId, ext, filename }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data.error || 'Unable to access the preserved original document.',
      res.status,
      data.code,
    );
  }
  return data.url as string;
}

export async function deleteOriginalDocumentFile(
  fileId: string,
  ext: string,
): Promise<void> {
  const headers = await getBearerHeaders();
  await fetch(
    `/api/books/original/${encodeURIComponent(fileId)}?ext=${encodeURIComponent(ext)}`,
    {
      method: 'DELETE',
      headers,
    },
  ).catch(() => undefined);
}

export async function uploadCommunityMedia(file: File): Promise<{
  ok: boolean;
  mediaId: string;
  url: string;
  sizeBytes: number;
}> {
  const headers = await getBearerHeaders();
  const formData = new FormData();
  formData.append('image', file);
  const res = await fetch('/api/community/media', {
    method: 'POST',
    headers,
    body: formData,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data.error || 'Could not upload image.', res.status, data.code);
  }
  return data;
}

export async function explainPassageWithAi(params: {
  passage: string;
  bookTitle?: string;
  bookAuthor?: string;
  chapterTitle?: string;
  mode?: 'explain' | 'simplify' | 'context' | 'themes';
}): Promise<string> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/ai/explain-passage', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data.error || 'Unable to generate explanation right now.',
      res.status,
      data.code,
    );
  }
  return String(data.explanation || '');
}

export async function assessProposedFeatureLegal(params: {
  proposal: string;
  jurisdiction: 'NG' | 'GB' | 'US' | 'EU' | 'GH' | 'ZA' | 'GLOBAL';
}) {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/admin/legal/assess-change', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data.error || 'Unable to run legal risk assessment right now.',
      res.status,
      data.code,
    );
  }
  return data.assessment;
}

