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
  '#1d72f2', // blue
  '#ef4444', // red
  '#22c55e', // green
  '#f59e0b', // orange
  '#8b5cf6', // purple
  '#14b8a6', // teal
  '#f97316', // deep orange
  '#ec4899', // pink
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
            <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1">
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
              className="bg-blue-600 hover:bg-blue-700"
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
            <Button className="bg-blue-600 hover:bg-blue-700" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" /> নতুন বাজেট যোগ করুন
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {budgets.map((b) => {
            const pct = Math.min(100, Math.round(b.percent_used));
            const warn = b.percent_used >= b.alert_threshold_pct;
            const barColor = b.is_over_budget ? '#e11d48' : warn ? '#f59e0b' : (b.color || '#2563eb');
            return (
              <Card key={b.id} className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-3.5 w-3.5 rounded-full shrink-0"
                      style={{ backgroundColor: b.color || '#2563eb' }}
                    />
                    <div>
                      <div className="flex items-center gap-1.5">
                        <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                          {b.category?.icon ? `${b.category.icon} ` : ''}
                          {b.category?.name_bn || b.category?.name}
                        </h3>
                        {b.is_recurring && (
                          <Badge tone="brand" className="text-[10px] py-0 inline-flex items-center gap-0.5">
                            <Repeat className="h-2.5 w-2.5" /> প্রতি মাস
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        সীমা: <MoneyText amount={b.limit_amount} symbol={currencySymbol} />
                        {b.limit_mode === 'percent' && b.percent_of_income && (
                          <span> (আয়ের {formatDigits(Number(b.percent_of_income), numeralStyle)}%)</span>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {warn && (
                      <AlertTriangle
                        className={cn('h-4 w-4', b.is_over_budget ? 'text-rose-500' : 'text-amber-500')}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => deleteMutation.mutate(b.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${pct}%`, backgroundColor: barColor }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs font-medium">
                  <span className="text-slate-600 dark:text-slate-300">
                    ব্যয়: <MoneyText amount={b.spent_amount} symbol={currencySymbol} /> ({formatDigits(Math.round(b.percent_used), numeralStyle)}%)
                  </span>
                  <span className={b.is_over_budget ? 'text-rose-600' : 'text-emerald-600'}>
                    {b.is_over_budget ? 'অতিরিক্ত: ' : 'বাকি: '}
                    <MoneyText amount={Math.abs(Number(b.remaining_amount))} symbol={currencySymbol} />
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* New Budget Modal (matched to uploaded screenshot) */}
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]" onClick={() => setOpen(false)} />
          <div className="relative z-10 w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4">
            <h2 className="text-center text-xl font-bold text-slate-900 dark:text-white">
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
              <div className="grid grid-cols-2 rounded-2xl bg-[#f4f5f7] dark:bg-slate-800 p-1">
                <button
                  type="button"
                  onClick={() => setLimitMode('percent')}
                  className={cn(
                    'rounded-xl py-2.5 text-sm font-semibold transition-all cursor-pointer',
                    limitMode === 'percent'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  )}
                >
                  পার্সেন্টেজ
                </button>
                <button
                  type="button"
                  onClick={() => setLimitMode('fixed')}
                  className={cn(
                    'rounded-xl py-2.5 text-sm font-semibold transition-all cursor-pointer',
                    limitMode === 'fixed'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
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
                className="h-12 rounded-2xl px-4 text-sm"
              >
                <option value="">ক্যাটাগরি নির্বাচন করুন</option>
                {expenseCats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.parent_id ? '↳ ' : ''}{c.icon ? `${c.icon} ` : ''}{c.name_bn || c.name}
                  </option>
                ))}
              </Select>

              {/* Large Amount / Percent box */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20">
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                  {limitMode === 'percent' ? 'মাসিক আয়ের শতাংশ (%)' : `টাকার পরিমাণ (${currencySymbol})`}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={valueInput}
                  onChange={(e) => setValueInput(e.target.value)}
                  placeholder={limitMode === 'percent' ? '20' : '5000'}
                  className="mt-0.5 w-full bg-transparent text-2xl font-bold text-slate-900 dark:text-white placeholder:text-slate-300 focus:outline-none tabular-nums"
                />
              </div>

              {/* Recurrence pills: প্রতি মাস | শুধু এক মাস */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsRecurring(true)}
                  className={cn(
                    'rounded-2xl py-2.5 text-sm font-semibold transition-all cursor-pointer',
                    isRecurring
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-[#f4f5f7] dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  )}
                >
                  প্রতি মাস
                </button>
                <button
                  type="button"
                  onClick={() => setIsRecurring(false)}
                  className={cn(
                    'rounded-2xl py-2.5 text-sm font-semibold transition-all cursor-pointer',
                    !isRecurring
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-[#f4f5f7] dark:bg-slate-800 text-slate-700 dark:text-slate-300'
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

              {/* Full-width Royal Blue CTA */}
              <button
                type="submit"
                disabled={saveMutation.isPending}
                className="w-full h-12 rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-base font-bold shadow-lg shadow-blue-600/25 transition-colors cursor-pointer"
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
