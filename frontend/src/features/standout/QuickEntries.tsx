import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, ApiError, makeIdempotencyKey } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import { MoneyText } from '@/components/MoneyText';
import { Button } from '@/components/ui';
import { todayIsoDate } from '@/lib/format';

interface QuickEntry {
  amount: string;
  category_id: number | null;
  category_name: string | null;
  wallet_id: number | null;
  wallet_name: string | null;
  description: string | null;
}

export function QuickEntries() {
  const { activeAccount, currencySymbol } = useAuth();
  const accountId = activeAccount?.id;
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();
  const [added, setAdded] = useState<{ id: number; accountId: number; label: string } | null>(null);

  const list = useQuery({
    queryKey: ['quick-entries', accountId],
    enabled: Boolean(accountId),
    queryFn: () => apiRequest<{ data: QuickEntry[] }>(`/accounts/${accountId}/quick-entries`),
  });

  const label = (e: QuickEntry) => e.description || e.category_name || 'খরচ';
  const failed = (e: unknown) => pushToast('error', e instanceof ApiError ? e.message : 'কাজটি করা যায়নি');

  const add = useMutation({
    mutationFn: (e: QuickEntry) =>
      apiRequest<{ data: { id: number } }>(`/accounts/${accountId}/transactions`, {
        method: 'POST',
        idempotencyKey: makeIdempotencyKey(),
        body: {
          type: 'expense',
          amount: Number(e.amount),
          category_id: e.category_id,
          wallet_id: e.wallet_id,
          description: e.description,
          occurred_at: todayIsoDate(),
        },
      }),
    onSuccess: (res, e) => {
      setAdded({ id: res.data.id, accountId: accountId!, label: label(e) });
      pushToast('success', 'যোগ হয়েছে');
      void queryClient.invalidateQueries();
    },
    onError: failed,
  });

  const undo = useMutation({
    mutationFn: (id: number) => apiRequest(`/accounts/${accountId}/transactions/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setAdded(null);
      pushToast('success', 'ফেরত নেওয়া হয়েছে');
      void queryClient.invalidateQueries();
    },
    onError: failed,
  });

  const entries = list.data?.data ?? [];

  return (
    <div className="space-y-3">
      {list.isError && <p className="text-sm text-rose-600">তালিকা আনা যায়নি।</p>}
      {list.data && entries.length === 0 && (
        <p className="text-sm text-slate-500">একই খরচ দুইবার লিখলে সেটি এখানে দেখা যাবে।</p>
      )}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {entries.map((e) => (
          <Button
            key={`${e.amount}-${e.category_id}-${e.wallet_id}-${e.description}`}
            variant="secondary"
            className="flex-col gap-0.5 py-3"
            disabled={add.isPending}
            onClick={() => add.mutate(e)}
          >
            <span>{label(e)}</span>
            <span className="font-bold">
              <MoneyText amount={e.amount} symbol={currencySymbol} />
            </span>
            {e.wallet_name && <span className="text-xs text-slate-500">{e.wallet_name}</span>}
          </Button>
        ))}
      </div>
      {added && added.accountId === accountId && (
        <div className="flex items-center justify-between gap-3 text-sm text-slate-600 dark:text-slate-300">
          <span>“{added.label}” আজকের হিসাবে যোগ হয়েছে।</span>
          <Button variant="ghost" size="sm" disabled={undo.isPending} onClick={() => undo.mutate(added.id)}>
            ফেরত নিন
          </Button>
        </div>
      )}
    </div>
  );
}
