import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, ChevronLeft, ChevronRight, Trash2, AlertTriangle, Repeat } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import type { Budget, Category } from '@/types';
import { currentYearMonth, formatDigits, formatMonthLabel, shiftMonth, cn } from '@/lib/format';
import { evaluateAmount } from '@/lib/calc';
import { MoneyText } from '@/components/MoneyText';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState } from '@/components/EmptyState';
import { Badge, Button, Card, ErrorState, PageSkeleton, Select } from '@/components/ui';

const BUDGET_COLORS = [
  '#0f766e', // jamdani teal
  '#b91c1c', // crimson
  '#15803d', // forest green
  '#b45309', // amber
  '#4338ca', // indigo
  '#0e7490', // cyan
  '#c2410c', // rust
  '#be185d', // berry
];

export function BudgetsPage() {
  const { activeAccount, currencySymbol } = useAuth();
  const locale = useUiStore((s) => s.locale);
  const numeralStyle = useUiStore((s) => s.numeralStyle);
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();
  const accountId = activeAccount?.id;

  const [month, setMonth] = useState(currentYearMonth());
  const [open, setOpen] = useState(false);
  const [limitMode, setLimitMode] = useState<'percent' | 'fixed'>('fixed');
  const [categoryId, setCategoryId] = useState('');
  const [valueInput, setValueInput] = useState('');
  const [isRecurring, setIsRecurring] = useState(true);
  const [color, setColor] = useState(BUDGET_COLORS[0]);
  const [error, setError] = useState<string | null>(null);

  const budgetsQuery = useQuery({
    queryKey: ['budgets', accountId, month],
    enabled: Boolean(accountId),
    queryFn: () => apiRequest<{ data: Budget[] }>(`/accounts/${accountId}/budgets?month=${month}`),
  });

  const categoriesQuery = useQuery({
    queryKey: ['categories', accountId],
    enabled: Boolean(accountId),
    queryFn: () => apiRequest<{ data: Category[] }>(`/accounts/${accountId}/categories`),
  });

  const expenseCats = (categoriesQuery.data?.data ?? []).filter(
    (c) => c.type === 'expense' || c.type === 'both'
  );

  const saveMutation = useMutation({
    mutationFn: () => {
      const num = evaluateAmount(valueInput);
      if (num === null || num <= 0) {
        throw new ApiError(
          limitMode === 'percent' ? 'সঠিক শতাংশ লিখুন (১–১০০)' : 'সঠিক টাকার পরিমাণ লিখুন',
          422
        );
      }
      if (limitMode === 'percent' && num > 100) {
        throw new ApiError('শতাংশ ১০০ এর বেশি হতে পারবে না', 422);
      }

      return apiRequest(`/accounts/${accountId}/budgets`, {
        method: 'POST',
        body: {
          category_id: Number(categoryId),
          year_month: month,
          limit_mode: limitMode,
          limit_amount: limitMode === 'fixed' ? num : null,
          percent_of_income: limitMode === 'percent' ? num : null,
          alert_threshold_pct: 80,
          is_recurring: isRecurring,
          color,
        },
      });
    },
    onSuccess: () => {
      pushToast('success', 'বাজেট সংরক্ষিত হয়েছে');
      setOpen(false);
      setCategoryId('');
      setValueInput('');
      queryClient.invalidateQueries({ queryKey: ['budgets', accountId] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'সংরক্ষণ করা যায়নি'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/accounts/${accountId}/budgets/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      pushToast('success', 'বাজেট মুছে ফেলা হয়েছে');
      queryClient.invalidateQueries({ queryKey: ['budgets', accountId] });
    },
  });

  const budgets = budgetsQuery.data?.data ?? [];

  return (
    <div>
      <PageHeader
        title="বাজেট ম্যানেজমেন্ট"
        subtitle="মাসিক ক্যাটাগরিভিত্তিক খরচের সীমা নির্ধারণ করুন"
        actions={
          <>
            <div className="flex items-center rounded-lg border border-[#d6dbd4] dark:border-[#2c3a46] bg-white dark:bg-[#121a21] p-1">
              <button
                type="button"
                onClick={() => setMonth((m) => shiftMonth(m, -1))}
                className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-3 text-sm font-semibold min-w-[125px] text-center">
                {formatMonthLabel(month, locale)}
              </span>
              <button
                type="button"
                onClick={() => setMonth((m) => shiftMonth(m, 1))}
                className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <Button
              onClick={() => {
                setError(null);
                setLimitMode('fixed');
                setCategoryId(expenseCats[0]?.id ? String(expenseCats[0].id) : '');
                setValueInput('');
                setIsRecurring(true);
                setColor(BUDGET_COLORS[0]);
                setOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              নতুন বাজেট
            </Button>
          </>
        }
      />

      {budgetsQuery.isLoading ? (
        <PageSkeleton cards={2} />
      ) : budgetsQuery.isError ? (
        <ErrorState onRetry={() => void budgetsQuery.refetch()} />
      ) : budgets.length === 0 ? (
        <EmptyState
          title="এই মাসের কোনো বাজেট সেট করা হয়নি"
          description="খরচ নিয়ন্ত্রণে রাখতে ক্যাটাগরি অনুযায়ী মাসিক বাজেট যোগ করুন।"
          action={
            <Button onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" /> নতুন বাজেট যোগ করুন
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          {/* Signature Monthly Budget Summary Hero */}
          {(() => {
            const totalLimit = budgets.reduce((s, b) => s + Number(b.limit_amount || 0), 0);
            const totalSpent = budgets.reduce((s, b) => s + Number(b.spent_amount || 0), 0);
            const totalRemain = totalLimit - totalSpent;
            const overallPct = totalLimit > 0 ? Math.min(100, Math.round((totalSpent / totalLimit) * 100)) : 0;
            const overCount = budgets.filter((b) => b.is_over_budget).length;
            return (
              <div className="relative overflow-hidden rounded-2xl taka-guilloche text-white p-6 shadow-xl shadow-[#06352e]/15">
                <span aria-hidden="true" className="pointer-events-none select-none absolute -bottom-10 -right-4 text-[170px] font-bold leading-none text-white/[0.04]">%</span>
                <div className="relative z-10 grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-6 items-center">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-emerald-200/85">
                        {formatMonthLabel(month, locale)} এর মোট বাজেট বাকি
                      </span>
                      {overCount > 0 && (
                        <span className="rounded-full bg-rose-500/25 border border-rose-300/40 px-2.5 py-0.5 text-[11px] font-semibold text-rose-200">
                          {formatDigits(overCount, numeralStyle)}টি সীমা পেরিয়েছে
                        </span>
                      )}
                    </div>
                    <p className={cn('text-3xl sm:text-4xl font-bold tabular-nums tracking-[-0.025em]', totalRemain < 0 && 'text-rose-200')}>
                      <MoneyText amount={Math.abs(totalRemain)} symbol={currencySymbol} />
                      {totalRemain < 0 && <span className="ml-2 text-sm font-semibold text-rose-200">অতিরিক্ত</span>}
                    </p>
                    <div className="pt-1 max-w-md space-y-1.5">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-black/25">
                        <div
                          className={cn('h-full rounded-full transition-all', overallPct >= 100 ? 'bg-rose-400' : overallPct >= 80 ? 'bg-brass-400' : 'bg-emerald-400')}
                          style={{ width: `${overallPct}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-emerald-100/80 tabular-nums">
                        ব্যবহৃত {formatDigits(overallPct, numeralStyle)}% ({formatDigits(budgets.length, numeralStyle)}টি খাত)
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-white/[0.09] border border-white/12 p-4">
                      <p className="text-xs text-emerald-200/85">মোট সীমা</p>
                      <p className="mt-1 text-xl sm:text-2xl font-bold tabular-nums">
                        <MoneyText amount={totalLimit} symbol={currencySymbol} />
                      </p>
                    </div>
                    <div className="rounded-xl bg-white/[0.09] border border-white/12 p-4">
                      <p className="text-xs text-rose-200/85">মোট খরচ</p>
                      <p className="mt-1 text-xl sm:text-2xl font-bold tabular-nums text-rose-200">
                        <MoneyText amount={totalSpent} symbol={currencySymbol} />
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {budgets.map((b) => {
              const pct = Math.min(100, Math.round(b.percent_used));
              const warn = b.percent_used >= b.alert_threshold_pct;
              const barColor = b.is_over_budget ? '#be123c' : warn ? '#d99116' : (b.color || '#0f766e');
              return (
                <Card key={b.id} className="p-5 space-y-4 rounded-2xl sheet-elevated border-[#e1e4dc] dark:border-[#20302e]">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white text-lg font-bold shadow-xs"
                        style={{ backgroundColor: b.color || '#0f766e' }}
                      >
                        {b.category?.icon || (b.category?.name_bn || b.category?.name || '৳').charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="font-bold text-[#0f1c19] dark:text-slate-100 truncate">
                            {b.category?.name_bn || b.category?.name}
                          </h3>
                          {b.is_recurring && (
                            <Badge tone="brand" className="text-[10px] py-0 inline-flex items-center gap-0.5">
                              <Repeat className="h-2.5 w-2.5" /> প্রতি মাস
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-[#52635e] dark:text-slate-400 tabular-nums mt-0.5">
                          সীমা: <MoneyText amount={b.limit_amount} symbol={currencySymbol} />
                          {b.limit_mode === 'percent' && b.percent_of_income && (
                            <span> (আয়ের {formatDigits(Number(b.percent_of_income), numeralStyle)}%)</span>
                          )}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={cn(
                          'rounded-lg px-2 py-1 text-xs font-bold tabular-nums',
                          b.is_over_budget
                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            : warn
                              ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200'
                        )}
                      >
                        {formatDigits(Math.round(b.percent_used), numeralStyle)}%
                      </span>
                      {warn && (
                        <AlertTriangle
                          className={cn('h-4 w-4', b.is_over_budget ? 'text-rose-600' : 'text-amber-600')}
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => deleteMutation.mutate(b.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                        aria-label="Delete budget"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-[#edf0ea] dark:bg-[#1d2b29] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: barColor }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs font-semibold tabular-nums pt-1 border-t border-[#edf0ea] dark:border-[#1d2b29]">
                    <span className="text-[#52635e] dark:text-slate-300">
                      ব্যয়: <MoneyText amount={b.spent_amount} symbol={currencySymbol} />
                    </span>
                    <span className={b.is_over_budget ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}>
                      {b.is_over_budget ? 'অতিরিক্ত: ' : 'বাকি: '}
                      <MoneyText amount={Math.abs(Number(b.remaining_amount))} symbol={currencySymbol} />
                    </span>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* New Budget Modal (matched to uploaded screenshot) */}
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]" onClick={() => setOpen(false)} />
          <div className="relative z-10 w-full max-w-md rounded-xl bg-white dark:bg-[#121a21] border border-[#e2e6e0] dark:border-[#24303a] shadow-2xl p-6 space-y-4">
            <h2 className="text-center text-lg font-bold text-[#101820] dark:text-white">
              নতুন বাজেট যোগ করুন
            </h2>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setError(null);
                saveMutation.mutate();
              }}
              className="space-y-4"
            >
              {error && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2 text-sm text-rose-600 dark:text-rose-300">
                  {error}
                </div>
              )}

              {/* Mode toggle: পার্সেন্টেজ | ফিক্স টাকা */}
              <div className="grid grid-cols-2 rounded-lg bg-[#eef1ec] dark:bg-[#1a242d] p-1">
                <button
                  type="button"
                  onClick={() => setLimitMode('percent')}
                  className={cn(
                    'rounded-md py-2 text-sm font-semibold transition-colors cursor-pointer',
                    limitMode === 'percent'
                      ? 'bg-brand-700 text-white'
                      : 'text-[#52606d] dark:text-slate-300'
                  )}
                >
                  পার্সেন্টেজ
                </button>
                <button
                  type="button"
                  onClick={() => setLimitMode('fixed')}
                  className={cn(
                    'rounded-md py-2 text-sm font-semibold transition-colors cursor-pointer',
                    limitMode === 'fixed'
                      ? 'bg-brand-700 text-white'
                      : 'text-[#52606d] dark:text-slate-300'
                  )}
                >
                  ফিক্স টাকা
                </button>
              </div>

              {/* Category dropdown */}
              <Select
                required
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="h-11 rounded-lg px-4 text-sm"
              >
                <option value="">ক্যাটাগরি নির্বাচন করুন</option>
                {expenseCats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.parent_id ? '↳ ' : ''}{c.icon ? `${c.icon} ` : ''}{c.name_bn || c.name}
                  </option>
                ))}
              </Select>

              {/* Large Amount / Percent box */}
              <div className="rounded-lg border border-[#d6dbd4] dark:border-[#2c3a46] bg-white dark:bg-[#0d141a] px-4 py-3 focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-600/20">
                <label className="block text-xs font-medium text-[#52606d] dark:text-slate-400">
                  {limitMode === 'percent' ? 'মাসিক আয়ের শতাংশ (%)' : `টাকার পরিমাণ (${currencySymbol})`}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={valueInput}
                  onChange={(e) => setValueInput(e.target.value)}
                  placeholder={limitMode === 'percent' ? '20' : '5000'}
                  className="mt-0.5 w-full bg-transparent text-2xl font-bold text-[#101820] dark:text-white placeholder:text-slate-300 focus:outline-none tabular-nums"
                />
              </div>

              {/* Recurrence pills: প্রতি মাস | শুধু এক মাস */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsRecurring(true)}
                  className={cn(
                    'rounded-lg py-2 text-sm font-semibold transition-colors cursor-pointer',
                    isRecurring
                      ? 'bg-brand-700 text-white'
                      : 'bg-[#eef1ec] dark:bg-[#1a242d] text-[#52606d] dark:text-slate-300'
                  )}
                >
                  প্রতি মাস
                </button>
                <button
                  type="button"
                  onClick={() => setIsRecurring(false)}
                  className={cn(
                    'rounded-lg py-2 text-sm font-semibold transition-colors cursor-pointer',
                    !isRecurring
                      ? 'bg-brand-700 text-white'
                      : 'bg-[#eef1ec] dark:bg-[#1a242d] text-[#52606d] dark:text-slate-300'
                  )}
                >
                  শুধু এক মাস
                </button>
              </div>

              {/* 8 Color Swatches */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">রঙ</p>
                <div className="flex flex-wrap items-center gap-2.5">
                  {BUDGET_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      className={cn(
                        'h-9 w-9 rounded-full transition-transform cursor-pointer',
                        color === c && 'ring-2 ring-offset-2 ring-slate-400 scale-110'
                      )}
                      style={{ backgroundColor: c }}
                      aria-label={c}
                    />
                  ))}
                </div>
              </div>

              {/* Full-width primary CTA */}
              <button
                type="submit"
                disabled={saveMutation.isPending}
                className="w-full h-11 rounded-lg bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white text-sm font-bold transition-colors cursor-pointer"
              >
                {saveMutation.isPending ? 'সংরক্ষণ হচ্ছে...' : 'অ্যাড'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
