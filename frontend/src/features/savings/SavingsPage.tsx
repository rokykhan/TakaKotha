import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, PiggyBank, Trash2, ArrowDownCircle, ArrowUpCircle } from 'lucide-react';
import { apiRequest, ApiError, makeIdempotencyKey } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import type { PaginationMeta, SavingsGoal, Wallet } from '@/types';
import { formatDateDisplay, formatDigits } from '@/lib/format';
import { MoneyText } from '@/components/MoneyText';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState } from '@/components/EmptyState';
import { Modal } from '@/components/Modal';
import { Pagination } from '@/components/Pagination';
import { Button, Card, ErrorState, Field, Input, PageSkeleton, Select, Textarea } from '@/components/ui';
import { AmountInput } from '@/components/AmountInput';
import { evaluateAmount } from '@/lib/calc';

export function SavingsPage() {
  const { activeAccount, currencySymbol } = useAuth();
  const locale = useUiStore((s) => s.locale);
  const numeralStyle = useUiStore((s) => s.numeralStyle);
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();
  const accountId = activeAccount?.id;

  const [createOpen, setCreateOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [name, setName] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [notes, setNotes] = useState('');

  const [contribGoal, setContribGoal] = useState<SavingsGoal | null>(null);
  const [contribType, setContribType] = useState<'deposit' | 'withdraw'>('deposit');
  const [contribAmount, setContribAmount] = useState('');
  const [contribWalletId, setContribWalletId] = useState('');

  const goalsQuery = useQuery({
    queryKey: ['savings', accountId, page],
    enabled: Boolean(accountId),
    queryFn: () =>
      apiRequest<{ data: SavingsGoal[]; meta?: PaginationMeta }>(
        `/accounts/${accountId}/savings?page=${page}`
      ),
  });

  const walletsQuery = useQuery({
    queryKey: ['wallets', accountId],
    enabled: Boolean(accountId),
    queryFn: () => apiRequest<{ data: Wallet[] }>(`/accounts/${accountId}/wallets`),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/accounts/${accountId}/savings`, {
        method: 'POST',
        body: {
          name: name.trim(),
          target_amount: targetAmount ? Number(evaluateAmount(targetAmount)) : null,
          target_date: targetDate || null,
          notes: notes.trim() || null,
        },
      }),
    onSuccess: () => {
      pushToast('success', 'সঞ্চয়ের খাত যোগ হয়েছে');
      setCreateOpen(false);
      setName('');
      setTargetAmount('');
      setTargetDate('');
      setNotes('');
      queryClient.invalidateQueries({ queryKey: ['savings', accountId] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'তৈরি করা যায়নি'),
  });

  const contribMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/accounts/${accountId}/savings/${contribGoal?.id}/contributions`, {
        method: 'POST',
        idempotencyKey: makeIdempotencyKey(),
        body: {
          type: contribType,
          amount: Number(evaluateAmount(contribAmount)),
          wallet_id: contribWalletId ? Number(contribWalletId) : null,
        },
      }),
    onSuccess: () => {
      pushToast('success', contribType === 'deposit' ? 'সঞ্চয়ে জমা হয়েছে' : 'সঞ্চয় থেকে উত্তোলন হয়েছে');
      setContribGoal(null);
      setContribAmount('');
      queryClient.invalidateQueries({ queryKey: ['savings', accountId] });
      queryClient.invalidateQueries({ queryKey: ['wallets', accountId] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'আপডেট করা যায়নি'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/accounts/${accountId}/savings/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      pushToast('success', 'সঞ্চয়ের খাত মুছে ফেলা হয়েছে');
      queryClient.invalidateQueries({ queryKey: ['savings', accountId] });
    },
  });

  const goals = goalsQuery.data?.data ?? [];
  const wallets = walletsQuery.data?.data ?? [];

  return (
    <div>
      <PageHeader
        title="সঞ্চয়"
        subtitle="ভবিষ্যতের লক্ষ্য অনুযায়ী সঞ্চয়ের খাত ও জমা ট্র্যাক করুন"
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            নতুন সঞ্চয়ের খাত
          </Button>
        }
      />

      {goalsQuery.isLoading ? (
        <PageSkeleton cards={2} />
      ) : goalsQuery.isError ? (
        <ErrorState onRetry={() => void goalsQuery.refetch()} />
      ) : goals.length === 0 ? (
        <EmptyState
          icon={<PiggyBank className="h-7 w-7" />}
          title="কোনো সঞ্চয়ের খাত নেই"
          description="জরুরি তহবিল, ভ্রমণ বা ব্যবসার জন্য সঞ্চয়ের লক্ষ্য তৈরি করুন।"
          action={
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> নতুন খাত যোগ করুন
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          {/* Signature Total Savings Hero */}
          {(() => {
            const totalSaved = goals.reduce((s, g) => s + Number(g.current_amount || 0), 0);
            const totalTarget = goals.reduce((s, g) => s + Number(g.target_amount || 0), 0);
            const pct = totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 100)) : null;
            return (
              <div className="relative overflow-hidden rounded-2xl taka-guilloche text-white p-6 shadow-xl shadow-[#06352e]/15">
                <span aria-hidden="true" className="pointer-events-none select-none absolute -bottom-10 -right-4 text-[170px] font-bold leading-none text-white/[0.04]">৳</span>
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-6">
                  <div className="space-y-2 flex-1 min-w-[220px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-emerald-200/85">মোট জমানো সঞ্চয়</span>
                      <span className="rounded-full bg-brass-400/20 border border-brass-300/35 px-2.5 py-0.5 text-[11px] font-semibold text-brass-300">
                        {formatDigits(goals.length, numeralStyle)}টি লক্ষ্য
                      </span>
                    </div>
                    <p className="text-3xl sm:text-4xl font-bold tabular-nums tracking-[-0.025em]">
                      <MoneyText amount={totalSaved} symbol={currencySymbol} />
                    </p>
                    {pct !== null && (
                      <div className="pt-1 max-w-md space-y-1.5">
                        <div className="h-2 w-full overflow-hidden rounded-full bg-black/25">
                          <div className="h-full rounded-full bg-brass-400 transition-all" style={{ width: `${pct}%` }} />
                        </div>
                        <p className="text-[11px] text-emerald-100/80 tabular-nums">
                          মোট লক্ষ্যমাত্রার {formatDigits(pct, numeralStyle)}% পূরণ হয়েছে
                        </p>
                      </div>
                    )}
                  </div>
                  {totalTarget > 0 && (
                    <div className="rounded-xl bg-white/[0.09] border border-white/12 px-5 py-4 min-w-[180px]">
                      <p className="text-xs text-emerald-200/85">মোট লক্ষ্যমাত্রা</p>
                      <p className="mt-1 text-2xl font-bold tabular-nums">
                        <MoneyText amount={totalTarget} symbol={currencySymbol} />
                      </p>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {goals.map((g) => {
              const complete = g.percent_complete !== null && g.percent_complete >= 100;
              return (
              <Card key={g.id} className="p-5 space-y-4 rounded-2xl sheet-elevated border-[#e1e4dc] dark:border-[#20302e]">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${complete ? 'bg-brass-100 text-brass-600 dark:bg-brass-500/20 dark:text-brass-300' : 'bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300'}`}>
                      <PiggyBank className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-[#0f1c19] dark:text-slate-100 truncate">{g.name}</h3>
                      {g.target_date && (
                        <p className="text-[11px] text-[#52635e] dark:text-slate-400">লক্ষ্য: {formatDateDisplay(g.target_date, locale)}</p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteMutation.mutate(g.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                    aria-label="Delete savings goal"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-2xl font-bold tabular-nums text-[#06352e] dark:text-brand-200">
                    <MoneyText amount={g.current_amount} symbol={currencySymbol} />
                  </p>
                  {g.target_amount && (
                    <p className="text-xs text-[#52635e] dark:text-slate-400 tabular-nums">
                      / <MoneyText amount={g.target_amount} symbol={currencySymbol} />
                    </p>
                  )}
                </div>
                {g.percent_complete !== null && (
                  <div className="space-y-1">
                    <div className="h-2.5 rounded-full bg-[#edf0ea] dark:bg-[#1d2b29] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${complete ? 'bg-brass-500' : 'bg-brand-700'}`}
                        style={{ width: `${Math.min(100, Math.round(g.percent_complete))}%` }}
                      />
                    </div>
                    <p className="text-right text-[11px] font-semibold text-[#52635e] dark:text-slate-400 tabular-nums">
                      {formatDigits(Math.round(g.percent_complete), numeralStyle)}% সম্পন্ন
                    </p>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#edf0ea] dark:border-[#1d2b29]">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setContribGoal(g);
                      setContribType('deposit');
                      setContribWalletId(wallets[0]?.id ? String(wallets[0].id) : '');
                    }}
                  >
                    <ArrowDownCircle className="h-3.5 w-3.5 text-emerald-700" />
                    জমা
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setContribGoal(g);
                      setContribType('withdraw');
                      setContribWalletId(wallets[0]?.id ? String(wallets[0].id) : '');
                    }}
                  >
                    <ArrowUpCircle className="h-3.5 w-3.5 text-rose-700" />
                    উত্তোলন
                  </Button>
                </div>
              </Card>
              );
            })}
          </div>
        </div>
      )}
      <Pagination meta={goalsQuery.data?.meta} onPageChange={setPage} />

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="নতুন সঞ্চয়ের খাত" maxWidthClass="max-w-md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <Field label="খাতের নাম">
            <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="যেমন: জরুরি তহবিল, হজ/ভ্রমণ" />
          </Field>
          <Field label="লক্ষ্যমাত্রা (ঐচ্ছিক)">
            <AmountInput min={0} value={targetAmount} onValueChange={setTargetAmount} />
          </Field>
          <Field label="সম্ভাব্য তারিখ (ঐচ্ছিক)">
            <Input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
          </Field>
          <Field label="নোট">
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>বাতিল</Button>
            <Button type="submit" loading={createMutation.isPending}>সেইভ</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(contribGoal)}
        onClose={() => setContribGoal(null)}
        title={contribType === 'deposit' ? 'সঞ্চয়ে জমা করুন' : 'সঞ্চয় থেকে উত্তোলন করুন'}
        maxWidthClass="max-w-md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            contribMutation.mutate();
          }}
          className="space-y-4"
        >
          <Field label="পরিমাণ">
            <AmountInput min={0.01} required value={contribAmount} onValueChange={setContribAmount} />
          </Field>
          <Field label="ওয়ালেট (ঐচ্ছিক)">
            <Select value={contribWalletId} onChange={(e) => setContribWalletId(e.target.value)}>
              <option value="">ওয়ালেট লিংক করবেন না</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </Select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setContribGoal(null)}>বাতিল</Button>
            <Button type="submit" loading={contribMutation.isPending}>নিশ্চিত করুন</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
