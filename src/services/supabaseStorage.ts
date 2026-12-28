import { normalizeSupabaseError, requireSupabaseClient } from './supabase';

export type StorageBucketId =
  | 'private-books'
  | 'private-audiobooks'
  | 'private-attachments'
  | 'public-avatars'
  | 'public-community-media';

const PRIVATE_BUCKETS = new Set<StorageBucketId>([
  'private-books',
  'private-audiobooks',
  'private-attachments',
]);

const BUCKET_MAX_BYTES: Record<StorageBucketId, number> = {
  'private-books': 25 * 1024 * 1024,
  'private-audiobooks': 100 * 1024 * 1024,
  'private-attachments': 15 * 1024 * 1024,
  'public-avatars': 5 * 1024 * 1024,
  'public-community-media': 5 * 1024 * 1024,
};

function sanitizePathSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.{2,}/g, '_').slice(0, 140);
}

/** Builds a strictly owner-scoped object path: `<userId>/<filename>`. */
export function buildUserStoragePath(userId: string, filename: string): string {
  const cleanUid = sanitizePathSegment(userId);
  const cleanName = sanitizePathSegment(filename);
  if (!cleanUid || !cleanName) {
    throw new Error('Invalid storage path.');
  }
  return `${cleanUid}/${cleanName}`;
}

export async function uploadToSupabaseBucket(params: {
  bucket: StorageBucketId;
  userId: string;
  filename: string;
  file: Blob | File | ArrayBuffer;
  contentType: string;
  upsert?: boolean;
}): Promise<{ path: string; publicUrl?: string }> {
  const supabase = requireSupabaseClient();
  const maxBytes = BUCKET_MAX_BYTES[params.bucket];
  const size =
    params.file instanceof ArrayBuffer ? params.file.byteLength : params.file.size;
  if (size > maxBytes) {
    throw new Error(`File exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit for this upload.`);
  }

  const objectPath = buildUserStoragePath(params.userId, params.filename);
  const { error } = await supabase.storage.from(params.bucket).upload(objectPath, params.file, {
    contentType: params.contentType,
    upsert: Boolean(params.upsert),
  });

  if (error) {
    throw new Error(normalizeSupabaseError(error, 'File upload failed. Please try again.'));
  }

  if (PRIVATE_BUCKETS.has(params.bucket)) {
    return { path: objectPath };
  }

  const { data } = supabase.storage.from(params.bucket).getPublicUrl(objectPath);
  return { path: objectPath, publicUrl: data.publicUrl };
}

export async function getPrivateSignedUrl(
  bucket: StorageBucketId,
  objectPath: string,
  expiresInSeconds = 3600,
): Promise<string> {
  if (!PRIVATE_BUCKETS.has(bucket)) {
    throw new Error('Use getPublicAssetUrl for public buckets.');
  }
  const supabase = requireSupabaseClient();
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(objectPath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new Error(normalizeSupabaseError(error, 'Could not generate a secure file link.'));
  }
  return data.signedUrl;
}

export function getPublicAssetUrl(bucket: StorageBucketId, objectPath: string): string {
  if (PRIVATE_BUCKETS.has(bucket)) {
    throw new Error('Private bucket files require a signed URL.');
  }
  const supabase = requireSupabaseClient();
  return supabase.storage.from(bucket).getPublicUrl(objectPath).data.publicUrl;
}

export async function deleteFromSupabaseBucket(
  bucket: StorageBucketId,
  objectPath: string,
): Promise<void> {
  const supabase = requireSupabaseClient();
  const { error } = await supabase.storage.from(bucket).remove([objectPath]);
  if (error) {
    throw new Error(normalizeSupabaseError(error, 'Could not delete the stored file.'));
  }
}
