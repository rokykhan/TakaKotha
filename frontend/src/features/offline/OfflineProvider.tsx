import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiRequest, makeIdempotencyKey } from '@/lib/api';
import { offlineStore, type OfflineQueueEntry } from '@/lib/offlineStorage';
import { flushOfflineQueue, type SyncStopReason } from '@/lib/offlineSync';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import { formatDigits } from '@/lib/format';

export interface NewOfflineEntryInput {
  id?: string;
  accountId: number;
  type: 'income' | 'expense';
  amount: number;
  currency: string;
  exchange_rate: number;
  category_id: number | null;
  wallet_id: number | null;
  description: string | null;
  occurred_at: string;
}

export interface UpdateOfflineEntryPatch {
  type: 'income' | 'expense';
  amount: number;
  description: string | null;
  occurred_at: string;
  category_id: number | null;
  wallet_id: number | null;
}

interface OfflineContextValue {
  isOnline: boolean;
  isSyncing: boolean;
  entries: OfflineQueueEntry[];
  pendingCount: number;
  failedCount: number;
  lastStopReason: SyncStopReason;
  syncNow: () => Promise<void>;
  enqueueEntry: (input: NewOfflineEntryInput) => Promise<OfflineQueueEntry>;
  updateEntry: (id: string, patch: UpdateOfflineEntryPatch) => Promise<void>;
  retryEntry: (id: string) => Promise<void>;
  deleteEntry: (id: string) => Promise<void>;
  refreshEntries: () => Promise<void>;
}

const OfflineContext = createContext<OfflineContextValue | null>(null);

export function OfflineProvider({ children }: { children: React.ReactNode }) {
  const { user, accounts, isOfflineAuth } = useAuth();
  const queryClient = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);
  const numeralStyle = useUiStore((s) => s.numeralStyle);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [entries, setEntries] = useState<OfflineQueueEntry[]>([]);
  const [lastStopReason, setLastStopReason] = useState<SyncStopReason>(null);
  const syncingRef = useRef(false);

  const userId = user?.id ?? null;
  const isPinLocked = Boolean(user?.pin_enabled && !user?.pin_verified);
  const accountIdsRef = useRef<number[]>([]);
  accountIdsRef.current = accounts.map((a) => a.id);

  const refreshEntries = useCallback(async () => {
    if (userId === null) {
      setEntries([]);
      return;
    }
    const rows = await offlineStore.listQueue(userId);
    setEntries(rows);
  }, [userId]);

  useEffect(() => {
    void refreshEntries();
  }, [refreshEntries]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const syncNow = useCallback(async () => {
    if (syncingRef.current || userId === null || isPinLocked) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setLastStopReason('offline');
      return;
    }

    syncingRef.current = true;
    setIsSyncing(true);
    try {
      const result = await flushOfflineQueue({
        store: offlineStore,
        userId,
        accountIds: accountIdsRef.current,
        request: (path, opts) => apiRequest(path, opts),
        onEntryChange: () => refreshEntries(),
      });

      setLastStopReason(result.stopReason);

      if (result.syncedCount > 0) {
        pushToast(
          'success',
          `${formatDigits(result.syncedCount, numeralStyle)}টি অফলাইন হিসাব পাঠানো হয়েছে`
        );
        for (const accId of result.syncedAccountIds) {
          void queryClient.invalidateQueries({ queryKey: ['dashboard', accId] });
          void queryClient.invalidateQueries({ queryKey: ['wallets', accId] });
          void queryClient.invalidateQueries({ queryKey: ['budgets', accId] });
          void queryClient.invalidateQueries({ queryKey: ['transactions-analytics', accId] });
        }
      }

      if (result.failedCount > 0) {
        pushToast(
          'error',
          `${formatDigits(result.failedCount, numeralStyle)}টি অফলাইন হিসাব গ্রহণ করা হয়নি — তালিকা দেখুন`
        );
      }

      if (result.stopReason === 'auth_expired') {
        void queryClient.invalidateQueries({ queryKey: ['me'] });
      } else if (result.stopReason === 'pin_locked') {
        void queryClient.invalidateQueries({ queryKey: ['me'] });
      }
    } finally {
      syncingRef.current = false;
      setIsSyncing(false);
      await refreshEntries();
    }
  }, [userId, isPinLocked, refreshEntries, pushToast, numeralStyle, queryClient]);

  // Auto-flush when coming online, signing in, or unlocking PIN with a live session
  useEffect(() => {
    if (!isOnline || userId === null || isPinLocked || isOfflineAuth) return;
    void (async () => {
      const rows = await offlineStore.listQueue(userId);
      const hasPending = rows.some((e) => e.status === 'pending' || e.status === 'syncing');
      if (hasPending) {
        await syncNow();
      }
    })();
  }, [isOnline, userId, isPinLocked, isOfflineAuth, syncNow]);

  const enqueueEntry = useCallback(
    async (input: NewOfflineEntryInput): Promise<OfflineQueueEntry> => {
      if (userId === null) {
        throw new Error('User not signed in');
      }
      const entry: OfflineQueueEntry = {
        id: input.id || makeIdempotencyKey(),
        userId,
        accountId: input.accountId,
        type: input.type,
        amount: input.amount,
        currency: input.currency,
        exchange_rate: input.exchange_rate,
        category_id: input.category_id,
        wallet_id: input.wallet_id,
        description: input.description,
        occurred_at: input.occurred_at,
        createdAt: new Date().toISOString(),
        status: 'pending',
        errorMessage: null,
        attempts: 0,
      };
      await offlineStore.putQueueEntry(entry);
      await refreshEntries();
      return entry;
    },
    [userId, refreshEntries]
  );

  const updateEntry = useCallback(
    async (id: string, patch: UpdateOfflineEntryPatch) => {
      if (userId === null) return;
      const rows = await offlineStore.listQueue(userId);
      const existing = rows.find((e) => e.id === id);
      if (!existing) return;
      await offlineStore.putQueueEntry({
        ...existing,
        ...patch,
        status: 'pending',
        errorMessage: null,
      });
      await refreshEntries();
    },
    [userId, refreshEntries]
  );

  const retryEntry = useCallback(
    async (id: string) => {
      if (userId === null) return;
      const rows = await offlineStore.listQueue(userId);
      const existing = rows.find((e) => e.id === id);
      if (!existing) return;
      await offlineStore.putQueueEntry({
        ...existing,
        status: 'pending',
        errorMessage: null,
      });
      await refreshEntries();
      void syncNow();
    },
    [userId, refreshEntries, syncNow]
  );

  const deleteEntry = useCallback(
    async (id: string) => {
      if (userId === null) return;
      await offlineStore.deleteQueueEntry(id, userId);
      await refreshEntries();
    },
    [userId, refreshEntries]
  );

  const pendingCount = entries.filter((e) => e.status === 'pending' || e.status === 'syncing').length;
  const failedCount = entries.filter((e) => e.status === 'failed').length;

  return (
    <OfflineContext.Provider
      value={{
        isOnline,
        isSyncing,
        entries,
        pendingCount,
        failedCount,
        lastStopReason,
        syncNow,
        enqueueEntry,
        updateEntry,
        retryEntry,
        deleteEntry,
        refreshEntries,
      }}
    >
      {children}
    </OfflineContext.Provider>
  );
}

export function useOffline() {
  const ctx = useContext(OfflineContext);
  if (!ctx) throw new Error('useOffline must be used inside OfflineProvider');
  return ctx;
}
