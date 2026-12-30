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
import { CashCounter } from './CashCounter';
import { QuickEntries } from './QuickEntries';
import { EntryCheck } from './EntryCheck';
import { Forecast } from './Forecast';
import { DueRanking } from './DueRanking';
import { ToolSection } from './ToolSection';
import { GoalPlanner, LoanCalculator, PriceCalculator } from './Calculators';
import { BillSplit } from './BillSplit';
import { AskQuestions, DaySummary, MonthStory } from './Summaries';
import { DueReceipt } from './DueReceipt';
import { PriceTracker } from './PriceTracker';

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
      <PageHeader title="স্মার্ট টুলস" subtitle="দৈনিক খরচ, টাকা গোনা, মেসেজ থেকে হিসাব, সমিতি ও যাকাত" />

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

      <ToolSection title="এক ট্যাপে খরচ" hint="বেশি করা খরচ এক চাপে যোগ করুন">
        <QuickEntries />
      </ToolSection>
      <ToolSection title="টাকা গোনা ও ক্যাশ মেলান" hint="নোট গুনে হিসাবের সাথে মিলিয়ে দেখুন">
        <CashCounter />
      </ToolSection>
      <ToolSection title="ভুল ধরুন" hint="ডুপ্লিকেট ও অস্বাভাবিক বড় হিসাব">
        <EntryCheck />
      </ToolSection>
      <ToolSection title="টাকা শেষ হওয়ার পূর্বাভাস" hint="খরচের গতি থেকে আনুমানিক তারিখ">
        <Forecast />
      </ToolSection>
      <ToolSection title="কার কাছে আগে চাইবেন" hint="পুরোনো ও তারিখ পেরোনো পাওনা আগে">
        <DueRanking />
      </ToolSection>

      <ToolSection title="ঈদ ও বড় খরচের প্রস্তুতি" hint="মাসে কত রাখলে লক্ষ্য পূরণ হবে">
        <GoalPlanner />
      </ToolSection>
      <ToolSection title="কিস্তি ও ঋণ হিসাব" hint="মাসিক কিস্তি, মোট সুদ, শেষ তারিখ">
        <LoanCalculator />
      </ToolSection>
      <ToolSection title="লাভ-লোকসান ও দাম" hint="কেনা দাম থেকে বিক্রয় দাম">
        <PriceCalculator />
      </ToolSection>
      <ToolSection title="বিল ভাগ" hint="ভাগ করে দেনা-পাওনায় যোগ করুন">
        <BillSplit />
      </ToolSection>

      <ToolSection title="দৈনিক বিক্রি সারাংশ" hint="আজকের বিক্রি, খরচ, ক্যাশ ও নতুন বাকি">
        <DaySummary />
      </ToolSection>
      <ToolSection title="মাসের গল্প" hint="গত মাসের সাথে তুলনা, ছবি করে পাঠান">
        <MonthStory />
      </ToolSection>
      <ToolSection title="প্রশ্ন করুন" hint="সাধারণ কয়েকটি প্রশ্নের উত্তর">
        <AskQuestions />
      </ToolSection>
      <ToolSection title="বাকির রসিদ" hint="রসিদের ছবি WhatsApp-এ পাঠান">
        <DueReceipt />
      </ToolSection>

      <ToolSection title="দাম বেড়েছে?" hint="কেজি বা পিস প্রতি দাম আগের সাথে তুলনা">
        <PriceTracker />
      </ToolSection>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Link to="/samity" className="group block">
          <div className="relative overflow-hidden rounded-2xl taka-guilloche text-white p-6 shadow-lg shadow-[#06352e]/15 transition-transform group-hover:-translate-y-0.5">
            <span aria-hidden="true" className="pointer-events-none select-none absolute -bottom-6 -right-2 text-[96px] font-bold leading-none text-white/[0.06]">৳</span>
            <p className="text-xs font-medium text-brass-300">দলগত সঞ্চয়</p>
            <p className="mt-1 text-xl font-bold">সমিতি / কমিটি</p>
            <p className="mt-1 text-xs text-emerald-100/80">কিস্তি ও পালা ট্র্যাক করুন</p>
          </div>
        </Link>
        <Link to="/zakat" className="group block">
          <div className="relative overflow-hidden rounded-2xl bg-[#0b5c52] text-white p-6 shadow-lg shadow-[#06352e]/15 border border-brass-400/25 transition-transform group-hover:-translate-y-0.5">
            <span aria-hidden="true" className="pointer-events-none select-none absolute -bottom-6 -right-2 text-[96px] font-bold leading-none text-white/[0.06]">৳</span>
            <p className="text-xs font-medium text-brass-300">ইসলামিক হিসাব</p>
            <p className="mt-1 text-xl font-bold">যাকাত হিসাব</p>
            <p className="mt-1 text-xs text-emerald-100/80">নিসাব ও ২.৫% যাকাত নির্ণয়</p>
          </div>
        </Link>
      </div>
    </div>
  );
}
