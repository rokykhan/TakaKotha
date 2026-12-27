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

      <Card className="p-5 mb-6 space-y-5">
        <div className="flex flex-wrap gap-2">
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
                'rounded-xl px-4 py-2 text-sm font-medium cursor-pointer',
                type === opt.id
                  ? 'bg-brand-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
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
                'rounded-xl border px-4 py-2 text-sm font-medium cursor-pointer',
                rangeType === opt.id
                  ? 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {rangeType === 'custom' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md">
            <Field label="শুরুর তারিখ">
              <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            </Field>
            <Field label="শেষ তারিখ">
              <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </Field>
          </div>
        )}

        <div>
          <Button onClick={() => pdfMutation.mutate()} loading={pdfMutation.isPending}>
            <Download className="h-4 w-4" />
            PDF ডাউনলোড করুন
          </Button>
        </div>
      </Card>

      {summaryQuery.isLoading ? (
        <PageSkeleton cards={3} />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className="p-5">
              <p className="text-sm text-slate-500">মোট আয়</p>
              <p className="mt-2 text-2xl font-bold text-emerald-600">
                <MoneyText amount={summaryQuery.data?.total_income ?? 0} symbol={currencySymbol} />
              </p>
            </Card>
            <Card className="p-5">
              <p className="text-sm text-slate-500">মোট ব্যয়</p>
              <p className="mt-2 text-2xl font-bold text-rose-600">
                <MoneyText amount={summaryQuery.data?.total_expense ?? 0} symbol={currencySymbol} />
              </p>
            </Card>
            <Card className="p-5">
              <p className="text-sm text-slate-500">মোট ব্যালেন্স</p>
              <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                <MoneyText amount={summaryQuery.data?.net_balance ?? 0} symbol={currencySymbol} />
              </p>
            </Card>
          </div>

          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">ক্যাটাগরি রিপোর্ট</h2>
          {categories.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-7 w-7" />}
              title="নির্বাচিত সময়ে কোনো ক্যাটাগরি ডেটা নেই"
            />
          ) : (
            <Card className="divide-y divide-slate-100 dark:divide-slate-800">
              {categories.map((cat, idx) => (
                <div key={idx} className="flex items-center justify-between px-5 py-3.5 text-sm">
                  <span className="font-medium text-slate-800 dark:text-slate-200">{cat.category_name}</span>
                  <span className={cat.type === 'income' ? 'font-semibold text-emerald-600' : 'font-semibold text-rose-600'}>
                    <MoneyText amount={cat.total} symbol={currencySymbol} />
                  </span>
                </div>
              ))}
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
