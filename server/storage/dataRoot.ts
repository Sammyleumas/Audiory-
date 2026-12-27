import path from 'path';

/**
 * Resolves the writable root directory for server-managed files.
 * - Uses AUDIORY_DATA_DIR when explicitly configured.
 * - On Vercel serverless (read-only project root), falls back to /tmp/audiory-data (ephemeral).
 * - Everywhere else (local dev, AI Studio, Cloud Run, Docker), uses ./data.
 */
export function getDataRoot(): string {
  const customDir = process.env.AUDIORY_DATA_DIR?.trim();
  if (customDir) {
    return path.resolve(customDir);
  }
  if (process.env.VERCEL === '1') {
    return path.resolve('/tmp', 'audiory-data');
  }
  return path.resolve(process.cwd(), 'data');
}

export function isEphemeralRuntime(): boolean {
  return process.env.VERCEL === '1' && !process.env.AUDIORY_DATA_DIR?.trim();
}
