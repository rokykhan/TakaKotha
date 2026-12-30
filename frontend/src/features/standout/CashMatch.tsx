import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, ApiError, makeIdempotencyKey } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { MoneyText } from '@/components/MoneyText';
import { Button, Field, Select } from '@/components/ui';
import { cashGap } from '@/lib/cashCount';
import { todayIsoDate } from '@/lib/format';
import type { Transaction, Wallet } from '@/types';

/** End of day: compares the counted cash with a cash wallet and records the difference. */
export function CashMatch({ counted }: { counted: number }) {
  const { activeAccount, currencySymbol } = useAuth();
  const accountId = activeAccount?.id;
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();
  const [chosen, setChosen] = useState('');
  const [confirming, setConfirming] = useState(false);

  const wallets = useQuery({
    queryKey: ['wallets', accountId],
    enabled: Boolean(accountId),
    staleTime: 0,
    queryFn: () => apiRequest<{ data: Wallet[] }>(`/accounts/${accountId}/wallets`),
  });
  const cash = (wallets.data?.data ?? []).filter(
    (w) => w.type === 'cash' && !w.is_archived && w.currency === activeAccount?.base_currency
  );
  const wallet = cash.find((w) => String(w.id) === chosen) ?? cash[0];

  const today = useQuery({
    queryKey: ['cash-today', accountId, wallet?.id],
    enabled: Boolean(accountId && wallet),
    staleTime: 0,
    queryFn: () =>
      apiRequest<{ transactions: { data: Transaction[] } }>(
        `/accounts/${accountId}/dashboard?scope=today&wallet_id=${wallet!.id}`
      ),
  });

  const gap = wallet ? cashGap(counted, wallet.current_balance) : 0;

  const adjust = useMutation({
    mutationFn: () =>
      apiRequest(`/accounts/${accountId}/transactions`, {
        method: 'POST',
        idempotencyKey: makeIdempotencyKey(),
        body: {
          type: gap > 0 ? 'income' : 'expense',
          amount: Math.abs(gap),
          wallet_id: wallet!.id,
          occurred_at: todayIsoDate(),
          description: 'ক্যাশ মেলানোর সমন্বয়',
        },
      }),
    onSuccess: async () => {
      // Wait for the new balance, so the same gap cannot be recorded twice.
      await queryClient.invalidateQueries();
      setConfirming(false);
      pushToast('success', 'সমন্বয় যোগ হয়েছে');
    },
    onError: (e) => {
      setConfirming(false);
      pushToast('error', e instanceof ApiError ? e.message : 'যোগ করা যায়নি');
    },
  });

  if (!wallets.data) return null;
  if (!wallet) {
    return (
      <p className="text-sm text-slate-500">
        মেলাতে হলে একটি <Link to="/wallets" className="underline">ক্যাশ ওয়ালেট</Link> লাগবে।
      </p>
    );
  }

  const rows = today.data?.transactions.data ?? [];
  const amount = <MoneyText amount={Math.abs(gap)} symbol={currencySymbol} />;

  return (
    <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-3 text-sm text-slate-700 dark:text-slate-200">
      <h3 className="font-semibold text-slate-900 dark:text-slate-100">ক্যাশ মেলান</h3>
      {cash.length > 1 && (
        <Field label="ক্যাশ ওয়ালেট">
          <Select value={String(wallet.id)} onChange={(e) => setChosen(e.target.value)}>
            {cash.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </Select>
        </Field>
      )}
      <p>
        হিসাবে থাকার কথা: <b><MoneyText amount={wallet.current_balance} symbol={currencySymbol} /></b>
      </p>
      <p className={gap === 0 ? 'text-emerald-600 font-semibold' : 'text-rose-600 font-semibold'}>
        {gap === 0 ? 'হিসাব মিলে গেছে।' : gap > 0 ? <>{amount} বেশি আছে।</> : <>{amount} কম আছে।</>}
      </p>
      {gap !== 0 && (
        <>
          <div className="space-y-1">
            <p className="text-slate-500">আগে দেখুন, আজকের কোনো লেনদেন বাদ পড়েছে বা ভুল হয়েছে কিনা:</p>
            {rows.length === 0 && <p>আজ এই ওয়ালেটে কোনো আয়-ব্যয় লেখা হয়নি।</p>}
            {rows.map((r) => (
              <p key={r.id} className="flex justify-between gap-3">
                <span>{r.type === 'income' ? 'আয়' : 'ব্যয়'} • {r.description || r.category?.name || '—'}</span>
                <MoneyText amount={r.amount} symbol={currencySymbol} />
              </p>
            ))}
          </div>
          <Button variant="secondary" onClick={() => setConfirming(true)}>
            {amount} সমন্বয় করুন
          </Button>
        </>
      )}
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={() => adjust.mutate()}
        loading={adjust.isPending}
        danger={false}
        title="সমন্বয় যোগ করবেন?"
        description={`পার্থক্যটি আজকের ${gap > 0 ? 'আয়' : 'ব্যয়'} হিসেবে "${wallet.name}" ওয়ালেটে যোগ হবে।`}
        confirmLabel="যোগ করুন"
      />
    </div>
  );
}
