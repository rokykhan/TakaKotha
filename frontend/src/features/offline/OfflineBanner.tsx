import React, { useState } from 'react';
import { WifiOff, RefreshCw, AlertTriangle, Trash2, Pencil, CheckCircle2, Clock } from 'lucide-react';
import { useOffline } from './OfflineProvider';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import type { OfflineQueueEntry } from '@/lib/offlineStorage';
import { formatDateDisplay, formatDigits, cn } from '@/lib/format';
import { MoneyText } from '@/components/MoneyText';
import { Modal } from '@/components/Modal';
import { Badge, Button, Field, Input, Select } from '@/components/ui';

export function OfflineBanner() {
  const {
    isOnline,
    isSyncing,
    entries,
    pendingCount,
    failedCount,
    lastStopReason,
    syncNow,
    updateEntry,
    deleteEntry,
  } = useOffline();
  const { isOfflineAuth, currencySymbol, refetchAuth } = useAuth();
  const locale = useUiStore((s) => s.locale);
  const numeralStyle = useUiStore((s) => s.numeralStyle);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<OfflineQueueEntry | null>(null);
  const [editType, setEditType] = useState<'income' | 'expense'>('expense');
  const [editAmount, setEditAmount] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editDate, setEditDate] = useState('');

  const showOffline = !isOnline || isOfflineAuth;
  const totalQueued = entries.length;

  if (!showOffline && totalQueued === 0 && lastStopReason !== 'auth_expired') {
    return null;
  }

  const startEdit = (entry: OfflineQueueEntry) => {
    setEditing(entry);
    setEditType(entry.type);
    setEditAmount(String(entry.amount));
    setEditDescription(entry.description || '');
    setEditDate(entry.occurred_at);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const num = Number(editAmount);
    if (!Number.isFinite(num) || num <= 0) return;
    await updateEntry(editing.id, {
      type: editType,
      amount: num,
      description: editDescription.trim() || null,
      occurred_at: editDate || editing.occurred_at,
      category_id: editing.category_id,
      wallet_id: editing.wallet_id,
    });
    setEditing(null);
    if (isOnline) {
      void syncNow();
    }
  };

  return (
    <>
      <div className="mb-4 space-y-2">
        {showOffline && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 text-sm text-amber-900 dark:text-amber-200">
            <div className="flex items-center gap-2 min-w-0">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>
                অফলাইন মোড — শুধু নতুন আয় ও ব্যয় যোগ করা যাবে। দেখানো ব্যালেন্স পুরনো হতে পারে।
              </span>
            </div>
            {isOnline && isOfflineAuth && (
              <Button size="sm" variant="secondary" onClick={() => void refetchAuth()}>
                আবার সংযোগ দিন
              </Button>
            )}
          </div>
        )}

        {totalQueued > 0 && (
          <div
            className={cn(
              'flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-sm',
              failedCount > 0
                ? 'border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200'
                : 'border-brand-200 dark:border-brand-800/70 bg-brand-50 dark:bg-brand-950/30 text-brand-900 dark:text-brand-200'
            )}
          >
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              {failedCount > 0 ? (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              ) : (
                <Clock className="h-4 w-4 shrink-0" />
              )}
              <span className="font-semibold">
                {pendingCount > 0
                  ? `${formatDigits(pendingCount, numeralStyle)}টি হিসাব পাঠানো বাকি`
                  : `${formatDigits(failedCount, numeralStyle)}টি হিসাব পাঠানো যায়নি`}
              </span>
              {pendingCount > 0 && failedCount > 0 && (
                <span className="text-xs opacity-90">
                  ({formatDigits(failedCount, numeralStyle)}টি ব্যর্থ)
                </span>
              )}
              {lastStopReason === 'auth_expired' && (
                <span className="text-xs opacity-90">• সেশনের মেয়াদ শেষ, আবার লগইন করুন</span>
              )}
              {lastStopReason === 'pin_locked' && (
                <span className="text-xs opacity-90">• পিন আনলক করলে পাঠানো হবে</span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => setModalOpen(true)}>
                তালিকা দেখুন
              </Button>
              {isOnline && !isOfflineAuth && pendingCount > 0 && (
                <Button size="sm" onClick={() => void syncNow()} disabled={isSyncing}>
                  <RefreshCw className={cn('h-3.5 w-3.5', isSyncing && 'animate-spin')} />
                  {isSyncing ? 'পাঠানো হচ্ছে...' : 'এখনই পাঠান'}
                </Button>
              )}
            </div>
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
        }}
        title="অফলাইন হিসাবের তালিকা"
        maxWidthClass="max-w-xl"
      >
        <div className="space-y-3">
          {entries.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center text-sm text-slate-500 gap-2">
              <CheckCircle2 className="h-8 w-8 text-emerald-500" />
              <p>সব হিসাব সার্ভারে পাঠানো হয়ে গেছে।</p>
            </div>
          ) : (
            <>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                ইন্টারনেট এলে হিসাবগুলো একে একে পাঠানো হবে। আপনি সাইন আউট করলেও এই হিসাবগুলো অন্য কারো অ্যাকাউন্টে পাঠানো হবে না।
              </p>

              <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
                {entries.map((entry) => {
                  const isEditingThis = editing?.id === entry.id;
                  return (
                    <div
                      key={entry.id}
                      className={cn(
                        'rounded-2xl border p-3.5 space-y-2',
                        entry.status === 'failed'
                          ? 'border-rose-200 dark:border-rose-800/70 bg-rose-50/60 dark:bg-rose-950/20'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40'
                      )}
                    >
                      {isEditingThis ? (
                        <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-3">
                          <div className="grid grid-cols-2 gap-2">
                            <Field label="ধরন">
                              <Select
                                value={editType}
                                onChange={(e) => setEditType(e.target.value as 'income' | 'expense')}
                              >
                                <option value="expense">ব্যয়</option>
                                <option value="income">আয়</option>
                              </Select>
                            </Field>
                            <Field label="টাকার পরিমাণ">
                              <Input
                                type="number"
                                step="any"
                                min="0.01"
                                required
                                value={editAmount}
                                onChange={(e) => setEditAmount(e.target.value)}
                              />
                            </Field>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <Field label="তারিখ">
                              <Input
                                type="date"
                                required
                                value={editDate}
                                onChange={(e) => setEditDate(e.target.value)}
                              />
                            </Field>
                            <Field label="বিবরণ">
                              <Input
                                value={editDescription}
                                onChange={(e) => setEditDescription(e.target.value)}
                                placeholder="বিবরণ (অপশনাল)"
                              />
                            </Field>
                          </div>
                          <div className="flex justify-end gap-2">
                            <Button type="button" size="sm" variant="secondary" onClick={() => setEditing(null)}>
                              বাতিল
                            </Button>
                            <Button type="submit" size="sm">
                              সংরক্ষণ ও আবার পাঠান
                            </Button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge tone={entry.type === 'income' ? 'emerald' : 'rose'}>
                                  {entry.type === 'income' ? 'আয়' : 'ব্যয়'}
                                </Badge>
                                <Badge tone={entry.status === 'failed' ? 'rose' : 'amber'}>
                                  {entry.status === 'syncing'
                                    ? 'পাঠানো হচ্ছে...'
                                    : entry.status === 'failed'
                                      ? 'ব্যর্থ'
                                      : 'অপেক্ষমাণ'}
                                </Badge>
                                <span className="text-xs text-slate-500">
                                  {formatDateDisplay(entry.occurred_at, locale)}
                                </span>
                              </div>
                              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                                {entry.description || (entry.type === 'income' ? 'আয়' : 'ব্যয়')}
                              </p>
                            </div>
                            <p
                              className={cn(
                                'text-base font-bold tabular-nums whitespace-nowrap',
                                entry.type === 'income'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              )}
                            >
                              <MoneyText amount={entry.amount} symbol={currencySymbol} />
                            </p>
                          </div>

                          {entry.errorMessage && (
                            <p className="text-xs font-medium text-rose-600 dark:text-rose-300">
                              কারণ: {entry.errorMessage}
                            </p>
                          )}

                          <div className="flex items-center justify-end gap-2 pt-1">
                            <Button size="sm" variant="secondary" onClick={() => startEdit(entry)}>
                              <Pencil className="h-3.5 w-3.5" />
                              ঠিক করুন
                            </Button>
                            <Button size="sm" variant="danger" onClick={() => void deleteEntry(entry.id)}>
                              <Trash2 className="h-3.5 w-3.5" />
                              মুছে ফেলুন
                            </Button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>

              {isOnline && !isOfflineAuth && pendingCount > 0 && (
                <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
                  <Button size="sm" onClick={() => void syncNow()} disabled={isSyncing}>
                    <RefreshCw className={cn('h-3.5 w-3.5', isSyncing && 'animate-spin')} />
                    {isSyncing ? 'পাঠানো হচ্ছে...' : 'সব পাঠান'}
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </Modal>
    </>
  );
}
