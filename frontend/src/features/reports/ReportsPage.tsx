import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Download, SlidersHorizontal, FileText } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import { currentYearMonth, todayIsoDate, cn } from '@/lib/format';
import { MoneyText } from '@/components/MoneyText';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState } from '@/components/EmptyState';
import { Button, Card, Field, Input, PageSkeleton } from '@/components/ui';

interface ReportSummary {
  total_income: string;
  total_expense: string;
  net_balance: string;
  categories: { category_name: string; type: 'income' | 'expense'; total: string; count: number }[];
}

export function ReportsPage() {
  const { activeAccount, currencySymbol } = useAuth();
  const pushToast = useUiStore((s) => s.pushToast);
  const accountId = activeAccount?.id;

  const [type, setType] = useState<'both' | 'income' | 'expense'>('both');
  const [rangeType, setRangeType] = useState<'daily' | 'monthly' | 'yearly' | 'custom'>('monthly');
  const [dateFrom, setDateFrom] = useState(`${currentYearMonth()}-01`);
  const [dateTo, setDateTo] = useState(todayIsoDate());

  const computeRange = () => {
    const today = todayIsoDate();
    if (rangeType === 'daily') return { date_from: today, date_to: today };
    if (rangeType === 'monthly') return { date_from: `${today.slice(0, 7)}-01`, date_to: today };
    if (rangeType === 'yearly') return { date_from: `${today.slice(0, 4)}-01-01`, date_to: today };
    return { date_from: dateFrom, date_to: dateTo };
  };

  const range = computeRange();

  const summaryQuery = useQuery({
    queryKey: ['report-summary', accountId, type, range.date_from, range.date_to],
    enabled: Boolean(accountId),
    queryFn: () => {
      const p = new URLSearchParams({ type, date_from: range.date_from, date_to: range.date_to });
      return apiRequest<ReportSummary>(`/accounts/${accountId}/reports/summary?${p.toString()}`);
    },
  });

  const pdfMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest<{ download_url: string }>(
        `/accounts/${accountId}/reports/pdf`,
        {
          method: 'POST',
          body: { type, range_type: rangeType, date_from: range.date_from, date_to: range.date_to },
        }
      );
      return res;
    },
    onSuccess: (res) => {
      pushToast('success', 'PDF রিপোর্ট তৈরি হয়েছে');
      window.open(res.download_url, '_blank', 'noopener,noreferrer');
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'PDF তৈরি করা যায়নি'),
  });

  const categories = summaryQuery.data?.categories ?? [];

  return (
    <div>
      <PageHeader
        title="PDF রিপোর্ট"
        subtitle="আয়, ব্যয় ও ক্যাটাগরিভিত্তিক রিপোর্ট ডাউনলোড করুন"
        actions={
          <Link to="/report/settings">
            <Button variant="secondary">
              <SlidersHorizontal className="h-4 w-4" />
              রিপোর্ট কাস্টমাইজ
            </Button>
          </Link>
        }
      />

      <Card className="p-5 mb-6 space-y-4 rounded-2xl sheet-elevated border-[#e1e4dc] dark:border-[#20302e]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap gap-1 rounded-xl bg-[#f4f5f1] dark:bg-[#172422] p-1">
            {[
              { id: 'both', label: 'আয় ও ব্যয় উভয়' },
              { id: 'income', label: 'শুধু আয়' },
              { id: 'expense', label: 'শুধু ব্যয়' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setType(opt.id as 'both' | 'income' | 'expense')}
                className={cn(
                  'rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors cursor-pointer',
                  type === opt.id
                    ? 'bg-[#06352e] text-brass-300'
                    : 'text-[#52635e] dark:text-slate-300'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'daily', label: 'দৈনিক' },
              { id: 'monthly', label: 'মাসিক' },
              { id: 'yearly', label: 'বাৎসরিক' },
              { id: 'custom', label: 'কাস্টম' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRangeType(opt.id as 'daily' | 'monthly' | 'yearly' | 'custom')}
                className={cn(
                  'rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                  rangeType === opt.id
                    ? 'border-[#06352e] bg-[#06352e]/5 text-[#06352e] dark:border-brass-400 dark:bg-brass-400/15 dark:text-brass-300'
                    : 'border-[#d6dbd4] dark:border-[#243432] text-[#52635e] dark:text-slate-300 hover:bg-[#f4f5f1] dark:hover:bg-[#172422]'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {rangeType === 'custom' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md pt-1">
            <Field label="শুরুর তারিখ">
              <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            </Field>
            <Field label="শেষ তারিখ">
              <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </Field>
          </div>
        )}
      </Card>

      {summaryQuery.isLoading ? (
        <PageSkeleton cards={3} />
      ) : (
        <div className="space-y-6">
          {/* Signature Taka-Note Report Summary Hero */}
          <div className="relative overflow-hidden rounded-2xl taka-guilloche text-white p-6 shadow-xl shadow-[#06352e]/15">
            <span aria-hidden="true" className="pointer-events-none select-none absolute -bottom-10 -right-4 text-[170px] font-bold leading-none text-white/[0.04]">৳</span>
            <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-3">
                <div>
                  <p className="text-xs font-medium text-emerald-200/85">নির্বাচিত সময়ের নিট ব্যালেন্স</p>
                  <p className="mt-1 text-3xl sm:text-4xl font-bold tabular-nums tracking-[-0.025em]">
                    <MoneyText amount={summaryQuery.data?.net_balance ?? 0} symbol={currencySymbol} />
                  </p>
                </div>
                <div className="flex flex-wrap gap-6 text-sm pt-1">
                  <div>
                    <p className="text-[11px] text-emerald-200/80">মোট আয়</p>
                    <p className="font-bold tabular-nums text-emerald-200 text-lg">
                      <MoneyText amount={summaryQuery.data?.total_income ?? 0} symbol={currencySymbol} />
                    </p>
                  </div>
                  <div className="w-px bg-white/15" />
                  <div>
                    <p className="text-[11px] text-rose-200/80">মোট ব্যয়</p>
                    <p className="font-bold tabular-nums text-rose-200 text-lg">
                      <MoneyText amount={summaryQuery.data?.total_expense ?? 0} symbol={currencySymbol} />
                    </p>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => pdfMutation.mutate()}
                disabled={pdfMutation.isPending}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-brass-400 hover:bg-brass-300 disabled:opacity-60 text-[#06352e] px-5 py-3 text-sm font-bold shadow-lg shadow-black/20 transition-colors cursor-pointer shrink-0"
              >
                <Download className="h-4 w-4 stroke-[2.5]" />
                {pdfMutation.isPending ? 'তৈরি হচ্ছে...' : 'PDF ডাউনলোড করুন'}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#0f1c19] dark:text-slate-100">ক্যাটাগরি রিপোর্ট</h2>
            <span className="text-xs text-[#52635e] dark:text-slate-400">{categories.length}টি খাত</span>
          </div>
          {categories.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-7 w-7" />}
              title="নির্বাচিত সময়ে কোনো ক্যাটাগরি ডেটা নেই"
            />
          ) : (
            <Card className="divide-y divide-[#edf0ea] dark:divide-[#1a2725] rounded-2xl sheet-elevated border-[#e1e4dc] dark:border-[#20302e] overflow-hidden">
              {(() => {
                const maxTotal = Math.max(1, ...categories.map((c) => Number(c.total || 0)));
                return categories.map((cat, idx) => {
                  const pct = Math.max(4, Math.round((Number(cat.total || 0) / maxTotal) * 100));
                  const isInc = cat.type === 'income';
                  return (
                    <div key={idx} className="px-5 py-3.5 space-y-2 hover:bg-[#f7f8f4] dark:hover:bg-[#14201e]/60 transition-colors">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-semibold text-[#0f1c19] dark:text-slate-100">{cat.category_name}</span>
                        <span className={cn('font-bold tabular-nums', isInc ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400')}>
                          <MoneyText amount={cat.total} symbol={currencySymbol} />
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#edf0ea] dark:bg-[#1a2725] overflow-hidden">
                        <div
                          className={cn('h-full rounded-full', isInc ? 'bg-emerald-600' : 'bg-rose-600')}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                });
              })()}
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
