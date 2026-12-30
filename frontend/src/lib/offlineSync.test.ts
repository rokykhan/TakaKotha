import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { MemoryOfflineStore, type OfflineQueueEntry } from '@/lib/offlineStorage';
import { flushOfflineQueue, isNetworkError } from '@/lib/offlineSync';

function makeEntry(overrides: Partial<OfflineQueueEntry> = {}): OfflineQueueEntry {
  return {
    id: overrides.id ?? 'key-1',
    userId: overrides.userId ?? 10,
    accountId: overrides.accountId ?? 100,
    type: overrides.type ?? 'expense',
    amount: overrides.amount ?? 250,
    currency: overrides.currency ?? 'BDT',
    exchange_rate: overrides.exchange_rate ?? 1,
    category_id: overrides.category_id ?? null,
    wallet_id: overrides.wallet_id ?? null,
    description: overrides.description ?? 'বাজার',
    occurred_at: overrides.occurred_at ?? '2026-12-30',
    createdAt: overrides.createdAt ?? '2026-12-30T01:00:00.000Z',
    status: overrides.status ?? 'pending',
    errorMessage: overrides.errorMessage ?? null,
    attempts: overrides.attempts ?? 0,
  };
}

describe('offlineSync', () => {
  it('detects network errors without confusing validation errors', () => {
    expect(isNetworkError(new TypeError('Failed to fetch'))).toBe(true);
    expect(isNetworkError(new ApiError('offline', 0))).toBe(true);
    expect(isNetworkError(new ApiError('bad gateway', 502))).toBe(true);
    expect(isNetworkError(new ApiError('invalid', 422))).toBe(false);
    expect(isNetworkError(new ApiError('unauthorized', 401))).toBe(false);
  });

  it('sends entries in createdAt order with original idempotency keys', async () => {
    const store = new MemoryOfflineStore();
    await store.putQueueEntry(makeEntry({ id: 'k-2', createdAt: '2026-12-30T02:00:00.000Z', amount: 200 }));
    await store.putQueueEntry(makeEntry({ id: 'k-1', createdAt: '2026-12-30T01:00:00.000Z', amount: 100 }));

    const sent: string[] = [];
    const request = vi.fn(async (_path: string, opts: { idempotencyKey: string }) => {
      sent.push(opts.idempotencyKey);
      return {};
    });

    const result = await flushOfflineQueue({
      store,
      userId: 10,
      accountIds: [100],
      request,
    });

    expect(sent).toEqual(['k-1', 'k-2']);
    expect(result.syncedCount).toBe(2);
    expect(result.failedCount).toBe(0);
    expect(result.stopReason).toBeNull();
    expect(await store.listQueue(10)).toEqual([]);
  });

  it('never sends another user queued entries', async () => {
    const store = new MemoryOfflineStore();
    await store.putQueueEntry(makeEntry({ id: 'u1-key', userId: 1, accountId: 10 }));
    await store.putQueueEntry(makeEntry({ id: 'u2-key', userId: 2, accountId: 20 }));

    const request = vi.fn(async () => ({}));
    const result = await flushOfflineQueue({
      store,
      userId: 2,
      accountIds: [20],
      request,
    });

    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('/accounts/20/transactions', expect.objectContaining({ idempotencyKey: 'u2-key' }));
    expect(result.syncedCount).toBe(1);
    expect((await store.listQueue(1)).map((e) => e.id)).toEqual(['u1-key']);
    expect(await store.listQueue(2)).toEqual([]);
  });

  it('stops on network drop and keeps entry pending with same idempotency key', async () => {
    const store = new MemoryOfflineStore();
    await store.putQueueEntry(makeEntry({ id: 'k-1', createdAt: '2026-12-30T01:00:00.000Z' }));
    await store.putQueueEntry(makeEntry({ id: 'k-2', createdAt: '2026-12-30T02:00:00.000Z' }));

    let calls = 0;
    const request = vi.fn(async () => {
      calls++;
      if (calls === 2) throw new TypeError('Failed to fetch');
      return {};
    });

    const first = await flushOfflineQueue({ store, userId: 10, accountIds: [100], request });
    expect(first.syncedCount).toBe(1);
    expect(first.stopReason).toBe('offline');

    const remaining = await store.listQueue(10);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe('k-2');
    expect(remaining[0].status).toBe('pending');
  });

  it('stops without failing entries on 401 session expired or 423 pin lock', async () => {
    const store = new MemoryOfflineStore();
    await store.putQueueEntry(makeEntry({ id: 'k-1' }));

    const expired = await flushOfflineQueue({
      store,
      userId: 10,
      accountIds: [100],
      request: vi.fn(async () => {
        throw new ApiError('Unauthenticated', 401);
      }),
    });
    expect(expired.stopReason).toBe('auth_expired');
    expect((await store.listQueue(10))[0].status).toBe('pending');

    const locked = await flushOfflineQueue({
      store,
      userId: 10,
      accountIds: [100],
      request: vi.fn(async () => {
        throw new ApiError('PIN locked', 423);
      }),
    });
    expect(locked.stopReason).toBe('pin_locked');
    expect((await store.listQueue(10))[0].status).toBe('pending');
  });

  it('marks 422 refused entry as failed with reason and keeps syncing later entries', async () => {
    const store = new MemoryOfflineStore();
    await store.putQueueEntry(makeEntry({ id: 'bad', createdAt: '2026-12-30T01:00:00.000Z' }));
    await store.putQueueEntry(makeEntry({ id: 'good', createdAt: '2026-12-30T02:00:00.000Z' }));

    const request = vi.fn(async (_path: string, opts: { idempotencyKey: string }) => {
      if (opts.idempotencyKey === 'bad') {
        throw new ApiError('ওয়ালেট পাওয়া যায়নি', 422);
      }
      return {};
    });

    const result = await flushOfflineQueue({ store, userId: 10, accountIds: [100], request });
    expect(result.syncedCount).toBe(1);
    expect(result.failedCount).toBe(1);

    const remaining = await store.listQueue(10);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe('bad');
    expect(remaining[0].status).toBe('failed');
    expect(remaining[0].errorMessage).toBe('ওয়ালেট পাওয়া যায়নি');
  });

  it('marks entry failed if user lost access to its account', async () => {
    const store = new MemoryOfflineStore();
    await store.putQueueEntry(makeEntry({ id: 'lost-acc', accountId: 999 }));

    const request = vi.fn(async () => ({}));
    const result = await flushOfflineQueue({ store, userId: 10, accountIds: [100], request });
    expect(request).not.toHaveBeenCalled();
    expect(result.failedCount).toBe(1);
    expect((await store.listQueue(10))[0].status).toBe('failed');
  });

  it('reuses interrupted syncing entries on next run', async () => {
    const store = new MemoryOfflineStore();
    await store.putQueueEntry(makeEntry({ id: 'mid-flight', status: 'syncing' }));

    const request = vi.fn(async () => ({}));
    const result = await flushOfflineQueue({ store, userId: 10, accountIds: [100], request });
    expect(result.syncedCount).toBe(1);
    expect(request).toHaveBeenCalledWith('/accounts/100/transactions', expect.objectContaining({ idempotencyKey: 'mid-flight' }));
    expect(await store.listQueue(10)).toEqual([]);
  });
});
