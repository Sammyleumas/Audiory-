import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

if (getApps().length === 0) {
  initializeApp({ projectId: firebaseConfig.projectId });
}

const adminAuth = getAuth();

// In-memory signing secret fallback so signed audio URLs work seamlessly without leaking static keys
const AUDIO_SIGNING_SECRET =
  process.env.AUDIO_SIGNING_SECRET && process.env.AUDIO_SIGNING_SECRET.length >= 16
    ? process.env.AUDIO_SIGNING_SECRET
    : crypto.randomBytes(32).toString('hex');

export interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

export interface AuthedRequest extends Request {
  user?: AuthenticatedUser;
}

export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
    return;
  }

  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Missing authentication token.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    req.user = {
      uid: decoded.uid,
      email: decoded.email || '',
      emailVerified: Boolean(decoded.email_verified),
    };
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
}

export function isValidResourceId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

export function signAudioToken(uid: string, bookId: string, chapterId: string, ttlSeconds = 3600): {
  expires: number;
  sig: string;
} {
  const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${uid}:${bookId}:${chapterId}:${expires}`;
  const sig = crypto.createHmac('sha256', AUDIO_SIGNING_SECRET).update(payload).digest('hex');
  return { expires, sig };
}

export function verifyAudioToken(
  uid: string,
  bookId: string,
  chapterId: string,
  expiresRaw: string,
  sigRaw: string,
): boolean {
  const expires = Number(expiresRaw);
  if (!Number.isFinite(expires) || expires < Math.floor(Date.now() / 1000)) {
    return false;
  }
  if (!sigRaw || !/^[a-f0-9]{64}$/.test(sigRaw)) {
    return false;
  }
  const payload = `${uid}:${bookId}:${chapterId}:${expires}`;
  const expected = crypto.createHmac('sha256', AUDIO_SIGNING_SECRET).update(payload).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(sigRaw, 'hex'), Buffer.from(expected, 'hex'));
  } catch {
    return false;
  }
}
