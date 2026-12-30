import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, ApiError } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { MoneyText } from '@/components/MoneyText';
import { Button } from '@/components/ui';
import { formatDateDisplay } from '@/lib/format';

interface Row {
  id: number;
  type: 'income' | 'expense';
  amount: string;
  base_amount: string;
  occurred_at: string;
  description: string | null;
  category_name: string | null;
  wallet_name: string | null;
  usual?: string;
}

/** Entries the user has already confirmed as correct, remembered on this device. */
const DISMISSED_KEY = 'entry-check-ok';
const readDismissed = (): number[] => {
  try {
    return JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? '[]');
  } catch {
    return [];
  }
};

export function EntryCheck() {
  const { activeAccount, currencySymbol } = useAuth();
  const accountId = activeAccount?.id;
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();
  const [dismissed, setDismissed] = useState(readDismissed);
  const [removing, setRemoving] = useState<Row | null>(null);

  const check = useQuery({
    queryKey: ['entry-check', accountId],
    enabled: Boolean(accountId),
    staleTime: 0,
    queryFn: () => apiRequest<{ duplicates: Row[][]; large: Row[] }>(`/accounts/${accountId}/entry-check`),
  });

  const remove = useMutation({
    mutationFn: (id: number) => apiRequest(`/accounts/${accountId}/transactions/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setRemoving(null);
      pushToast('success', 'মুছে ফেলা হয়েছে');
      void queryClient.invalidateQueries();
    },
    onError: (e) => {
      setRemoving(null);
      pushToast('error', e instanceof ApiError ? e.message : 'মোছা যায়নি');
    },
  });

  const dismiss = (ids: number[]) => {
    const next = [...dismissed, ...ids].slice(-500);
    setDismissed(next);
    localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
  };

  // A group comes back if a new matching entry appears after it was confirmed.
  const duplicates = (check.data?.duplicates ?? []).filter((g) => g.some((r) => !dismissed.includes(r.id)));
  const large = (check.data?.large ?? []).filter((r) => !dismissed.includes(r.id));

  const line = (r: Row) => (
    <div key={r.id} className="flex items-center justify-between gap-3">
      <span>
        {formatDateDisplay(r.occurred_at)} • {r.description || r.category_name || (r.type === 'income' ? 'আয়' : 'ব্যয়')}
        {r.wallet_name && <> • {r.wallet_name}</>} •{' '}
        <b>
          <MoneyText amount={r.base_amount} symbol={currencySymbol} />
        </b>
      </span>
      <Button variant="ghost" size="sm" className="text-rose-600" onClick={() => setRemoving(r)}>
        মুছুন
      </Button>
    </div>
  );

  return (
    <div className="space-y-4">
      {check.isError && <p className="text-rose-600">যাচাই করা যায়নি।</p>}
      {check.data && duplicates.length === 0 && large.length === 0 && (
        <p className="text-slate-500">গত ৩০ দিনের হিসাবে সন্দেহজনক কিছু পাওয়া যায়নি।</p>
      )}
      {duplicates.map((group) => (
        <div key={group[0].id} className="space-y-1 rounded-xl border border-amber-300 dark:border-amber-700 p-3">
          <p className="font-medium">একই হিসাব একাধিকবার লেখা হয়েছে?</p>
          {group.map(line)}
          <Button variant="secondary" size="sm" onClick={() => dismiss(group.map((r) => r.id))}>
            ঠিক আছে, ভুল নয়
          </Button>
        </div>
      ))}
      {large.map((r) => (
        <div key={r.id} className="space-y-1 rounded-xl border border-amber-300 dark:border-amber-700 p-3">
          <p className="font-medium">
            {r.category_name} খাতে সাধারণের চেয়ে অনেক বেশি (সাধারণত{' '}
            <MoneyText amount={r.usual ?? 0} symbol={currencySymbol} />)
          </p>
          {line(r)}
          <Button variant="secondary" size="sm" onClick={() => dismiss([r.id])}>
            ঠিক আছে, ভুল নয়
          </Button>
        </div>
      ))}
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing.id)}
        loading={remove.isPending}
        title="হিসাবটি মুছবেন?"
        description="মুছে ফেললে ওয়ালেটের ব্যালেন্সও ঠিক হয়ে যাবে।"
        confirmLabel="মুছুন"
      />
    </div>
  );
}
