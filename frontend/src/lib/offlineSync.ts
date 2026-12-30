import { ApiError } from '@/lib/api';
import type { OfflineQueueEntry, OfflineStore } from '@/lib/offlineStorage';

export type SyncStopReason = 'offline' | 'auth_expired' | 'pin_locked' | null;

export interface SyncResult {
  syncedCount: number;
  failedCount: number;
  stopReason: SyncStopReason;
  syncedAccountIds: number[];
}

export type QueueRequestFn = (
  path: string,
  options: { method: 'POST'; body: Record<string, unknown>; idempotencyKey: string }
) => Promise<unknown>;

export function isNetworkError(err: unknown): boolean {
  if (err instanceof ApiError) {
    return err.status === 0 || err.status === 502 || err.status === 503 || err.status === 504;
  }
  if (err instanceof TypeError) {
    return true;
  }
  if (err instanceof DOMException && err.name === 'AbortError') {
    return true;
  }
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = String((err as { message: unknown }).message).toLowerCase();
    return msg.includes('failed to fetch') || msg.includes('network') || msg.includes('load failed');
  }
  return false;
}

export async function flushOfflineQueue(params: {
  store: OfflineStore;
  userId: number;
  accountIds: number[];
  request: QueueRequestFn;
  onEntryChange?: () => void | Promise<void>;
}): Promise<SyncResult> {
  const { store, userId, accountIds, request, onEntryChange } = params;
  const allowedAccounts = new Set(accountIds);
  const allEntries = await store.listQueue(userId);

  let syncedCount = 0;
  let failedCount = 0;
  let stopReason: SyncStopReason = null;
  const syncedAccounts = new Set<number>();

  for (const entry of allEntries) {
    // Only send queued entries that strictly belong to the signed-in user
    if (entry.userId !== userId) continue;
    // Skip entries that already failed until the user fixes or retries them
    if (entry.status === 'failed') continue;

    if (!allowedAccounts.has(entry.accountId)) {
      const refused: OfflineQueueEntry = {
        ...entry,
        status: 'failed',
        attempts: entry.attempts + 1,
        errorMessage: 'এই অ্যাকাউন্টে আপনার অ্যাক্সেস নেই।',
      };
      await store.putQueueEntry(refused);
      failedCount++;
      await onEntryChange?.();
      continue;
    }

    await store.putQueueEntry({ ...entry, status: 'syncing', errorMessage: null });
    await onEntryChange?.();

    try {
      await request(`/accounts/${entry.accountId}/transactions`, {
        method: 'POST',
        idempotencyKey: entry.id,
        body: {
          type: entry.type,
          amount: entry.amount,
          currency: entry.currency,
          exchange_rate: entry.exchange_rate,
          category_id: entry.category_id,
          wallet_id: entry.wallet_id,
          description: entry.description,
          occurred_at: entry.occurred_at,
        },
      });

      await store.deleteQueueEntry(entry.id, userId);
      syncedCount++;
      syncedAccounts.add(entry.accountId);
      await onEntryChange?.();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await store.putQueueEntry({ ...entry, status: 'pending' });
        stopReason = 'auth_expired';
        await onEntryChange?.();
        break;
      }

      if (err instanceof ApiError && err.status === 423) {
        await store.putQueueEntry({ ...entry, status: 'pending' });
        stopReason = 'pin_locked';
        await onEntryChange?.();
        break;
      }

      if (isNetworkError(err) || (err instanceof ApiError && err.status >= 500)) {
        // Keep exact same idempotency key (`entry.id`) so retry never duplicates
        await store.putQueueEntry({ ...entry, status: 'pending' });
        stopReason = 'offline';
        await onEntryChange?.();
        break;
      }

      // Server refused this specific entry (4xx validation / authorization)
      const message = err instanceof ApiError ? err.message : 'সার্ভার এই হিসাবটি গ্রহণ করেনি।';
      await store.putQueueEntry({
        ...entry,
        status: 'failed',
        attempts: entry.attempts + 1,
        errorMessage: message,
      });
      failedCount++;
      await onEntryChange?.();
    }
  }

  return {
    syncedCount,
    failedCount,
    stopReason,
    syncedAccountIds: Array.from(syncedAccounts),
  };
}
