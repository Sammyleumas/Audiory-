import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getDataRoot } from '../storage/dataRoot.ts';

export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
export const EXPIRING_SOON_THRESHOLD_MS = 48 * 60 * 60 * 1000; // 48 hours

export type SubscriptionStatus =
  | 'trial'
  | 'active'
  | 'trial_expired'
  | 'cancelled'
  | 'past_due'
  | 'expired';

export interface TrialRecord {
  emailHash: string;
  sourceUid: string;
  trialStartedAtMs: number;
  trialExpiresAtMs: number;
  consumed: true;
}

export interface SubscriptionRecord {
  uid: string;
  email: string;
  emailHash: string;
  status: SubscriptionStatus;
  planCode: string | null;
  provider: string | null;
  providerCustomerId: string | null;
  providerSubscriptionId: string | null;
  trialStartedAtMs: number;
  trialExpiresAtMs: number;
  currentPeriodEndMs: number | null;
  cancelAtPeriodEnd: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface PaymentTransactionRecord {
  id: string;
  uid: string;
  emailHash: string;
  provider: string;
  providerReference: string;
  amountMinor: number;
  currency: string;
  status: 'succeeded' | 'failed' | 'refunded';
  eventType: string;
  createdAtMs: number;
}

export interface WebhookEventRecord {
  eventId: string;
  provider: string;
  eventType: string;
  verified: boolean;
  processedAtMs: number;
  outcome: string;
}

interface BillingDatabase {
  version: 1;
  trialRecordsByEmailHash: Record<string, TrialRecord>;
  trialRecordsByUid: Record<string, TrialRecord>;
  subscriptionsByUid: Record<string, SubscriptionRecord>;
  paymentTransactions: PaymentTransactionRecord[];
  webhookEvents: WebhookEventRecord[];
}

export interface ComputedSubscriptionView {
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

const BILLING_BASE_DIR = path.resolve(getDataRoot(), 'billing');
const BILLING_STORE_FILE = path.resolve(BILLING_BASE_DIR, 'store.json');

function assertConfinedBillingPath(targetPath: string): void {
  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(BILLING_BASE_DIR + path.sep)) {
    throw new Error('Invalid billing storage path.');
  }
}

function emptyDb(): BillingDatabase {
  return {
    version: 1,
    trialRecordsByEmailHash: {},
    trialRecordsByUid: {},
    subscriptionsByUid: {},
    paymentTransactions: [],
    webhookEvents: [],
  };
}

function ensureStoreDir(): void {
  fs.mkdirSync(BILLING_BASE_DIR, { recursive: true });
}

function loadDb(): BillingDatabase {
  assertConfinedBillingPath(BILLING_STORE_FILE);
  ensureStoreDir();
  if (!fs.existsSync(BILLING_STORE_FILE)) {
    return emptyDb();
  }
  try {
    const raw = fs.readFileSync(BILLING_STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<BillingDatabase>;
    return {
      version: 1,
      trialRecordsByEmailHash: parsed.trialRecordsByEmailHash || {},
      trialRecordsByUid: parsed.trialRecordsByUid || {},
      subscriptionsByUid: parsed.subscriptionsByUid || {},
      paymentTransactions: Array.isArray(parsed.paymentTransactions) ? parsed.paymentTransactions : [],
      webhookEvents: Array.isArray(parsed.webhookEvents) ? parsed.webhookEvents : [],
    };
  } catch {
    return emptyDb();
  }
}

function saveDb(db: BillingDatabase): void {
  assertConfinedBillingPath(BILLING_STORE_FILE);
  ensureStoreDir();
  const tmpFile = path.resolve(BILLING_BASE_DIR, `store.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`);
  assertConfinedBillingPath(tmpFile);
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, BILLING_STORE_FILE);
}

// Lightweight in-process write serialization to prevent concurrent read-modify-write races
let writeQueue: Promise<unknown> = Promise.resolve();

function withLock<T>(fn: () => T | Promise<T>): Promise<T> {
  const next = writeQueue.then(fn, fn);
  writeQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

export function normalizeEmailForTrial(email: string): string {
  const cleaned = (email || '').trim().toLowerCase();
  const atIdx = cleaned.indexOf('@');
  if (atIdx <= 0) return cleaned;
  let local = cleaned.slice(0, atIdx);
  const domain = cleaned.slice(atIdx + 1);
  // Prevent trivial Gmail +alias trial resets while keeping non-Gmail domains exact
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    const plusIdx = local.indexOf('+');
    if (plusIdx > 0) local = local.slice(0, plusIdx);
    local = local.replace(/\./g, '');
    return `${local}@gmail.com`;
  }
  return `${local}@${domain}`;
}

export function hashNormalizedEmail(email: string): string {
  const normalized = normalizeEmailForTrial(email);
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export function computeEffectiveStatus(
  sub: SubscriptionRecord,
  nowMs: number,
): SubscriptionStatus {
  if (sub.status === 'active') {
    if (sub.currentPeriodEndMs && nowMs >= sub.currentPeriodEndMs) {
      return sub.cancelAtPeriodEnd ? 'cancelled' : 'expired';
    }
    return 'active';
  }
  if (sub.status === 'cancelled') {
    if (sub.currentPeriodEndMs && nowMs < sub.currentPeriodEndMs) {
      return 'cancelled';
    }
    return 'cancelled';
  }
  if (sub.status === 'past_due' || sub.status === 'expired') {
    return sub.status;
  }
  if (sub.status === 'trial') {
    return nowMs < sub.trialExpiresAtMs ? 'trial' : 'trial_expired';
  }
  return 'trial_expired';
}

export function toSubscriptionView(
  sub: SubscriptionRecord,
  nowMs = Date.now(),
): ComputedSubscriptionView {
  const effectiveStatus = computeEffectiveStatus(sub, nowMs);
  const isActivePaid =
    effectiveStatus === 'active' ||
    (effectiveStatus === 'cancelled' && Boolean(sub.currentPeriodEndMs && nowMs < sub.currentPeriodEndMs));
  const isTrialActive = effectiveStatus === 'trial' && nowMs < sub.trialExpiresAtMs;

  const remainingMs =
    isActivePaid && sub.currentPeriodEndMs
      ? Math.max(0, sub.currentPeriodEndMs - nowMs)
      : isTrialActive
      ? Math.max(0, sub.trialExpiresAtMs - nowMs)
      : 0;

  const remainingHours = Math.ceil(remainingMs / (60 * 60 * 1000));
  const remainingDays = Math.ceil(remainingMs / (24 * 60 * 60 * 1000));
  const isTrialExpiringSoon =
    isTrialActive && remainingMs > 0 && remainingMs <= EXPIRING_SOON_THRESHOLD_MS;

  return {
    uid: sub.uid,
    email: sub.email,
    status: effectiveStatus,
    planCode: sub.planCode,
    provider: sub.provider,
    trialStartedAtMs: sub.trialStartedAtMs,
    trialExpiresAtMs: sub.trialExpiresAtMs,
    currentPeriodEndMs: sub.currentPeriodEndMs,
    cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
    serverNowMs: nowMs,
    trialDurationDays: 7,
    remainingMs,
    remainingDays,
    remainingHours,
    isTrialExpiringSoon,
    hasAccess: isActivePaid || isTrialActive,
    trialAlreadyConsumed: true,
  };
}

/**
 * Ensures a server-side subscription record exists for the authenticated user.
 * - First time this UID and normalized email hash are seen: starts EXACT 7-day trial using server Date.now().
 * - Returning user or re-registered account matching an existing email hash: reuses the original
 *   immutable trial timestamps (NEVER resets trial on logout, reinstall, device change, or re-registration).
 */
export async function getOrInitSubscription(
  uid: string,
  email: string,
  nowMs = Date.now(),
): Promise<ComputedSubscriptionView> {
  return withLock(() => {
    const db = loadDb();
    const cleanEmail = (email || '').trim().toLowerCase();
    const emailHash = cleanEmail ? hashNormalizedEmail(cleanEmail) : `uid:${uid}`;

    const existing = db.subscriptionsByUid[uid];
    if (existing) {
      const effectiveStatus = computeEffectiveStatus(existing, nowMs);
      if (effectiveStatus !== existing.status) {
        existing.status = effectiveStatus;
        existing.updatedAtMs = nowMs;
        db.subscriptionsByUid[uid] = existing;
        saveDb(db);
      }
      return toSubscriptionView(existing, nowMs);
    }

    // Check immutable trial history by normalized email hash OR UID to block trial resets
    const priorTrial =
      db.trialRecordsByUid[uid] ||
      (cleanEmail ? db.trialRecordsByEmailHash[emailHash] : undefined);

    const trialStartedAtMs = priorTrial ? priorTrial.trialStartedAtMs : nowMs;
    const trialExpiresAtMs = priorTrial ? priorTrial.trialExpiresAtMs : nowMs + SEVEN_DAYS_MS;

    if (!priorTrial) {
      const record: TrialRecord = {
        emailHash,
        sourceUid: uid,
        trialStartedAtMs,
        trialExpiresAtMs,
        consumed: true,
      };
      db.trialRecordsByUid[uid] = record;
      if (cleanEmail) {
        db.trialRecordsByEmailHash[emailHash] = record;
      }
    } else if (!db.trialRecordsByUid[uid]) {
      db.trialRecordsByUid[uid] = priorTrial;
    }

    const initialStatus: SubscriptionStatus =
      nowMs < trialExpiresAtMs ? 'trial' : 'trial_expired';

    const newSub: SubscriptionRecord = {
      uid,
      email: cleanEmail,
      emailHash,
      status: initialStatus,
      planCode: null,
      provider: null,
      providerCustomerId: null,
      providerSubscriptionId: null,
      trialStartedAtMs,
      trialExpiresAtMs,
      currentPeriodEndMs: null,
      cancelAtPeriodEnd: false,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    };

    db.subscriptionsByUid[uid] = newSub;
    saveDb(db);
    return toSubscriptionView(newSub, nowMs);
  });
}

export async function listUserTransactions(uid: string): Promise<PaymentTransactionRecord[]> {
  return withLock(() => {
    const db = loadDb();
    return db.paymentTransactions
      .filter((t) => t.uid === uid)
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 50);
  });
}

export async function markCancelAtPeriodEnd(
  uid: string,
  nowMs = Date.now(),
): Promise<ComputedSubscriptionView | null> {
  return withLock(() => {
    const db = loadDb();
    const sub = db.subscriptionsByUid[uid];
    if (!sub) return null;
    if (sub.status === 'active') {
      sub.cancelAtPeriodEnd = true;
      sub.updatedAtMs = nowMs;
      db.subscriptionsByUid[uid] = sub;
      saveDb(db);
    }
    return toSubscriptionView(sub, nowMs);
  });
}

export interface VerifiedWebhookUpdate {
  eventId: string;
  provider: string;
  eventType: string;
  uid?: string;
  email?: string;
  action: 'activate' | 'past_due' | 'cancel' | 'expire' | 'ignore';
  planCode?: string | null;
  providerCustomerId?: string | null;
  providerSubscriptionId?: string | null;
  currentPeriodEndMs?: number | null;
  transaction?: {
    providerReference: string;
    amountMinor: number;
    currency: string;
    status: 'succeeded' | 'failed' | 'refunded';
  };
}

export async function applyVerifiedWebhookEvent(
  update: VerifiedWebhookUpdate,
  nowMs = Date.now(),
): Promise<{ duplicate: boolean; outcome: string }> {
  return withLock(() => {
    const db = loadDb();

    // Idempotency guard: never reprocess an already-handled provider event
    if (db.webhookEvents.some((e) => e.provider === update.provider && e.eventId === update.eventId)) {
      return { duplicate: true, outcome: 'already_processed' };
    }

    let targetSub: SubscriptionRecord | undefined;
    if (update.uid && db.subscriptionsByUid[update.uid]) {
      targetSub = db.subscriptionsByUid[update.uid];
    } else if (update.email) {
      const hash = hashNormalizedEmail(update.email);
      targetSub = Object.values(db.subscriptionsByUid).find((s) => s.emailHash === hash);
    }

    let outcome = 'ignored_no_matching_user';

    if (update.action === 'ignore') {
      outcome = 'ignored_event_type';
    } else if (targetSub) {
      if (update.action === 'activate') {
        targetSub.status = 'active';
        targetSub.provider = update.provider;
        targetSub.planCode = update.planCode ?? targetSub.planCode;
        targetSub.providerCustomerId = update.providerCustomerId ?? targetSub.providerCustomerId;
        targetSub.providerSubscriptionId =
          update.providerSubscriptionId ?? targetSub.providerSubscriptionId;
        targetSub.currentPeriodEndMs = update.currentPeriodEndMs ?? targetSub.currentPeriodEndMs;
        targetSub.cancelAtPeriodEnd = false;
        targetSub.updatedAtMs = nowMs;
        outcome = 'subscription_activated';
      } else if (update.action === 'past_due') {
        targetSub.status = 'past_due';
        targetSub.updatedAtMs = nowMs;
        outcome = 'subscription_past_due';
      } else if (update.action === 'cancel') {
        targetSub.status = 'cancelled';
        targetSub.cancelAtPeriodEnd = true;
        targetSub.updatedAtMs = nowMs;
        outcome = 'subscription_cancelled';
      } else if (update.action === 'expire') {
        targetSub.status = 'expired';
        targetSub.updatedAtMs = nowMs;
        outcome = 'subscription_expired';
      }
      db.subscriptionsByUid[targetSub.uid] = targetSub;

      if (update.transaction) {
        db.paymentTransactions.push({
          id: `txn_${crypto.randomBytes(8).toString('hex')}`,
          uid: targetSub.uid,
          emailHash: targetSub.emailHash,
          provider: update.provider,
          providerReference: update.transaction.providerReference,
          amountMinor: update.transaction.amountMinor,
          currency: update.transaction.currency,
          status: update.transaction.status,
          eventType: update.eventType,
          createdAtMs: nowMs,
        });
      }
    }

    db.webhookEvents.push({
      eventId: update.eventId,
      provider: update.provider,
      eventType: update.eventType,
      verified: true,
      processedAtMs: nowMs,
      outcome,
    });

    // Keep audit lists bounded for maintainability
    if (db.webhookEvents.length > 500) {
      db.webhookEvents = db.webhookEvents.slice(-500);
    }
    if (db.paymentTransactions.length > 1000) {
      db.paymentTransactions = db.paymentTransactions.slice(-1000);
    }

    saveDb(db);
    return { duplicate: false, outcome };
  });
}

export async function getAdminSubscriptionsSnapshot(nowMs = Date.now()): Promise<{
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
  subscriptions: ComputedSubscriptionView[];
  recentTransactions: PaymentTransactionRecord[];
  recentWebhookEvents: WebhookEventRecord[];
}> {
  return withLock(() => {
    const db = loadDb();
    const views = Object.values(db.subscriptionsByUid)
      .map((s) => toSubscriptionView(s, nowMs))
      .sort((a, b) => b.trialStartedAtMs - a.trialStartedAtMs);

    const counts = {
      total: views.length,
      onTrial: views.filter((v) => v.status === 'trial').length,
      trialExpired: views.filter((v) => v.status === 'trial_expired').length,
      activeSubscribers: views.filter((v) => v.status === 'active').length,
      cancelled: views.filter((v) => v.status === 'cancelled').length,
      pastDue: views.filter((v) => v.status === 'past_due').length,
      expired: views.filter((v) => v.status === 'expired').length,
      uniqueTrialEmails: Object.keys(db.trialRecordsByEmailHash).length,
    };

    return {
      counts,
      subscriptions: views.slice(0, 200),
      recentTransactions: [...db.paymentTransactions].sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, 50),
      recentWebhookEvents: [...db.webhookEvents].sort((a, b) => b.processedAtMs - a.processedAtMs).slice(0, 50),
    };
  });
}
