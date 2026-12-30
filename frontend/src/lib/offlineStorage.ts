import type { Account, Category, DashboardSummary, User, Wallet } from '@/types';

export interface OfflineQueueEntry {
  id: string; // Idempotency-Key (UUID)
  userId: number;
  accountId: number;
  type: 'income' | 'expense';
  amount: number;
  currency: string;
  exchange_rate: number;
  category_id: number | null;
  wallet_id: number | null;
  description: string | null;
  occurred_at: string; // YYYY-MM-DD
  createdAt: string; // ISO string for ordering
  status: 'pending' | 'syncing' | 'failed';
  errorMessage: string | null;
  attempts: number;
}

export interface AuthSnapshot {
  user: User;
  accounts: Account[];
  savedAt: string;
}

export interface AccountMetaSnapshot {
  wallets: Wallet[];
  categories: Category[];
  savedAt: string;
}

export interface DashboardSnapshot {
  summary: DashboardSummary;
  savedAt: string;
}

export interface OfflineStore {
  getSnapshot<T>(key: string): Promise<T | null>;
  setSnapshot<T>(key: string, value: T): Promise<void>;
  deleteSnapshot(key: string): Promise<void>;
  listQueue(userId: number): Promise<OfflineQueueEntry[]>;
  putQueueEntry(entry: OfflineQueueEntry): Promise<void>;
  deleteQueueEntry(id: string, userId: number): Promise<void>;
  countAllQueue(): Promise<number>;
}

const DB_NAME = 'takakotha-offline';
const DB_VERSION = 1;
const SNAPSHOTS_STORE = 'snapshots';
const QUEUE_STORE = 'queue';

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SNAPSHOTS_STORE)) {
        db.createObjectStore(SNAPSHOTS_STORE);
      }
      if (!db.objectStoreNames.contains(QUEUE_STORE)) {
        const store = db.createObjectStore(QUEUE_STORE, { keyPath: 'id' });
        store.createIndex('userId', 'userId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function sortQueueEntries(entries: OfflineQueueEntry[]): OfflineQueueEntry[] {
  return [...entries].sort((a, b) => {
    const cmp = a.createdAt.localeCompare(b.createdAt);
    if (cmp !== 0) return cmp;
    return a.id.localeCompare(b.id);
  });
}

export class MemoryOfflineStore implements OfflineStore {
  private snapshots = new Map<string, unknown>();
  private queue = new Map<string, OfflineQueueEntry>();

  async getSnapshot<T>(key: string): Promise<T | null> {
    return (this.snapshots.get(key) as T | undefined) ?? null;
  }

  async setSnapshot<T>(key: string, value: T): Promise<void> {
    this.snapshots.set(key, value);
  }

  async deleteSnapshot(key: string): Promise<void> {
    this.snapshots.delete(key);
  }

  async listQueue(userId: number): Promise<OfflineQueueEntry[]> {
    const rows: OfflineQueueEntry[] = [];
    for (const entry of this.queue.values()) {
      if (entry.userId === userId) {
        rows.push({ ...entry });
      }
    }
    return sortQueueEntries(rows);
  }

  async putQueueEntry(entry: OfflineQueueEntry): Promise<void> {
    this.queue.set(entry.id, { ...entry });
  }

  async deleteQueueEntry(id: string, userId: number): Promise<void> {
    const existing = this.queue.get(id);
    if (existing && existing.userId === userId) {
      this.queue.delete(id);
    }
  }

  async countAllQueue(): Promise<number> {
    return this.queue.size;
  }
}

class IndexedDbOfflineStore implements OfflineStore {
  private fallback = new MemoryOfflineStore();
  private dbPromise: Promise<IDBDatabase> | null = null;

  private getDb(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = openDb();
    }
    return this.dbPromise;
  }

  async getSnapshot<T>(key: string): Promise<T | null> {
    if (!hasIndexedDb()) return this.fallback.getSnapshot<T>(key);
    try {
      const db = await this.getDb();
      const tx = db.transaction(SNAPSHOTS_STORE, 'readonly');
      const result = await txPromise(tx.objectStore(SNAPSHOTS_STORE).get(key));
      return (result as T | undefined) ?? null;
    } catch {
      return this.fallback.getSnapshot<T>(key);
    }
  }

  async setSnapshot<T>(key: string, value: T): Promise<void> {
    if (!hasIndexedDb()) return this.fallback.setSnapshot(key, value);
    try {
      const db = await this.getDb();
      const tx = db.transaction(SNAPSHOTS_STORE, 'readwrite');
      await txPromise(tx.objectStore(SNAPSHOTS_STORE).put(value, key));
    } catch {
      await this.fallback.setSnapshot(key, value);
    }
  }

  async deleteSnapshot(key: string): Promise<void> {
    if (!hasIndexedDb()) return this.fallback.deleteSnapshot(key);
    try {
      const db = await this.getDb();
      const tx = db.transaction(SNAPSHOTS_STORE, 'readwrite');
      await txPromise(tx.objectStore(SNAPSHOTS_STORE).delete(key));
    } catch {
      await this.fallback.deleteSnapshot(key);
    }
  }

  async listQueue(userId: number): Promise<OfflineQueueEntry[]> {
    if (!hasIndexedDb()) return this.fallback.listQueue(userId);
    try {
      const db = await this.getDb();
      const tx = db.transaction(QUEUE_STORE, 'readonly');
      const idx = tx.objectStore(QUEUE_STORE).index('userId');
      const rows = (await txPromise(idx.getAll(userId))) as OfflineQueueEntry[];
      return sortQueueEntries(rows ?? []);
    } catch {
      return this.fallback.listQueue(userId);
    }
  }

  async putQueueEntry(entry: OfflineQueueEntry): Promise<void> {
    if (!hasIndexedDb()) return this.fallback.putQueueEntry(entry);
    try {
      const db = await this.getDb();
      const tx = db.transaction(QUEUE_STORE, 'readwrite');
      await txPromise(tx.objectStore(QUEUE_STORE).put(entry));
    } catch {
      await this.fallback.putQueueEntry(entry);
    }
  }

  async deleteQueueEntry(id: string, userId: number): Promise<void> {
    if (!hasIndexedDb()) return this.fallback.deleteQueueEntry(id, userId);
    try {
      const db = await this.getDb();
      const tx = db.transaction(QUEUE_STORE, 'readwrite');
      const store = tx.objectStore(QUEUE_STORE);
      const existing = (await txPromise(store.get(id))) as OfflineQueueEntry | undefined;
      if (existing && existing.userId === userId) {
        await txPromise(store.delete(id));
      }
    } catch {
      await this.fallback.deleteQueueEntry(id, userId);
    }
  }

  async countAllQueue(): Promise<number> {
    if (!hasIndexedDb()) return this.fallback.countAllQueue();
    try {
      const db = await this.getDb();
      const tx = db.transaction(QUEUE_STORE, 'readonly');
      return await txPromise(tx.objectStore(QUEUE_STORE).count());
    } catch {
      return this.fallback.countAllQueue();
    }
  }
}

export const offlineStore: OfflineStore = new IndexedDbOfflineStore();

export const authSnapshotKey = () => 'auth';
export const accountMetaKey = (userId: number, accountId: number) => `meta:${userId}:${accountId}`;
export const dashboardSnapshotKey = (userId: number, accountId: number, scope: string, month: string) =>
  `dashboard:${userId}:${accountId}:${scope}:${month}`;
