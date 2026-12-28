import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { PageHeader } from '@/components/PageHeader';
import { MoneyText } from '@/components/MoneyText';
import { AmountInput } from '@/components/AmountInput';
import { Card, Field } from '@/components/ui';
import { evaluateAmount } from '@/lib/calc';

export function ZakatPage() {
  const { activeAccount, currencySymbol } = useAuth();
  const accountId = activeAccount?.id;
  const [nisab, setNisab] = useState('');
  const [other, setOther] = useState('');

  const figures = useQuery({
    queryKey: ['zakat', accountId],
    enabled: Boolean(accountId),
    staleTime: 0,
    queryFn: async () => {
      const base = `/accounts/${accountId}`;
      const [wallets, dues] = await Promise.all([
        apiRequest<{ data: { currency: string; current_balance: string }[] }>(`${base}/wallets`),
        apiRequest<{ summary: { receivable_total: string; payable_total: string } }>(`${base}/dues?per_page=1`),
      ]);
      let savings = 0;
      for (let page = 1, last = 1; page <= last; page++) {
        const res = await apiRequest<{ data: { current_amount: string }[]; meta: { last_page: number } }>(`${base}/savings?per_page=100&page=${page}`);
        res.data.forEach((g) => (savings += Number(g.current_amount)));
        last = res.meta.last_page;
      }
      return {
        wallets: wallets.data
          .filter((w) => w.currency === activeAccount?.base_currency)
          .reduce((sum, w) => sum + Number(w.current_balance), 0),
        savings,
        receivable: Number(dues.summary.receivable_total),
        payable: Number(dues.summary.payable_total),
      };
    },
  });

  const f = figures.data;
  const extra = evaluateAmount(other) ?? 0;
  const limit = evaluateAmount(nisab);
  const net = f ? f.wallets + f.savings + f.receivable + extra - f.payable : 0;
  const due = limit !== null && limit > 0 && net >= limit ? net * 0.025 : 0;

  const rows: [string, number][] = f
    ? [['ওয়ালেট', f.wallets], ['সঞ্চয়', f.savings], ['পাওনা', f.receivable], ['অন্যান্য সম্পদ', extra], ['বাদ: দেনা', -f.payable], ['মোট', net]]
    : [];

  return (
    <div className="space-y-5">
      <PageHeader title="যাকাত হিসাব" subtitle="আনুমানিক হিসাব — চূড়ান্ত করার আগে আলেমের সাথে যাচাই করুন" />
      <Card className="p-5 space-y-3">
        <Field label="নিসাব (আজকের রূপার বা সোনার দাম থেকে)">
          <AmountInput value={nisab} onValueChange={setNisab} min={0} />
        </Field>
        <Field label="অন্যান্য যাকাতযোগ্য সম্পদ (সোনা, ব্যবসার পণ্য ইত্যাদি)">
          <AmountInput value={other} onValueChange={setOther} min={0} />
        </Field>
      </Card>
      <Card className="p-5 space-y-2 text-slate-800 dark:text-slate-100">
        {figures.isError && <p className="text-rose-600">তথ্য আনা যায়নি।</p>}
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between text-sm">
            <span>{label}</span>
            <MoneyText amount={value} symbol={currencySymbol} />
          </div>
        ))}
        <div className="border-t border-slate-200 dark:border-slate-700 pt-3">
          {limit === null || limit <= 0 ? (
            <p>যাকাত দেখতে নিসাব লিখুন।</p>
          ) : net < limit ? (
            <p>মোট সম্পদ নিসাবের কম।</p>
          ) : (
            <p className="text-xl font-bold">যাকাত (২.৫%): <MoneyText amount={due} symbol={currencySymbol} /></p>
          )}
          <p className="mt-2 text-xs text-slate-500">সম্পদ নিসাবের ওপরে এক চান্দ্র বছর থাকার শর্তটি এই হিসাব যাচাই করে না।</p>
        </div>
      </Card>
    </div>
  );
}
