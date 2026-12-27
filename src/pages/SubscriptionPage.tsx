import React, { useState } from 'react';
import {
  CreditCard,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  RefreshCw,
  Loader2,
  Receipt,
  Calendar,
} from 'lucide-react';
import { useSubscription } from '../contexts/SubscriptionContext';
import { cancelActiveSubscription, requestBillingCheckout } from '../services/api';

const STATUS_LABELS: Record<string, { label: string; className: string }> = {
  trial: {
    label: '7-day free trial',
    className: 'bg-[#FBE9E5] dark:bg-[#35221E] text-[#B8432E] dark:text-[#F59A88]',
  },
  active: {
    label: 'Active subscription',
    className: 'bg-[#EBF5EE] dark:bg-[#1E3326] text-[#225836] dark:text-[#9BE2B5]',
  },
  trial_expired: {
    label: 'Trial expired',
    className: 'bg-[#FBE9E5] dark:bg-[#3A221E] text-[#9A3323] dark:text-[#F7A394]',
  },
  cancelled: {
    label: 'Cancelled',
    className: 'bg-[#F3ECE3] dark:bg-[#2A2520] text-[#6F675E] dark:text-[#B9B0A6]',
  },
  past_due: {
    label: 'Payment past due',
    className: 'bg-[#FFF3E3] dark:bg-[#36281A] text-[#9E5B12] dark:text-[#F5C58B]',
  },
  expired: {
    label: 'Expired',
    className: 'bg-[#FBE9E5] dark:bg-[#3A221E] text-[#9A3323] dark:text-[#F7A394]',
  },
};

function formatExactRemaining(remainingMs: number): string {
  if (remainingMs <= 0) return 'Expired';
  const totalMinutes = Math.floor(remainingMs / (60 * 1000));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h remaining`;
  if (hours > 0) return `${hours}h ${mins}m remaining`;
  return `${Math.max(1, mins)}m remaining`;
}

export const SubscriptionPage: React.FC = () => {
  const { subscription, transactions, billingConfig, loading, error, refreshSubscription } =
    useSubscription();
  const [actionBusy, setActionBusy] = useState(false);
  const [actionNotice, setActionNotice] = useState('');
  const [actionError, setActionError] = useState('');

  const handleCheckout = async () => {
    setActionBusy(true);
    setActionNotice('');
    setActionError('');
    try {
      const res = await requestBillingCheckout();
      if (res.checkoutUrl && /^https?:\/\//i.test(res.checkoutUrl)) {
        window.location.assign(res.checkoutUrl);
      } else {
        setActionNotice('Checkout session initiated.');
      }
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Live payment checkout is not yet configured on this server.',
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleCancel = async () => {
    setActionBusy(true);
    setActionNotice('');
    setActionError('');
    try {
      await cancelActiveSubscription();
      await refreshSubscription();
      setActionNotice('Your subscription is marked to cancel at the end of the current period.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to cancel subscription.');
    } finally {
      setActionBusy(false);
    }
  };

  const statusMeta = subscription
    ? STATUS_LABELS[subscription.status] || STATUS_LABELS.trial_expired
    : null;

  const trialPctElapsed = subscription
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(
            ((subscription.serverNowMs - subscription.trialStartedAtMs) /
              (7 * 24 * 60 * 60 * 1000)) *
              100,
          ),
        ),
      )
    : 0;

  return (
    <div className="max-w-3xl mx-auto space-y-7 pb-10">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
            Subscription
          </h1>
          <p className="text-sm text-[#6F675E] dark:text-[#A89F95] mt-1">
            Server-verified 7-day free trial and billing status
          </p>
        </div>

        <button
          onClick={() => refreshSubscription()}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-[#1E1B18] text-xs font-semibold shadow-sm cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-[#FBE9E5] dark:bg-[#3A221E] text-[#9A3323] dark:text-[#F7A394] text-sm">
          {error}
        </div>
      )}

      {/* Current Plan & Trial Countdown Card */}
      <section className="bg-white dark:bg-[#1E1B18] rounded-[28px] p-6 sm:p-7 shadow-[0_10px_32px_-18px_rgba(30,27,24,0.16)] space-y-6">
        {loading && !subscription ? (
          <div className="flex items-center gap-3 py-6 text-sm text-[#6F675E]">
            <Loader2 className="w-4 h-4 animate-spin text-[#DC624C]" />
            Checking your server-verified subscription status...
          </div>
        ) : subscription ? (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1.5">
                <p className="text-xs font-medium uppercase tracking-[0.1em] text-[#6F675E] dark:text-[#A89F95]">
                  Current Access Status
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="font-display text-2xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
                    {subscription.status === 'active'
                      ? subscription.planCode || 'Active Plan'
                      : subscription.status === 'trial'
                      ? '7-Day Free Trial'
                      : 'Subscription Required'}
                  </h2>
                  {statusMeta && (
                    <span className={`px-3 py-1 rounded-full text-xs font-semibold ${statusMeta.className}`}>
                      {statusMeta.label}
                    </span>
                  )}
                </div>
              </div>

              {subscription.hasAccess ? (
                <CheckCircle2 className="w-7 h-7 text-[#2F7A4A] shrink-0" />
              ) : (
                <AlertTriangle className="w-7 h-7 text-[#DC624C] shrink-0" />
              )}
            </div>

            {/* Trial Approaching Expiry or Expired Alert */}
            {subscription.isTrialExpiringSoon && (
              <div className="p-4 rounded-2xl bg-[#FFF3E3] dark:bg-[#36281A] text-[#8F5210] dark:text-[#F5C58B] text-sm flex items-start gap-3">
                <Clock className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Your free trial ends soon</p>
                  <p className="text-xs mt-0.5 opacity-90">
                    Less than 48 hours remain before audiobook generation and full downloads pause until a subscription is activated.
                  </p>
                </div>
              </div>
            )}

            {subscription.status === 'trial_expired' && (
              <div className="p-4 rounded-2xl bg-[#FBE9E5] dark:bg-[#3A221E] text-[#9A3323] dark:text-[#F7A394] text-sm flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Your 7-day free trial has ended</p>
                  <p className="text-xs mt-0.5 opacity-90">
                    Your existing library stays safe and readable. Activate a paid subscription once billing is connected to generate new audiobooks or download full merged audio.
                  </p>
                </div>
              </div>
            )}

            {/* Exact 7-Day Trial Meter */}
            <div className="space-y-2.5 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#6F675E] dark:text-[#A89F95] font-medium">
                  {subscription.status === 'active'
                    ? 'Current billing period'
                    : 'Trial window (strictly 7 days from server start)'}
                </span>
                <span className="font-mono font-semibold text-[#1E1B18] dark:text-[#F5F0EA] tabular-nums">
                  {formatExactRemaining(subscription.remainingMs)}
                </span>
              </div>

              {subscription.status === 'trial' || subscription.status === 'trial_expired' ? (
                <div className="h-2.5 rounded-full bg-[#EFE7DC] dark:bg-[#2F2A24] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      subscription.status === 'trial_expired'
                        ? 'bg-[#B43726]'
                        : subscription.isTrialExpiringSoon
                        ? 'bg-[#D9822B]'
                        : 'bg-[#DC624C]'
                    }`}
                    style={{ width: `${trialPctElapsed}%` }}
                  />
                </div>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div className="p-3.5 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C]">
                  <p className="text-[11px] text-[#6F675E] dark:text-[#A89F95] inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#DC624C]" />
                    Trial started (server UTC)
                  </p>
                  <p className="text-xs font-mono font-medium mt-1 tabular-nums">
                    {new Date(subscription.trialStartedAtMs).toUTCString()}
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C]">
                  <p className="text-[11px] text-[#6F675E] dark:text-[#A89F95] inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#DC624C]" />
                    {subscription.status === 'active' && subscription.currentPeriodEndMs
                      ? 'Current period ends'
                      : 'Trial expires (server UTC)'}
                  </p>
                  <p className="text-xs font-mono font-medium mt-1 tabular-nums">
                    {new Date(
                      subscription.status === 'active' && subscription.currentPeriodEndMs
                        ? subscription.currentPeriodEndMs
                        : subscription.trialExpiresAtMs,
                    ).toUTCString()}
                  </p>
                </div>
              </div>
            </div>

            {/* Safeguard note */}
            <div className="pt-4 border-t border-[#EFE7DC] dark:border-[#2A2520] flex items-start gap-2.5 text-xs text-[#6F675E] dark:text-[#A89F95]">
              <ShieldCheck className="w-4 h-4 text-[#DC624C] shrink-0 mt-0.5" />
              <span>
                Trial dates are issued and verified solely on the server. Logging out, switching devices, reinstalling the app, or re-registering with the same email will not reset your 7-day trial.
              </span>
            </div>
          </>
        ) : (
          <p className="text-sm text-[#6F675E]">Subscription details are currently unavailable.</p>
        )}
      </section>

      {/* Billing & Provider Status Card */}
      <section className="bg-white dark:bg-[#1E1B18] rounded-[28px] p-6 sm:p-7 shadow-[0_10px_32px_-18px_rgba(30,27,24,0.16)] space-y-4">
        <div className="flex items-center gap-2.5 text-base font-semibold">
          <CreditCard className="w-4 h-4 text-[#DC624C]" />
          Billing & Plans
        </div>

        <p className="text-sm text-[#6F675E] dark:text-[#A89F95] leading-relaxed">
          {billingConfig?.message ||
            'Connect a payment provider (such as Paystack, Flutterwave, or Stripe) in your server environment to enable live subscription plans and verified webhook activations.'}
        </p>

        {!billingConfig?.checkoutAvailable && (
          <div className="p-4 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] text-xs text-[#4A443E] dark:text-[#CFC6BC] space-y-1">
            <p className="font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
              Payment checkout is not yet enabled
            </p>
            <p>
              No subscription prices or payment cards are stored inside Audiory. Once your real payment provider keys and webhook secret are configured server-side, verified checkout will activate automatically here.
            </p>
          </div>
        )}

        {actionError && (
          <div className="p-3.5 rounded-2xl bg-[#FBE9E5] dark:bg-[#3A221E] text-[#9A3323] dark:text-[#F7A394] text-xs">
            {actionError}
          </div>
        )}

        {actionNotice && (
          <div className="p-3.5 rounded-2xl bg-[#EBF5EE] dark:bg-[#1E3326] text-[#225836] dark:text-[#9BE2B5] text-xs">
            {actionNotice}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          {subscription?.status === 'active' && !subscription.cancelAtPeriodEnd ? (
            <button
              onClick={handleCancel}
              disabled={actionBusy}
              className="px-5 py-3 rounded-2xl bg-[#F3ECE3] dark:bg-[#2A2520] text-[#1E1B18] dark:text-[#F5F0EA] text-xs font-semibold hover:opacity-90 cursor-pointer disabled:opacity-60"
            >
              {actionBusy ? 'Processing...' : 'Cancel at period end'}
            </button>
          ) : (
            <button
              onClick={handleCheckout}
              disabled={actionBusy}
              className="px-6 py-3 rounded-2xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {actionBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />}
              {billingConfig?.checkoutAvailable ? 'Continue to secure checkout' : 'Check billing setup'}
            </button>
          )}
        </div>
      </section>

      {/* Billing History (real webhook-verified records only) */}
      <section className="bg-white dark:bg-[#1E1B18] rounded-[28px] p-6 sm:p-7 shadow-[0_10px_32px_-18px_rgba(30,27,24,0.16)] space-y-4">
        <div className="flex items-center gap-2.5 text-base font-semibold">
          <Receipt className="w-4 h-4 text-[#DC624C]" />
          Payment History
        </div>

        {transactions.length === 0 ? (
          <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">
            No verified payment transactions have been recorded for your account yet.
          </p>
        ) : (
          <div className="divide-y divide-[#EFE7DC] dark:divide-[#2A2520]">
            {transactions.map((txn) => (
              <div key={txn.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium capitalize truncate">
                    {txn.provider} · {txn.status}
                  </p>
                  <p className="text-xs text-[#6F675E] dark:text-[#A89F95] font-mono truncate">
                    Ref: {txn.providerReference}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono font-semibold tabular-nums">
                    {txn.currency} {(txn.amountMinor / 100).toFixed(2)}
                  </p>
                  <p className="text-[11px] text-[#8E857B] tabular-nums">
                    {new Date(txn.createdAtMs).toLocaleDateString()}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
