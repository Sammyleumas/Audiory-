import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { fetchSubscriptionStatus } from '../services/api';
import type {
  BillingConfigInfo,
  PaymentTransactionItem,
  SubscriptionView,
} from '../types/audiory';

interface SubscriptionContextValue {
  subscription: SubscriptionView | null;
  transactions: PaymentTransactionItem[];
  billingConfig: BillingConfigInfo | null;
  loading: boolean;
  error: string;
  refreshSubscription: () => Promise<void>;
}

const SubscriptionContext = createContext<SubscriptionContextValue | null>(null);

export const SubscriptionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, authReady } = useAuth();
  const [subscription, setSubscription] = useState<SubscriptionView | null>(null);
  const [transactions, setTransactions] = useState<PaymentTransactionItem[]>([]);
  const [billingConfig, setBillingConfig] = useState<BillingConfigInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const refreshSubscription = useCallback(async () => {
    if (!user) {
      setSubscription(null);
      setTransactions([]);
      setBillingConfig(null);
      setError('');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await fetchSubscriptionStatus();
      setSubscription(data.subscription);
      setTransactions(data.transactions || []);
      setBillingConfig(data.billingConfig);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check subscription status.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authReady && user) {
      refreshSubscription();
    } else if (authReady && !user) {
      setSubscription(null);
      setTransactions([]);
      setBillingConfig(null);
      setError('');
    }
  }, [authReady, user, refreshSubscription]);

  // Re-verify server-side trial/subscription status when tab regains focus or connectivity returns
  useEffect(() => {
    if (!user) return;
    const onFocusOrOnline = () => {
      refreshSubscription().catch(() => undefined);
    };
    window.addEventListener('focus', onFocusOrOnline);
    window.addEventListener('online', onFocusOrOnline);
    return () => {
      window.removeEventListener('focus', onFocusOrOnline);
      window.removeEventListener('online', onFocusOrOnline);
    };
  }, [user, refreshSubscription]);

  return (
    <SubscriptionContext.Provider
      value={{
        subscription,
        transactions,
        billingConfig,
        loading,
        error,
        refreshSubscription,
      }}
    >
      {children}
    </SubscriptionContext.Provider>
  );
};

export function useSubscription(): SubscriptionContextValue {
  const ctx = useContext(SubscriptionContext);
  if (!ctx) throw new Error('useSubscription must be used inside SubscriptionProvider');
  return ctx;
}
