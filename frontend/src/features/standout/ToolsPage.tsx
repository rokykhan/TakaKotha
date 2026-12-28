import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, ApiError, makeIdempotencyKey } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import { PageHeader } from '@/components/PageHeader';
import { MoneyText } from '@/components/MoneyText';
import { Button, Card, Field, Select, Textarea } from '@/components/ui';
import { parseMfsMessage } from '@/lib/mfs';
import { todayIsoDate } from '@/lib/format';
import type { Wallet } from '@/types';
import { VoiceEntry } from './VoiceEntry';

interface DailySpend {
  per_day: string;
  days_left: number;
  balance: string;
  payable: string;
  budget_left: string | null;
}

export function ToolsPage() {
  const { activeAccount, currencySymbol } = useAuth();
  const accountId = activeAccount?.id;
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [walletId, setWalletId] = useState('');
  const [chosenType, setChosenType] = useState<'income' | 'expense' | ''>('');

  const daily = useQuery({
    queryKey: ['daily-spend', accountId],
    enabled: Boolean(accountId),
    staleTime: 0,
    queryFn: () => apiRequest<DailySpend>(`/accounts/${accountId}/daily-spend`),
  });
  const wallets = useQuery({
    queryKey: ['wallets', accountId],
    enabled: Boolean(accountId),
    queryFn: () => apiRequest<{ data: Wallet[] }>(`/accounts/${accountId}/wallets`),
  });

  const parsed = parseMfsMessage(text);
  const type = chosenType || (parsed && parsed.kind !== 'transfer' ? parsed.kind : '');
  const total = parsed ? parsed.amount + (type === 'expense' ? parsed.fee : 0) : 0;
  // Only wallets in the account's own currency: the message amounts are in taka.
  const walletList = (wallets.data?.data ?? []).filter((w) => w.currency === activeAccount?.base_currency);

  const save = useMutation({
    mutationFn: () =>
      apiRequest(`/accounts/${accountId}/transactions`, {
        method: 'POST',
        // The same message always gets the same key, so pasting it twice saves it once.
        idempotencyKey: parsed?.trxId ? `mfs-${parsed.trxId}-${type}` : makeIdempotencyKey(),
        body: {
          type,
          amount: total,
          wallet_id: walletId ? Number(walletId) : null,
          occurred_at: parsed?.date ?? todayIsoDate(),
          description: [parsed?.provider, parsed?.trxId].filter(Boolean).join(' ') || null,
        },
      }),
    onSuccess: () => {
      pushToast('success', 'যোগ হয়েছে');
      setText('');
      setChosenType('');
      void queryClient.invalidateQueries();
    },
    onError: (e) => pushToast('error', e instanceof ApiError ? e.message : 'যোগ করা যায়নি'),
  });

  return (
    <div className="space-y-5">
      <PageHeader title="স্মার্ট টুলস" subtitle="দৈনিক খরচ, মেসেজ থেকে হিসাব, সমিতি ও যাকাত" />

      <Card className="p-5 space-y-1">
        <p className="text-sm text-slate-500">আজ খরচ করতে পারেন</p>
        {daily.data ? (
          <>
            <p className="text-3xl font-bold text-slate-900 dark:text-slate-100">
              <MoneyText amount={daily.data.per_day} symbol={currencySymbol} />
            </p>
            <p className="text-xs text-slate-500">
              ওয়ালেটে <MoneyText amount={daily.data.balance} symbol={currencySymbol} />, এ মাসে দেনা{' '}
              <MoneyText amount={daily.data.payable} symbol={currencySymbol} />
              {daily.data.budget_left !== null && (
                <>, বাজেটে বাকি <MoneyText amount={daily.data.budget_left} symbol={currencySymbol} /></>
              )}
              । মাসের {daily.data.days_left} দিন বাকি। এটি একটি আনুমানিক হিসাব।
            </p>
          </>
        ) : (
          <p>{daily.isError ? 'হিসাব আনা যায়নি' : '...'}</p>
        )}
      </Card>

      <VoiceEntry wallets={walletList} />

      <Card className="p-5 space-y-3">
        <h2 className="font-semibold text-slate-900 dark:text-slate-100">bKash / Nagad মেসেজ থেকে যোগ করুন</h2>
        <Textarea rows={4} value={text} onChange={(e) => { setText(e.target.value); setChosenType(''); }} placeholder="মেসেজটি এখানে পেস্ট করুন" />
        {text.trim() && !parsed && <p className="text-sm text-rose-600">মেসেজটি পড়া যায়নি।</p>}
        {parsed && (
          <div className="space-y-3 text-sm text-slate-700 dark:text-slate-200">
            <p>
              পরিমাণ: <b><MoneyText amount={parsed.amount} symbol={currencySymbol} /></b>
              {parsed.fee > 0 && <> • ফি: <MoneyText amount={parsed.fee} symbol={currencySymbol} /></>}
              {' '}• তারিখ: {parsed.date ?? 'আজ'} {parsed.trxId && <>• {parsed.trxId}</>}
            </p>
            {parsed.kind === 'transfer' && (
              <p className="text-amber-600">
                ক্যাশ ইন/আউট সাধারণত আয় বা ব্যয় নয়। <Link to="/wallets" className="underline">ওয়ালেট ট্রান্সফার</Link> ব্যবহার করুন।
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="ধরন">
                <Select value={type} onChange={(e) => setChosenType(e.target.value as 'income' | 'expense' | '')}>
                  <option value="">নির্বাচন করুন</option>
                  <option value="income">আয়</option>
                  <option value="expense">ব্যয় (ফি সহ)</option>
                </Select>
              </Field>
              <Field label="ওয়ালেট">
                <Select value={walletId} onChange={(e) => setWalletId(e.target.value)}>
                  <option value="">কোনো ওয়ালেট নয়</option>
                  {walletList.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </Select>
              </Field>
            </div>
            <Button onClick={() => save.mutate()} disabled={!type || save.isPending}>
              <MoneyText amount={total} symbol={currencySymbol} /> যোগ করুন
            </Button>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Link to="/samity"><Card className="p-5 font-semibold text-slate-900 dark:text-slate-100">সমিতি / কমিটি →</Card></Link>
        <Link to="/zakat"><Card className="p-5 font-semibold text-slate-900 dark:text-slate-100">যাকাত হিসাব →</Card></Link>
      </div>
    </div>
  );
}
