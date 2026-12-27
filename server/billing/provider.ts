import crypto from 'crypto';
import type { VerifiedWebhookUpdate } from './billingStore.ts';

export type SupportedBillingProvider = 'none' | 'paystack' | 'flutterwave' | 'stripe';

export interface BillingConfigStatus {
  configured: boolean;
  provider: SupportedBillingProvider;
  checkoutAvailable: boolean;
  webhookConfigured: boolean;
  message: string;
}

function resolveProvider(): SupportedBillingProvider {
  const raw = (process.env.BILLING_PROVIDER || '').trim().toLowerCase();
  if (raw === 'paystack' || raw === 'flutterwave' || raw === 'stripe') {
    return raw;
  }
  return 'none';
}

function hasProviderSecret(provider: SupportedBillingProvider): boolean {
  if (provider === 'paystack') return Boolean(process.env.PAYSTACK_SECRET_KEY?.trim());
  if (provider === 'flutterwave') return Boolean(process.env.FLUTTERWAVE_SECRET_KEY?.trim());
  if (provider === 'stripe') return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
  return false;
}

export function getBillingConfigStatus(): BillingConfigStatus {
  const provider = resolveProvider();
  const webhookSecret = (process.env.BILLING_WEBHOOK_SECRET || '').trim();
  const hasSecret = hasProviderSecret(provider);
  const webhookConfigured = webhookSecret.length >= 16;

  if (provider === 'none') {
    return {
      configured: false,
      provider: 'none',
      checkoutAvailable: false,
      webhookConfigured: false,
      message:
        'Live billing is not yet connected. Configure BILLING_PROVIDER (paystack, flutterwave, or stripe), its server API key, and BILLING_WEBHOOK_SECRET in your server environment to enable paid subscriptions.',
    };
  }

  if (!hasSecret || !webhookConfigured) {
    return {
      configured: false,
      provider,
      checkoutAvailable: false,
      webhookConfigured,
      message: `Selected provider "${provider}" is missing its server API key or BILLING_WEBHOOK_SECRET (minimum 16 characters). Paid checkout remains disabled until configured.`,
    };
  }

  return {
    configured: true,
    provider,
    checkoutAvailable: true,
    webhookConfigured: true,
    message: `Billing provider "${provider}" credentials are configured on the server.`,
  };
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

/**
 * Verifies inbound webhook signature using HMAC-SHA512 (Paystack) or HMAC-SHA256 (default/Stripe/Flutterwave).
 * Never trusts unsigned webhook requests.
 */
export function verifyWebhookSignature(
  rawBody: Buffer,
  headers: Record<string, string | string[] | undefined>,
): { valid: boolean; provider: SupportedBillingProvider; reason?: string } {
  const provider = resolveProvider();
  const secret = (process.env.BILLING_WEBHOOK_SECRET || '').trim();

  if (provider === 'none' || secret.length < 16) {
    return { valid: false, provider, reason: 'Webhook secret is not configured on this server.' };
  }

  const getHeader = (name: string): string => {
    const val = headers[name.toLowerCase()];
    return Array.isArray(val) ? val[0] || '' : val || '';
  };

  if (provider === 'paystack') {
    const sig = getHeader('x-paystack-signature').trim().toLowerCase();
    if (!sig) return { valid: false, provider, reason: 'Missing Paystack signature header.' };
    const expected = crypto.createHmac('sha512', secret).update(rawBody).digest('hex').toLowerCase();
    return timingSafeHexEqual(sig, expected)
      ? { valid: true, provider }
      : { valid: false, provider, reason: 'Invalid Paystack signature.' };
  }

  if (provider === 'flutterwave') {
    const hash = getHeader('verif-hash').trim();
    if (!hash) return { valid: false, provider, reason: 'Missing Flutterwave verification header.' };
    return timingSafeHexEqual(hash, secret)
      ? { valid: true, provider }
      : { valid: false, provider, reason: 'Invalid Flutterwave verification header.' };
  }

  // Generic / Stripe-compatible HMAC-SHA256 over raw body
  const sigHeader = getHeader('x-audiory-signature') || getHeader('stripe-signature');
  if (!sigHeader) return { valid: false, provider, reason: 'Missing webhook signature header.' };

  if (provider === 'stripe' && sigHeader.includes('v1=')) {
    const parts = Object.fromEntries(
      sigHeader.split(',').map((kv) => {
        const [k, v] = kv.trim().split('=');
        return [k, v || ''];
      }),
    );
    const ts = parts.t || '';
    const v1 = (parts.v1 || '').toLowerCase();
    if (!ts || !v1) return { valid: false, provider, reason: 'Malformed Stripe signature header.' };
    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${ts}.${rawBody.toString('utf8')}`)
      .digest('hex')
      .toLowerCase();
    return timingSafeHexEqual(v1, expected)
      ? { valid: true, provider }
      : { valid: false, provider, reason: 'Invalid Stripe signature.' };
  }

  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex').toLowerCase();
  return timingSafeHexEqual(sigHeader.trim().toLowerCase(), expected)
    ? { valid: true, provider }
    : { valid: false, provider, reason: 'Invalid webhook signature.' };
}

/**
 * Normalizes a verified provider webhook payload into an internal subscription update.
 * Expects provider-specific verified payloads; returns null if unrecognized.
 */
export function parseVerifiedWebhookPayload(
  provider: SupportedBillingProvider,
  payload: unknown,
): VerifiedWebhookUpdate | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;

  if (provider === 'paystack') {
    const event = typeof obj.event === 'string' ? obj.event : '';
    const data = (obj.data && typeof obj.data === 'object' ? obj.data : {}) as Record<string, unknown>;
    const customer = (data.customer && typeof data.customer === 'object'
      ? data.customer
      : {}) as Record<string, unknown>;
    const metadata = (data.metadata && typeof data.metadata === 'object'
      ? data.metadata
      : {}) as Record<string, unknown>;
    const eventId = String(data.id || data.reference || `${event}-${Date.now()}`);
    const uid = typeof metadata.uid === 'string' ? metadata.uid : undefined;
    const email = typeof customer.email === 'string' ? customer.email : undefined;

    if (event === 'charge.success' || event === 'subscription.create') {
      const nextDate = typeof data.next_payment_date === 'string' ? Date.parse(data.next_payment_date) : NaN;
      return {
        eventId,
        provider,
        eventType: event,
        uid,
        email,
        action: 'activate',
        planCode: typeof data.plan_code === 'string' ? data.plan_code : null,
        providerCustomerId: typeof customer.customer_code === 'string' ? customer.customer_code : null,
        providerSubscriptionId:
          typeof data.subscription_code === 'string' ? data.subscription_code : null,
        currentPeriodEndMs: Number.isFinite(nextDate) ? nextDate : null,
        transaction:
          typeof data.amount === 'number'
            ? {
                providerReference: String(data.reference || eventId),
                amountMinor: data.amount,
                currency: typeof data.currency === 'string' ? data.currency : 'NGN',
                status: 'succeeded',
              }
            : undefined,
      };
    }

    if (event === 'invoice.payment_failed') {
      return { eventId, provider, eventType: event, uid, email, action: 'past_due' };
    }
    if (event === 'subscription.disable' || event === 'subscription.not_renew') {
      return { eventId, provider, eventType: event, uid, email, action: 'cancel' };
    }
    return { eventId, provider, eventType: event || 'unknown', uid, email, action: 'ignore' };
  }

  // Standardized adapter format for Stripe/Flutterwave webhook bridging
  const eventId = typeof obj.id === 'string' ? obj.id : '';
  const eventType = typeof obj.type === 'string' ? obj.type : '';
  if (!eventId || !eventType) return null;

  const dataObj = (obj.data && typeof obj.data === 'object' ? obj.data : {}) as Record<string, unknown>;
  const uid = typeof dataObj.uid === 'string' ? dataObj.uid : undefined;
  const email = typeof dataObj.email === 'string' ? dataObj.email : undefined;

  if (eventType === 'subscription.activated' || eventType === 'invoice.paid') {
    const periodEnd = typeof dataObj.currentPeriodEndMs === 'number' ? dataObj.currentPeriodEndMs : null;
    return {
      eventId,
      provider,
      eventType,
      uid,
      email,
      action: 'activate',
      planCode: typeof dataObj.planCode === 'string' ? dataObj.planCode : null,
      providerCustomerId: typeof dataObj.customerId === 'string' ? dataObj.customerId : null,
      providerSubscriptionId: typeof dataObj.subscriptionId === 'string' ? dataObj.subscriptionId : null,
      currentPeriodEndMs: periodEnd,
    };
  }
  if (eventType === 'invoice.payment_failed') {
    return { eventId, provider, eventType, uid, email, action: 'past_due' };
  }
  if (eventType === 'subscription.cancelled') {
    return { eventId, provider, eventType, uid, email, action: 'cancel' };
  }
  if (eventType === 'subscription.expired') {
    return { eventId, provider, eventType, uid, email, action: 'expire' };
  }
  return { eventId, provider, eventType, uid, email, action: 'ignore' };
}
