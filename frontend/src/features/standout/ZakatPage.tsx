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
    <div className="space-y-5 max-w-3xl">
      <PageHeader title="যাকাত হিসাব" subtitle="আনুমানিক হিসাব, চূড়ান্ত করার আগে আলেমের সাথে যাচাই করুন" backTo="/tools" />
      <div className="relative overflow-hidden rounded-2xl taka-guilloche text-white p-6 shadow-xl shadow-[#06352e]/15">
        <span aria-hidden="true" className="pointer-events-none select-none absolute -bottom-8 -right-3 text-[130px] font-bold leading-none text-white/[0.045]">৳</span>
        <div className="relative z-10 space-y-1.5">
          <p className="text-xs font-medium text-emerald-200/85">প্রদেয় আনুমানিক যাকাত (২.৫%)</p>
          {limit === null || limit <= 0 ? (
            <p className="text-2xl font-bold text-brass-300">নিসাবের পরিমাণ লিখুন</p>
          ) : net < limit ? (
            <p className="text-2xl font-bold text-emerald-100">মোট সম্পদ নিসাবের কম</p>
          ) : (
            <p className="text-3xl sm:text-4xl font-bold tabular-nums text-brass-300">
              <MoneyText amount={due} symbol={currencySymbol} />
            </p>
          )}
          <p className="text-xs text-emerald-100/75 pt-1">
            যাকাতযোগ্য নিট সম্পদ: <span className="font-semibold text-white tabular-nums"><MoneyText amount={net} symbol={currencySymbol} /></span>
          </p>
        </div>
      </div>

      <Card className="p-5 space-y-4 rounded-2xl sheet-elevated border-[#e1e4dc] dark:border-[#20302e]">
        <Field label="নিসাব (আজকের রূপার বা সোনার দাম থেকে)">
          <AmountInput value={nisab} onValueChange={setNisab} min={0} />
        </Field>
        <Field label="অন্যান্য যাকাতযোগ্য সম্পদ (সোনা, ব্যবসার পণ্য ইত্যাদি)">
          <AmountInput value={other} onValueChange={setOther} min={0} />
        </Field>
      </Card>
      <Card className="overflow-hidden rounded-2xl sheet-elevated border-[#e1e4dc] dark:border-[#20302e] text-[#0f1c19] dark:text-slate-100">
        {figures.isError && <p className="p-5 text-rose-700">তথ্য আনা যায়নি।</p>}
        <div className="divide-y divide-[#edf0ea] dark:divide-[#1a2725]">
          {rows.map(([label, value]) => (
            <div key={label} className={label === 'মোট' ? 'flex justify-between px-5 py-3.5 text-sm font-bold bg-[#f4f5f1] dark:bg-[#14201e]' : 'flex justify-between px-5 py-3 text-sm'}>
              <span>{label}</span>
              <span className="tabular-nums"><MoneyText amount={value} symbol={currencySymbol} /></span>
            </div>
          ))}
        </div>
        <div className="px-5 py-3 border-t border-[#e1e4dc] dark:border-[#20302e] text-xs text-[#52635e] dark:text-slate-400">
          সম্পদ নিসাবের ওপরে এক চান্দ্র বছর থাকার শর্তটি এই হিসাব যাচাই করে না।
        </div>
      </Card>
    </div>
  );
}
