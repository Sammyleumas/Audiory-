import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { z } from 'zod';
import {
  requireAuth,
  isValidResourceId,
  signAudioToken,
  verifyAudioToken,
  type AuthedRequest,
} from './auth.ts';
import { extractDocument, type SupportedFormat } from './extract/documentExtractor.ts';
import { identifyBookMetadata } from './extract/metadataAi.ts';
import { chunkTextForNarration } from './tts/chunker.ts';
import { concatWavBuffers, concatWavBuffersWithOffsets } from './tts/wavUtils.ts';
import { defaultVoiceProvider, type VoiceId } from './tts/provider.ts';
import {
  saveChapterAudio,
  getChapterAudioFilePath,
  deleteBookAudio,
  getUserStorageBytes,
  getAdminStorageSummary,
  saveCoverImage,
  getCoverImageFilePath,
  saveAmbienceSound,
  listUserAmbienceSounds,
  getAmbienceSoundFile,
  deleteAmbienceSound,
  saveChapterAlignment,
  getChapterAlignment,
  saveOriginalDocument,
  getOriginalDocumentFilePath,
  deleteOriginalDocument,
  saveCommunityMedia,
  getCommunityMediaFilePath,
} from './storage/audioStore.ts';
import { getDataRoot, isEphemeralRuntime } from './storage/dataRoot.ts';
import { ai, isGeminiConfigured } from './gemini.ts';
import {
  applyVerifiedWebhookEvent,
  getAdminSubscriptionsSnapshot,
  getOrInitSubscription,
  listUserTransactions,
  markCancelAtPeriodEnd,
} from './billing/billingStore.ts';
import {
  getBillingConfigStatus,
  parseVerifiedWebhookPayload,
  verifyWebhookSignature,
} from './billing/provider.ts';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Mount payment provider webhook BEFORE express.json so signature verification reads the exact raw payload
app.post(
  '/api/billing/webhook',
  express.raw({ type: 'application/json', limit: '1mb' }),
  async (req, res) => {
    const config = getBillingConfigStatus();
    if (!config.webhookConfigured || config.provider === 'none') {
      res.status(503).json({ error: 'Billing webhook is not configured on this server.' });
      return;
    }

    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('', 'utf8');
    const verification = verifyWebhookSignature(rawBody, req.headers);
    if (!verification.valid) {
      res.status(401).json({ error: verification.reason || 'Invalid webhook signature.' });
      return;
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawBody.toString('utf8'));
    } catch {
      res.status(400).json({ error: 'Invalid JSON webhook payload.' });
      return;
    }

    const normalized = parseVerifiedWebhookPayload(verification.provider, parsedJson);
    if (!normalized) {
      res.status(400).json({ error: 'Unrecognized webhook payload shape.' });
      return;
    }

    const result = await applyVerifiedWebhookEvent(normalized);
    res.json({ ok: true, duplicate: result.duplicate, outcome: result.outcome });
  },
);

app.use(express.json({ limit: '4mb' }));

// Entitlement guard enforcing exact server-side 7-day trial or active subscription
async function requireActiveAccess(
  req: AuthedRequest,
  res: express.Response,
  next: express.NextFunction,
): Promise<void> {
  const user = req.user;
  if (!user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  try {
    const sub = await getOrInitSubscription(user.uid, user.email);
    if (!sub.hasAccess) {
      res.status(402).json({
        error:
          sub.status === 'trial_expired'
            ? 'Your 7-day free trial has ended. Activate a subscription to continue creating or downloading audiobooks.'
            : 'An active subscription is required to continue using this feature.',
        code: 'SUBSCRIPTION_REQUIRED',
        status: sub.status,
      });
      return;
    }
    next();
  } catch {
    res.status(500).json({ error: 'Unable to verify subscription status right now.' });
  }
}

// Security headers (iframe-friendly, no X-Frame-Options)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
});

function detectFormat(filename: string): SupportedFormat | null {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.pdf') return 'pdf';
  if (ext === '.docx') return 'docx';
  if (ext === '.epub') return 'epub';
  if (ext === '.txt') return 'txt';
  return null;
}

function mapGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(raw)) {
    return {
      status: 502,
      message: 'Speech service access failed. Please verify the Gemini API key in Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(raw)) {
    return {
      status: 429,
      message: 'Voice generation quota reached right now. Please wait a moment and retry.',
    };
  }
  return {
    status: 502,
    message: raw.length > 220 ? raw.slice(0, 220) : raw || 'Audio generation failed. Please try again.',
  };
}

// Health check (real non-sensitive service probes)
app.get('/api/health', (_req, res) => {
  const audioRoot = path.resolve(getDataRoot(), 'audio');
  let storageWritable = false;
  try {
    fs.mkdirSync(audioRoot, { recursive: true });
    fs.accessSync(audioRoot, fs.constants.W_OK);
    storageWritable = true;
  } catch {
    storageWritable = false;
  }
  res.json({
    ok: true,
    uptimeSec: Math.round(process.uptime()),
    ttsConfigured: defaultVoiceProvider.isConfigured(),
    ttsProvider: defaultVoiceProvider.id,
    ttsModel: defaultVoiceProvider.model,
    storageWritable,
    runtime: process.env.VERCEL === '1' ? 'vercel-serverless' : 'node',
    persistentStorage: !isEphemeralRuntime(),
    maxUploadMb: Math.round(MAX_UPLOAD_BYTES / (1024 * 1024)),
  });
});

// List available real TTS voices
app.get('/api/tts/voices', (_req, res) => {
  res.json({
    provider: defaultVoiceProvider.id,
    model: defaultVoiceProvider.model,
    configured: defaultVoiceProvider.isConfigured(),
    voices: defaultVoiceProvider.listVoices(),
  });
});

// Extract uploaded PDF / DOCX / EPUB / TXT and identify metadata
app.post(
  '/api/books/extract',
  requireAuth,
  (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({
            error: `File exceeds the maximum allowed size of ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB.`,
          });
          return;
        }
        res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed.' });
        return;
      }
      next();
    });
  },
  async (req: AuthedRequest, res) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Please select a PDF, DOCX, EPUB, or TXT file to upload.' });
        return;
      }

      const format = detectFormat(file.originalname);
      if (!format) {
        res.status(400).json({
          error: 'Unsupported file format. Please upload a PDF, DOCX, EPUB, or TXT document.',
        });
        return;
      }

      const uid = req.user!.uid;
      const extraction = await extractDocument(file.buffer, file.originalname, format);

      // Preserve the original uploaded file privately under the owner's namespace
      const originalFileId = `doc_${crypto.randomBytes(8).toString('hex')}`;
      await saveOriginalDocument(uid, originalFileId, format, file.buffer).catch(() => undefined);

      // Save EPUB embedded cover image if present
      let embeddedCoverUrl = '';
      if (extraction.embeddedCover) {
        try {
          const coverId = `cov_${crypto.randomBytes(8).toString('hex')}`;
          await saveCoverImage(uid, coverId, extraction.embeddedCover.ext, extraction.embeddedCover.buffer);
          const { expires, sig } = signAudioToken(uid, 'cover', coverId, 365 * 24 * 3600);
          embeddedCoverUrl = `/api/covers/${encodeURIComponent(coverId)}?uid=${encodeURIComponent(uid)}&ext=${extraction.embeddedCover.ext}&expires=${expires}&sig=${sig}`;
        } catch {
          embeddedCoverUrl = '';
        }
      }

      if (extraction.isScannedLikely) {
        res.json({
          ok: true,
          fileType: format,
          originalFilename: file.originalname,
          fileSizeBytes: file.size,
          originalFileId,
          originalFileExt: format,
          embeddedCoverUrl,
          title: extraction.rawTitle,
          author: extraction.rawAuthor,
          category: 'General',
          description: extraction.rawDescription,
          suggestedAmbience: 'warm-library',
          chapters: [],
          hasChapters: false,
          totalWordCount: 0,
          totalPages: extraction.totalPages,
          estimatedDurationSec: 0,
          isScannedLikely: true,
          warning: extraction.warning,
        });
        return;
      }

      if (extraction.totalWordCount === 0) {
        res.status(422).json({
          error: 'No readable text could be extracted from this file. Please try another document.',
        });
        return;
      }

      const identified = await identifyBookMetadata({
        rawTitle: extraction.rawTitle,
        rawAuthor: extraction.rawAuthor,
        rawDescription: extraction.rawDescription,
        excerpt: extraction.fullText,
      });

      res.json({
        ok: true,
        fileType: format,
        originalFilename: file.originalname,
        fileSizeBytes: file.size,
        originalFileId,
        originalFileExt: format,
        embeddedCoverUrl,
        title: identified.title,
        author: identified.author,
        category: identified.category,
        description: identified.description,
        suggestedAmbience: identified.suggestedAmbience,
        chapters: extraction.chapters,
        hasChapters: extraction.hasChapters,
        totalWordCount: extraction.totalWordCount,
        totalPages: extraction.totalPages,
        estimatedDurationSec: extraction.estimatedDurationSec,
        isScannedLikely: false,
        warning: extraction.warning,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Document processing failed.';
      res.status(500).json({ error: msg });
    }
  },
);

const previewSchema = z.object({
  voice: z.enum(['Kore', 'Charon', 'Fenrir', 'Puck', 'Zephyr']),
  mode: z.enum(['natural', 'immersive']).optional().default('natural'),
});

// Synthesize a short real preview clip for a selected voice
app.post('/api/tts/preview', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = previewSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid voice preview request.' });
    return;
  }

  const voiceOpt = defaultVoiceProvider.listVoices().find((v) => v.id === parsed.data.voice);
  if (!voiceOpt) {
    res.status(404).json({ error: 'Selected voice is not available.' });
    return;
  }

  try {
    const wav = await defaultVoiceProvider.synthesizeChunk({
      text: voiceOpt.previewLine,
      voice: parsed.data.voice as VoiceId,
      mode: parsed.data.mode,
    });
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(wav);
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// Utility to plan chunks for a chapter before generating (so UI tracks REAL chunk counts)
const planSchema = z.object({
  text: z.string().min(1).max(180000),
});

app.post('/api/tts/plan-chunks', requireAuth, (req, res) => {
  const parsed = planSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid text payload.' });
    return;
  }
  const chunks = chunkTextForNarration(parsed.data.text, 900);
  res.json({
    chunkCount: chunks.length,
    chunks,
  });
});

// Synthesize a full chapter via chunked sequential Gemini TTS with retries & real WAV assembly
const synthesizeChapterSchema = z.object({
  bookId: z.string().min(1).max(128),
  chapterId: z.string().min(1).max(128),
  text: z.string().min(1).max(180000),
  voice: z.enum(['Kore', 'Charon', 'Fenrir', 'Puck', 'Zephyr']),
  mode: z.enum(['natural', 'immersive']),
  category: z.string().max(60).optional(),
  maxChunks: z.number().int().min(1).max(40).optional(),
});

async function synthesizeWithRetry(
  text: string,
  voice: VoiceId,
  mode: 'natural' | 'immersive',
  category?: string,
  attempts = 2,
): Promise<Buffer> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await defaultVoiceProvider.synthesizeChunk({ text, voice, mode, category });
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(msg)) {
        throw err;
      }
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 800 * (i + 1)));
      }
    }
  }
  throw lastError;
}

app.post('/api/tts/synthesize-chapter', requireAuth, requireActiveAccess, async (req: AuthedRequest, res) => {
  const uid = req.user!.uid;
  const parsed = synthesizeChapterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid synthesis request parameters.' });
    return;
  }

  const { bookId, chapterId, text, voice, mode, category } = parsed.data;
  if (!isValidResourceId(bookId) || !isValidResourceId(chapterId)) {
    res.status(400).json({ error: 'Invalid book or chapter identifier.' });
    return;
  }

  if (!isGeminiConfigured()) {
    res.status(503).json({
      error: 'Speech synthesis is not configured. Please check GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  const chunks = chunkTextForNarration(text, 900);
  if (chunks.length === 0) {
    res.status(400).json({ error: 'This chapter has no readable text to narrate.' });
    return;
  }

  const targetChunks = parsed.data.maxChunks ? chunks.slice(0, parsed.data.maxChunks) : chunks;
  // Cap single-call chapters at 20 chunks (~18,000 chars ~20 min audio) for reliable latency
  const boundedChunks = targetChunks.slice(0, 20);
  const wasTruncated = chunks.length > boundedChunks.length;

  try {
    const wavParts: Buffer[] = [];
    for (const chunk of boundedChunks) {
      const wav = await synthesizeWithRetry(chunk, voice, mode, category, 2);
      wavParts.push(wav);
    }

    const { wav: assembledWav, durationSec, offsets } = concatWavBuffersWithOffsets(wavParts, 280);
    const { sizeBytes } = await saveChapterAudio(uid, bookId, chapterId, assembledWav);

    // Save real PCM-measured segment-level alignment data for synchronized Read & Listen
    await saveChapterAlignment(uid, bookId, chapterId, {
      version: 1,
      granularity: 'segment',
      durationSec,
      generatedAtMs: Date.now(),
      segments: offsets.map((off, idx) => ({
        index: idx,
        startSec: off.startSec,
        endSec: off.endSec,
        text: boundedChunks[idx] || '',
      })),
    }).catch(() => undefined);

    const { expires, sig } = signAudioToken(uid, bookId, chapterId, 3600);
    const signedUrl = `/api/audio/${encodeURIComponent(bookId)}/${encodeURIComponent(chapterId)}?uid=${encodeURIComponent(uid)}&expires=${expires}&sig=${sig}`;

    res.json({
      ok: true,
      bookId,
      chapterId,
      chunksProcessed: boundedChunks.length,
      totalChunksInChapter: chunks.length,
      wasTruncated,
      durationSec,
      sizeBytes,
      hasAlignment: true,
      audioUrl: signedUrl,
    });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// Issue a short-lived signed URL for private chapter audio playback/download
const signUrlSchema = z.object({
  bookId: z.string().min(1).max(128),
  chapterId: z.string().min(1).max(128),
});

app.post('/api/audio/sign-url', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.uid;
  const parsed = signUrlSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid audio URL request.' });
    return;
  }
  const { bookId, chapterId } = parsed.data;
  if (!isValidResourceId(bookId) || !isValidResourceId(chapterId)) {
    res.status(400).json({ error: 'Invalid resource identifier.' });
    return;
  }

  const filePath = getChapterAudioFilePath(uid, bookId, chapterId);
  if (!filePath) {
    res.status(404).json({ error: 'Audio file not found on server. Please regenerate this chapter.' });
    return;
  }

  const { expires, sig } = signAudioToken(uid, bookId, chapterId, 3600);
  const url = `/api/audio/${encodeURIComponent(bookId)}/${encodeURIComponent(chapterId)}?uid=${encodeURIComponent(uid)}&expires=${expires}&sig=${sig}`;
  res.json({ url, expires });
});

// Stream private owner-verified WAV with HTTP Range support (for seamless seeking)
app.get('/api/audio/:bookId/:chapterId', (req, res) => {
  const { bookId, chapterId } = req.params;
  const uid = typeof req.query.uid === 'string' ? req.query.uid : '';
  const expires = typeof req.query.expires === 'string' ? req.query.expires : '';
  const sig = typeof req.query.sig === 'string' ? req.query.sig : '';
  const download = req.query.download === '1';

  if (!isValidResourceId(uid) || !isValidResourceId(bookId) || !isValidResourceId(chapterId)) {
    res.status(400).json({ error: 'Invalid audio identifier.' });
    return;
  }

  if (!verifyAudioToken(uid, bookId, chapterId, expires, sig)) {
    res.status(403).json({ error: 'Audio link expired or unauthorized.' });
    return;
  }

  const filePath = getChapterAudioFilePath(uid, bookId, chapterId);
  if (!filePath) {
    res.status(404).json({ error: 'Audio file not found.' });
    return;
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  res.setHeader('Content-Type', 'audio/wav');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, max-age=1800');
  if (download) {
    res.setHeader('Content-Disposition', `attachment; filename="audiory-${chapterId}.wav"`);
  }

  const range = req.headers.range;
  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    if (Number.isNaN(start) || start >= fileSize || end >= fileSize || start > end) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
    res.setHeader('Content-Length', String(end - start + 1));
    fs.createReadStream(filePath, { start, end }).pipe(res);
  } else {
    res.setHeader('Content-Length', String(fileSize));
    fs.createReadStream(filePath).pipe(res);
  }
});

// Delete owner's stored audio when removing a book
app.delete('/api/audio/:bookId', requireAuth, async (req: AuthedRequest, res) => {
  const uid = req.user!.uid;
  const { bookId } = req.params;
  if (!isValidResourceId(bookId)) {
    res.status(400).json({ error: 'Invalid book identifier.' });
    return;
  }
  await deleteBookAudio(uid, bookId);
  res.json({ ok: true });
});

// Get owner's server audio storage usage
app.get('/api/storage/usage', requireAuth, async (req: AuthedRequest, res) => {
  const uid = req.user!.uid;
  const bytes = await getUserStorageBytes(uid);
  res.json({ bytes });
});

// Merge and download full audiobook WAV across ready chapters
const downloadFullSchema = z.object({
  bookId: z.string().min(1).max(128),
  bookTitle: z.string().min(1).max(200),
  chapterIds: z.array(z.string().min(1).max(128)).min(1).max(100),
});

app.post('/api/audio/download-full', requireAuth, requireActiveAccess, (req: AuthedRequest, res) => {
  const uid = req.user!.uid;
  const parsed = downloadFullSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid full audiobook download request.' });
    return;
  }

  const { bookId, bookTitle, chapterIds } = parsed.data;
  if (!isValidResourceId(bookId) || chapterIds.some((id) => !isValidResourceId(id))) {
    res.status(400).json({ error: 'Invalid book or chapter identifier.' });
    return;
  }

  const wavBuffers: Buffer[] = [];
  for (const chId of chapterIds) {
    const filePath = getChapterAudioFilePath(uid, bookId, chId);
    if (filePath && fs.existsSync(filePath)) {
      wavBuffers.push(fs.readFileSync(filePath));
    }
  }

  if (wavBuffers.length === 0) {
    res.status(404).json({ error: 'No generated chapter audio files were found for this book.' });
    return;
  }

  const { wav } = concatWavBuffers(wavBuffers, 450);
  const safeFilename = bookTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'audiory-book';

  res.setHeader('Content-Type', 'audio/wav');
  res.setHeader('Content-Length', String(wav.length));
  res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}.wav"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(wav);
});

// Admin-only server audio storage summary
const ADMIN_EMAIL = 'samuel.abiodun@chrischarisconcept.org';

app.get('/api/admin/storage-summary', requireAuth, async (req: AuthedRequest, res) => {
  if (!req.user?.emailVerified || req.user.email !== ADMIN_EMAIL) {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  const summary = await getAdminStorageSummary();
  res.json(summary);
});

// ---------- Server-Side 7-Day Free Trial & Subscription Endpoints ----------
app.get('/api/subscription/status', requireAuth, async (req: AuthedRequest, res) => {
  const user = req.user!;
  const subscription = await getOrInitSubscription(user.uid, user.email);
  const transactions = await listUserTransactions(user.uid);
  const billingConfig = getBillingConfigStatus();
  res.json({
    subscription,
    transactions,
    billingConfig,
  });
});

app.post('/api/subscription/start-trial', requireAuth, async (req: AuthedRequest, res) => {
  const user = req.user!;
  // Idempotent: never resets an already-started or consumed trial
  const subscription = await getOrInitSubscription(user.uid, user.email);
  res.json({
    ok: true,
    subscription,
    trialAlreadyActiveOrConsumed: true,
  });
});

app.post('/api/billing/checkout', requireAuth, async (_req: AuthedRequest, res) => {
  const billingConfig = getBillingConfigStatus();
  if (!billingConfig.checkoutAvailable) {
    res.status(501).json({
      error: billingConfig.message,
      code: 'BILLING_NOT_CONFIGURED',
      billingConfig,
    });
    return;
  }
  // Real provider session creation runs once credentials & verified plan codes are supplied
  res.status(501).json({
    error: `Server-side checkout adapter for "${billingConfig.provider}" requires plan codes and callback URLs to be finalized before live charges are enabled.`,
    code: 'PLAN_CONFIG_REQUIRED',
    billingConfig,
  });
});

app.post('/api/billing/cancel', requireAuth, async (req: AuthedRequest, res) => {
  const user = req.user!;
  const updated = await markCancelAtPeriodEnd(user.uid);
  if (!updated) {
    res.status(404).json({ error: 'No subscription record found for this account.' });
    return;
  }
  res.json({ ok: true, subscription: updated });
});

app.get('/api/admin/subscriptions', requireAuth, async (req: AuthedRequest, res) => {
  if (!req.user?.emailVerified || req.user.email !== ADMIN_EMAIL) {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  const snapshot = await getAdminSubscriptionsSnapshot();
  const billingConfig = getBillingConfigStatus();
  res.json({ ...snapshot, billingConfig });
});

// ---------- Custom Book Cover Image Upload & Signed Serving ----------
const MAX_COVER_BYTES = 5 * 1024 * 1024; // 5 MB
const coverUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_COVER_BYTES, files: 1 },
});

function detectImageType(buf: Buffer): { ext: 'png' | 'jpg' | 'webp'; mime: string } | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

app.post(
  '/api/books/cover',
  requireAuth,
  (req, res, next) => {
    coverUpload.single('cover')(req, res, (err) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({ error: 'Cover image exceeds the 5 MB limit.' });
          return;
        }
        res.status(400).json({ error: err instanceof Error ? err.message : 'Cover upload failed.' });
        return;
      }
      next();
    });
  },
  async (req: AuthedRequest, res) => {
    try {
      const uid = req.user!.uid;
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Please select a PNG, JPEG, or WebP cover image.' });
        return;
      }
      const imgType = detectImageType(file.buffer);
      if (!imgType) {
        res.status(400).json({ error: 'Unsupported or corrupted image file. Please upload a PNG, JPEG, or WebP.' });
        return;
      }

      const coverId = `cov_${crypto.randomBytes(8).toString('hex')}`;
      const { sizeBytes } = await saveCoverImage(uid, coverId, imgType.ext, file.buffer);
      const { expires, sig } = signAudioToken(uid, 'cover', coverId, 365 * 24 * 3600);
      const coverUrl = `/api/covers/${encodeURIComponent(coverId)}?uid=${encodeURIComponent(uid)}&ext=${imgType.ext}&expires=${expires}&sig=${sig}`;

      res.json({ ok: true, coverId, coverUrl, sizeBytes });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save cover image.' });
    }
  },
);

app.get('/api/covers/:coverId', (req, res) => {
  const { coverId } = req.params;
  const uid = typeof req.query.uid === 'string' ? req.query.uid : '';
  const ext = typeof req.query.ext === 'string' ? req.query.ext : '';
  const expires = typeof req.query.expires === 'string' ? req.query.expires : '';
  const sig = typeof req.query.sig === 'string' ? req.query.sig : '';

  if (!isValidResourceId(uid) || !isValidResourceId(coverId) || !['png', 'jpg', 'webp'].includes(ext)) {
    res.status(400).json({ error: 'Invalid cover image request.' });
    return;
  }
  if (!verifyAudioToken(uid, 'cover', coverId, expires, sig)) {
    res.status(403).json({ error: 'Cover image link unauthorized or expired.' });
    return;
  }
  const filePath = getCoverImageFilePath(uid, coverId, ext);
  if (!filePath) {
    res.status(404).json({ error: 'Cover image not found.' });
    return;
  }

  const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
  res.setHeader('Content-Type', mime);
  res.setHeader('Cache-Control', 'private, max-age=86400');
  fs.createReadStream(filePath).pipe(res);
});

// ---------- Custom Immersive Background Atmosphere Audio ----------
const MAX_AMBIENCE_BYTES = 15 * 1024 * 1024; // 15 MB
const ambienceUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AMBIENCE_BYTES, files: 1 },
});

function detectAmbienceAudioType(
  filename: string,
  buf: Buffer,
): { ext: 'mp3' | 'wav' | 'ogg' | 'm4a'; mime: string } | null {
  const extRaw = path.extname(filename).toLowerCase();
  if (buf.length < 12) return null;

  if (extRaw === '.wav' && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE') {
    return { ext: 'wav', mime: 'audio/wav' };
  }
  if (
    extRaw === '.mp3' &&
    (buf.toString('ascii', 0, 3) === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0))
  ) {
    return { ext: 'mp3', mime: 'audio/mpeg' };
  }
  if (extRaw === '.ogg' && buf.toString('ascii', 0, 4) === 'OggS') {
    return { ext: 'ogg', mime: 'audio/ogg' };
  }
  if (extRaw === '.m4a' && buf.toString('ascii', 4, 8) === 'ftyp') {
    return { ext: 'm4a', mime: 'audio/mp4' };
  }
  return null;
}

app.get('/api/audio/ambience', requireAuth, async (req: AuthedRequest, res) => {
  const uid = req.user!.uid;
  const items = await listUserAmbienceSounds(uid);
  res.json({ items });
});

app.post(
  '/api/audio/ambience',
  requireAuth,
  (req, res, next) => {
    ambienceUpload.single('sound')(req, res, (err) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({ error: 'Atmosphere audio exceeds the 15 MB limit.' });
          return;
        }
        res.status(400).json({ error: err instanceof Error ? err.message : 'Sound upload failed.' });
        return;
      }
      next();
    });
  },
  async (req: AuthedRequest, res) => {
    try {
      const uid = req.user!.uid;
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Please select an MP3, WAV, M4A, or OGG sound file.' });
        return;
      }
      const audioType = detectAmbienceAudioType(file.originalname, file.buffer);
      if (!audioType) {
        res.status(400).json({
          error: 'Unsupported or invalid audio file. Please upload a valid MP3, WAV, M4A, or OGG file.',
        });
        return;
      }

      const rawLabel =
        typeof req.body?.label === 'string' && req.body.label.trim()
          ? req.body.label.trim()
          : path.basename(file.originalname, path.extname(file.originalname)).replace(/[_-]+/g, ' ');
      const cleanName = rawLabel.slice(0, 120) || 'Custom Atmosphere';

      const ambienceId = `amb_${crypto.randomBytes(8).toString('hex')}`;
      const meta = await saveAmbienceSound(
        uid,
        {
          id: ambienceId,
          name: cleanName,
          ext: audioType.ext,
          mimeType: audioType.mime,
          sizeBytes: file.size,
          createdAtMs: Date.now(),
        },
        file.buffer,
      );

      const { expires, sig } = signAudioToken(uid, 'ambience', ambienceId, 3600);
      const url = `/api/audio/ambience/${encodeURIComponent(ambienceId)}?uid=${encodeURIComponent(uid)}&expires=${expires}&sig=${sig}`;

      res.json({ ok: true, item: meta, url });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Could not save custom sound.' });
    }
  },
);

const signAmbienceSchema = z.object({
  ambienceId: z.string().min(1).max(128),
});

app.post('/api/audio/ambience/sign-url', requireAuth, async (req: AuthedRequest, res) => {
  const uid = req.user!.uid;
  const parsed = signAmbienceSchema.safeParse(req.body);
  if (!parsed.success || !isValidResourceId(parsed.data.ambienceId)) {
    res.status(400).json({ error: 'Invalid ambience identifier.' });
    return;
  }
  const found = await getAmbienceSoundFile(uid, parsed.data.ambienceId);
  if (!found) {
    res.status(404).json({ error: 'Custom atmosphere sound not found.' });
    return;
  }
  const { expires, sig } = signAudioToken(uid, 'ambience', parsed.data.ambienceId, 3600);
  const url = `/api/audio/ambience/${encodeURIComponent(parsed.data.ambienceId)}?uid=${encodeURIComponent(uid)}&expires=${expires}&sig=${sig}`;
  res.json({ url, expires, name: found.meta.name });
});

app.get('/api/audio/ambience/:ambienceId', async (req, res) => {
  const { ambienceId } = req.params;
  const uid = typeof req.query.uid === 'string' ? req.query.uid : '';
  const expires = typeof req.query.expires === 'string' ? req.query.expires : '';
  const sig = typeof req.query.sig === 'string' ? req.query.sig : '';

  if (!isValidResourceId(uid) || !isValidResourceId(ambienceId)) {
    res.status(400).json({ error: 'Invalid ambience request.' });
    return;
  }
  if (!verifyAudioToken(uid, 'ambience', ambienceId, expires, sig)) {
    res.status(403).json({ error: 'Atmosphere link expired or unauthorized.' });
    return;
  }
  const found = await getAmbienceSoundFile(uid, ambienceId);
  if (!found) {
    res.status(404).json({ error: 'Atmosphere file not found.' });
    return;
  }

  const stat = fs.statSync(found.filePath);
  const fileSize = stat.size;
  res.setHeader('Content-Type', found.meta.mimeType);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, max-age=1800');

  const range = req.headers.range;
  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    if (Number.isNaN(start) || start >= fileSize || end >= fileSize || start > end) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
    res.setHeader('Content-Length', String(end - start + 1));
    fs.createReadStream(found.filePath, { start, end }).pipe(res);
  } else {
    res.setHeader('Content-Length', String(fileSize));
    fs.createReadStream(found.filePath).pipe(res);
  }
});

app.delete('/api/audio/ambience/:ambienceId', requireAuth, async (req: AuthedRequest, res) => {
  const uid = req.user!.uid;
  const { ambienceId } = req.params;
  if (!isValidResourceId(ambienceId)) {
    res.status(400).json({ error: 'Invalid ambience identifier.' });
    return;
  }
  const removed = await deleteAmbienceSound(uid, ambienceId);
  if (!removed) {
    res.status(404).json({ error: 'Atmosphere sound not found.' });
    return;
  }
  res.json({ ok: true });
});

// ---------- Real Segment-Level Audio Alignment Endpoint ----------
app.get('/api/audio/alignment/:bookId/:chapterId', requireAuth, async (req: AuthedRequest, res) => {
  const uid = req.user!.uid;
  const { bookId, chapterId } = req.params;
  if (!isValidResourceId(bookId) || !isValidResourceId(chapterId)) {
    res.status(400).json({ error: 'Invalid book or chapter identifier.' });
    return;
  }
  const alignment = await getChapterAlignment(uid, bookId, chapterId);
  if (!alignment) {
    res.json({ available: false });
    return;
  }
  res.json({ available: true, ...alignment });
});

// ---------- Original Uploaded Document Signed Access & Independent Cleanup ----------
const signOriginalSchema = z.object({
  fileId: z.string().min(1).max(128),
  ext: z.enum(['pdf', 'docx', 'epub', 'txt']),
});

app.post('/api/books/original/sign-url', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.uid;
  const parsed = signOriginalSchema.safeParse(req.body);
  if (!parsed.success || !isValidResourceId(parsed.data.fileId)) {
    res.status(400).json({ error: 'Invalid original document request.' });
    return;
  }
  const filePath = getOriginalDocumentFilePath(uid, parsed.data.fileId, parsed.data.ext);
  if (!filePath) {
    res.status(404).json({ error: 'Original document file is not available on this server.' });
    return;
  }
  const { expires, sig } = signAudioToken(uid, 'orig', parsed.data.fileId, 3600);
  const url = `/api/books/original/${encodeURIComponent(parsed.data.fileId)}?uid=${encodeURIComponent(uid)}&ext=${parsed.data.ext}&expires=${expires}&sig=${sig}`;
  res.json({ url, expires });
});

app.get('/api/books/original/:fileId', (req, res) => {
  const { fileId } = req.params;
  const uid = typeof req.query.uid === 'string' ? req.query.uid : '';
  const ext = typeof req.query.ext === 'string' ? req.query.ext : '';
  const expires = typeof req.query.expires === 'string' ? req.query.expires : '';
  const sig = typeof req.query.sig === 'string' ? req.query.sig : '';
  const download = req.query.download === '1';

  if (
    !isValidResourceId(uid) ||
    !isValidResourceId(fileId) ||
    !['pdf', 'docx', 'epub', 'txt'].includes(ext)
  ) {
    res.status(400).json({ error: 'Invalid original document request.' });
    return;
  }
  if (!verifyAudioToken(uid, 'orig', fileId, expires, sig)) {
    res.status(403).json({ error: 'Document link unauthorized or expired.' });
    return;
  }
  const filePath = getOriginalDocumentFilePath(uid, fileId, ext);
  if (!filePath) {
    res.status(404).json({ error: 'Original document not found.' });
    return;
  }

  const mimeMap: Record<string, string> = {
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    epub: 'application/epub+zip',
    txt: 'text/plain; charset=utf-8',
  };
  res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
  res.setHeader('Cache-Control', 'private, max-age=1800');
  if (download) {
    res.setHeader('Content-Disposition', `attachment; filename="audiory-original-${fileId}.${ext}"`);
  }
  fs.createReadStream(filePath).pipe(res);
});

app.delete('/api/books/original/:fileId', requireAuth, async (req: AuthedRequest, res) => {
  const uid = req.user!.uid;
  const { fileId } = req.params;
  const ext = typeof req.query.ext === 'string' ? req.query.ext : '';
  if (!isValidResourceId(fileId) || !['pdf', 'docx', 'epub', 'txt'].includes(ext)) {
    res.status(400).json({ error: 'Invalid document identifier.' });
    return;
  }
  await deleteOriginalDocument(uid, fileId, ext);
  res.json({ ok: true });
});

// ---------- Community Rate Limiter Helper ----------
const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const cutoff = now - windowMs;
  const list = (rateBuckets.get(key) || []).filter((ts) => ts > cutoff);
  if (list.length >= maxRequests) {
    rateBuckets.set(key, list);
    return false;
  }
  list.push(now);
  rateBuckets.set(key, list);
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets.entries()) {
      if (v.every((ts) => ts <= cutoff)) rateBuckets.delete(k);
    }
  }
  return true;
}

// ---------- Public Community Media Upload & Serving ----------
app.post(
  '/api/community/media',
  requireAuth,
  (req, res, next) => {
    const uid = (req as AuthedRequest).user?.uid || req.ip || 'anon';
    if (!checkRateLimit(`media:${uid}`, 20, 60_000)) {
      res.status(429).json({ error: 'Too many uploads right now. Please wait a moment and try again.' });
      return;
    }
    coverUpload.single('image')(req, res, (err) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({ error: 'Image exceeds the 5 MB limit.' });
          return;
        }
        res.status(400).json({ error: err instanceof Error ? err.message : 'Image upload failed.' });
        return;
      }
      next();
    });
  },
  async (req: AuthedRequest, res) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Please select a PNG, JPEG, or WebP image.' });
        return;
      }
      const imgType = detectImageType(file.buffer);
      if (!imgType) {
        res.status(400).json({ error: 'Unsupported or invalid image file. Please upload a PNG, JPEG, or WebP.' });
        return;
      }
      const mediaId = `cm_${crypto.randomBytes(8).toString('hex')}`;
      const { sizeBytes } = await saveCommunityMedia(mediaId, imgType.ext, file.buffer);
      const url = `/api/community/media/${encodeURIComponent(mediaId)}?ext=${imgType.ext}`;
      res.json({ ok: true, mediaId, url, sizeBytes });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save image.' });
    }
  },
);

app.get('/api/community/media/:mediaId', (req, res) => {
  const { mediaId } = req.params;
  const ext = typeof req.query.ext === 'string' ? req.query.ext : '';
  if (!isValidResourceId(mediaId) || !['png', 'jpg', 'webp'].includes(ext)) {
    res.status(400).json({ error: 'Invalid media request.' });
    return;
  }
  const filePath = getCommunityMediaFilePath(mediaId, ext);
  if (!filePath) {
    res.status(404).json({ error: 'Image not found.' });
    return;
  }
  const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
  res.setHeader('Content-Type', mime);
  res.setHeader('Cache-Control', 'public, max-age=604800');
  fs.createReadStream(filePath).pipe(res);
});

// ---------- Reader Contextual "Explain with AI" Endpoint ----------
const explainPassageSchema = z.object({
  passage: z.string().min(4).max(1600),
  bookTitle: z.string().max(200).optional(),
  bookAuthor: z.string().max(150).optional(),
  chapterTitle: z.string().max(200).optional(),
  mode: z.enum(['explain', 'simplify', 'context', 'themes']).optional().default('explain'),
});

app.post('/api/ai/explain-passage', requireAuth, async (req: AuthedRequest, res) => {
  const uid = req.user!.uid;
  if (!checkRateLimit(`explain:${uid}`, 15, 60_000)) {
    res.status(429).json({ error: 'Rate limit reached. Please pause briefly before asking again.' });
    return;
  }
  const parsed = explainPassageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please select a short passage (4 to 1,600 characters) to explain.' });
    return;
  }
  if (!isGeminiConfigured()) {
    res.status(503).json({
      error: 'AI passage explanations are unavailable because GEMINI_API_KEY is not configured.',
    });
    return;
  }

  const { passage, bookTitle, bookAuthor, chapterTitle, mode } = parsed.data;
  const taskMap: Record<string, string> = {
    explain: 'Explain what this passage means clearly and thoughtfully.',
    simplify: 'Rewrite the core idea in plain, everyday English without losing nuance.',
    context: 'Provide brief literary, historical, or conceptual context helpful for understanding this passage.',
    themes: 'Identify 2–3 key themes or ideas present in this passage and explain why they matter.',
  };
  const sourceLine = [bookTitle, bookAuthor ? `by ${bookAuthor}` : '', chapterTitle ? `(${chapterTitle})` : '']
    .filter(Boolean)
    .join(' ');

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a calm, insightful reading companion inside Audiory. Write concise, clear explanations (90–160 words, plain paragraphs or short bullets). Never generate quizzes, multiple-choice questions, or scorecards. Do not invent facts outside the text when unsure.',
      input: `${sourceLine ? `Source: ${sourceLine}\n` : ''}Task: ${taskMap[mode]}\n\nPassage:\n"""\n${passage}\n"""`,
      store: false,
    });
    const explanation = (interaction.output_text || '').trim();
    if (!explanation) {
      res.status(502).json({ error: 'No explanation was returned. Please try again.' });
      return;
    }
    res.json({ ok: true, explanation, mode });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// ---------- Admin-Only AI Legal Change Proposal Assessor ----------
const legalProposalSchema = z.object({
  proposal: z.string().trim().min(10).max(2000),
  jurisdiction: z.enum(['NG', 'GB', 'US', 'EU', 'GH', 'ZA', 'GLOBAL']).optional().default('NG'),
});

const LEGAL_ASSESS_DISCLAIMER =
  'AI-assisted legal-risk screening only — not legal advice, no lawyer-client relationship, and no guarantee of compliance or immunity from liability. Review with a qualified lawyer before launch.';

app.post('/api/admin/legal/assess-change', requireAuth, async (req: AuthedRequest, res) => {
  if (!req.user?.emailVerified || req.user.email !== ADMIN_EMAIL) {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  const uid = req.user.uid;
  if (!checkRateLimit(`legal-assess:${uid}`, 8, 60_000)) {
    res.status(429).json({ error: 'Rate limit reached. Please wait briefly before running another assessment.' });
    return;
  }
  const parsed = legalProposalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please describe the proposed feature change (10 to 2,000 characters).' });
    return;
  }
  if (!isGeminiConfigured()) {
    res.status(503).json({
      error: 'Legal proposal analysis is unavailable because GEMINI_API_KEY is not configured on the server.',
    });
    return;
  }

  const { proposal, jurisdiction } = parsed.data;
  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: [
        'You are the internal AI Legal Risk, Compliance & Product Governance Advisor for Audiory (a digital reading, PDF/DOCX/EPUB upload, AI audiobook, Snippet Studio, and Public Community platform).',
        'Primary market: Nigeria (Nigerian Copyright Act 2022, NDPA 2023 & NDPC GAID 2025, FCCPA 2018, NITDA Code of Practice 2022, Cybercrimes Amendment Act 2024, Nigeria Tax Act 2025).',
        'Be practical, candid, and conservative. NEVER claim to be a licensed lawyer, NEVER guarantee compliance or zero liability, and NEVER invent non-existent case names or fake statutory sections.',
        'If a proposal allows public distribution/sharing of copyrighted uploaded books or generated audiobooks without licensing, classify it as critical risk with decision PAUSE, RESTRICT, LICENSE, or REMOVE.',
        'Return strictly valid JSON matching the requested schema.',
      ].join(' '),
      input: `Target jurisdiction: ${jurisdiction}\n\nProposed Audiory feature or business-model change:\n"""\n${proposal}\n"""`,
      store: false,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            riskLevel: { type: 'string', enum: ['critical', 'high', 'medium', 'low', 'unknown'] },
            decision: {
              type: 'string',
              enum: ['KEEP', 'KEEP_WITH_SAFEGUARDS', 'MODIFY', 'RESTRICT', 'LICENSE', 'PAUSE', 'REMOVE'],
            },
            summary: { type: 'string' },
            affectedLaws: { type: 'array', items: { type: 'string' } },
            copyrightAnalysis: { type: 'string' },
            privacyAnalysis: { type: 'string' },
            consumerAndPlatformRisks: { type: 'string' },
            potentialComplainant: { type: 'string' },
            requiredPermissionsOrLicenses: { type: 'array', items: { type: 'string' } },
            saferAlternatives: { type: 'array', items: { type: 'string' } },
            restrictions: { type: 'array', items: { type: 'string' } },
            implementationChecklist: { type: 'array', items: { type: 'string' } },
            lawyerReviewRequired: { type: 'boolean' },
          },
          required: [
            'riskLevel',
            'decision',
            'summary',
            'affectedLaws',
            'copyrightAnalysis',
            'privacyAnalysis',
            'consumerAndPlatformRisks',
            'potentialComplainant',
            'requiredPermissionsOrLicenses',
            'saferAlternatives',
            'restrictions',
            'implementationChecklist',
            'lawyerReviewRequired',
          ],
        },
      },
    });

    const raw = (interaction.output_text || '').trim();
    if (!raw) {
      res.status(502).json({ error: 'No assessment was returned. Please try again.' });
      return;
    }
    const result = JSON.parse(raw) as Record<string, unknown>;
    const validRisks = ['critical', 'high', 'medium', 'low', 'unknown'];
    const validDecisions = ['KEEP', 'KEEP_WITH_SAFEGUARDS', 'MODIFY', 'RESTRICT', 'LICENSE', 'PAUSE', 'REMOVE'];

    res.json({
      ok: true,
      assessment: {
        proposalText: proposal,
        targetJurisdiction: jurisdiction,
        riskLevel: validRisks.includes(String(result.riskLevel)) ? String(result.riskLevel) : 'unknown',
        decision: validDecisions.includes(String(result.decision)) ? String(result.decision) : 'PAUSE',
        summary: String(result.summary || '').slice(0, 2000),
        affectedLaws: Array.isArray(result.affectedLaws)
          ? result.affectedLaws.slice(0, 20).map((s) => String(s).slice(0, 220))
          : [],
        copyrightAnalysis: String(result.copyrightAnalysis || '').slice(0, 2000),
        privacyAnalysis: String(result.privacyAnalysis || '').slice(0, 2000),
        consumerAndPlatformRisks: String(result.consumerAndPlatformRisks || '').slice(0, 2000),
        potentialComplainant: String(result.potentialComplainant || '').slice(0, 600),
        requiredPermissionsOrLicenses: Array.isArray(result.requiredPermissionsOrLicenses)
          ? result.requiredPermissionsOrLicenses.slice(0, 20).map((s) => String(s).slice(0, 220))
          : [],
        saferAlternatives: Array.isArray(result.saferAlternatives)
          ? result.saferAlternatives.slice(0, 20).map((s) => String(s).slice(0, 240))
          : [],
        restrictions: Array.isArray(result.restrictions)
          ? result.restrictions.slice(0, 20).map((s) => String(s).slice(0, 240))
          : [],
        implementationChecklist: Array.isArray(result.implementationChecklist)
          ? result.implementationChecklist.slice(0, 25).map((s) => String(s).slice(0, 240))
          : [],
        lawyerReviewRequired: Boolean(result.lawyerReviewRequired),
        disclaimer: LEGAL_ASSESS_DISCLAIMER,
      },
    });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// ---------- Public Share OG Preview Route (Safe HTML Escaping) ----------
function escapeHtmlAttr(val: string): string {
  return (val || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/'/g, '&#39;');
}

app.get('/share/post/:postId', (req, res) => {
  const { postId } = req.params;
  if (!isValidResourceId(postId)) {
    res.redirect(302, '/?view=community');
    return;
  }
  const titleParam = typeof req.query.t === 'string' ? req.query.t.slice(0, 120) : 'Shared on Audiory Community';
  const descParam =
    typeof req.query.d === 'string'
      ? req.query.d.slice(0, 240)
      : 'Read book snippets, reflections, and essays from the Audiory reading community.';
  const targetUrl = `/?post=${encodeURIComponent(postId)}`;
  const safeTitle = escapeHtmlAttr(titleParam);
  const safeDesc = escapeHtmlAttr(descParam);
  const safeTarget = escapeHtmlAttr(targetUrl);

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle} — Audiory</title>
  <meta name="description" content="${safeDesc}" />
  <meta property="og:title" content="${safeTitle}" />
  <meta property="og:description" content="${safeDesc}" />
  <meta property="og:type" content="article" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${safeTitle}" />
  <meta name="twitter:description" content="${safeDesc}" />
  <meta http-equiv="refresh" content="0;url=${safeTarget}" />
</head>
<body style="font-family:system-ui,sans-serif;background:#FAF6F1;color:#1E1B18;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;">
  <div style="text-align:center;max-width:420px;">
    <h1 style="font-size:20px;margin-bottom:8px;">${safeTitle}</h1>
    <p style="font-size:14px;color:#6F675E;margin-bottom:16px;">${safeDesc}</p>
    <a href="${safeTarget}" style="display:inline-block;padding:10px 18px;border-radius:12px;background:#DC624C;color:#fff;text-decoration:none;font-weight:600;font-size:14px;">Open in Audiory</a>
  </div>
</body>
</html>`);
});

export default app;


