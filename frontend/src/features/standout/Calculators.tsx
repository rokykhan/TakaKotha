import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiRequest, ApiError } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import { MoneyText } from '@/components/MoneyText';
import { Button, Field, Input, Select } from '@/components/ui';
import { instalment, monthlySaving, num, sellingPrice } from '@/lib/toolsMath';
import { toBanglaDigits, todayIsoDate } from '@/lib/format';

function useCreate(path: string, done: string) {
  const { activeAccount } = useAuth();
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiRequest(`/accounts/${activeAccount?.id}/${path}`, { method: 'POST', body }),
    onSuccess: () => {
      pushToast('success', done);
      void queryClient.invalidateQueries();
    },
    onError: (e) => pushToast('error', e instanceof ApiError ? e.message : 'যোগ করা যায়নি'),
  });
}

export function LoanCalculator() {
  const { currencySymbol } = useAuth();
  const [amount, setAmount] = useState('');
  const [rate, setRate] = useState('');
  const [months, setMonths] = useState('');
  const [method, setMethod] = useState<'flat' | 'reducing'>('reducing');
  const [firstDate, setFirstDate] = useState('');
  const remind = useCreate('tasks', 'কাজের তালিকায় যোগ হয়েছে');

  const count = Math.min(600, Math.floor(num(months)));
  const result = instalment(num(amount), num(rate), count, method);
  // The last instalment falls count - 1 months after the first.
  const [y, m] = firstDate.split('-').map(Number);
  const last = firstDate && count ? new Date(y, m - 1 + count - 1, 1) : null;

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="ঋণের পরিমাণ"><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="বার্ষিক সুদ/মুনাফা (%)"><Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
        <Field label="কত মাস"><Input inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value)} /></Field>
        <Field label="সুদের ধরন">
          <Select value={method} onChange={(e) => setMethod(e.target.value as 'flat' | 'reducing')}>
            <option value="reducing">ক্রমহ্রাসমান (বাকি টাকার ওপর)</option>
            <option value="flat">ফ্ল্যাট (পুরো টাকার ওপর)</option>
          </Select>
        </Field>
        <Field label="প্রথম কিস্তির তারিখ"><Input type="date" value={firstDate} onChange={(e) => setFirstDate(e.target.value)} /></Field>
      </div>
      {result && (
        <div className="space-y-1">
          <p>মাসিক কিস্তি: <b><MoneyText amount={result.monthly} symbol={currencySymbol} /></b></p>
          <p>মোট সুদ: <MoneyText amount={result.interest} symbol={currencySymbol} /> • মোট পরিশোধ: <MoneyText amount={result.total} symbol={currencySymbol} /></p>
          {last && <p>শেষ কিস্তি: {toBanglaDigits(`${last.getMonth() + 1}/${last.getFullYear()}`)}</p>}
          {firstDate && (
            <Button
              variant="secondary"
              size="sm"
              disabled={remind.isPending}
              onClick={() => remind.mutate({ title: `কিস্তি ${result.monthly} টাকা`, due_date: firstDate, priority: 'high' })}
            >
              প্রথম কিস্তি কাজের তালিকায় রাখুন
            </Button>
          )}
          <p className="text-xs text-slate-500">আনুমানিক হিসাব। ব্যাংক বা সমিতির ফি ধরা হয়নি।</p>
        </div>
      )}
    </>
  );
}

export function PriceCalculator() {
  const { currencySymbol } = useAuth();
  const [cost, setCost] = useState('');
  const [profit, setProfit] = useState('');
  const result = sellingPrice(num(cost), num(profit));

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Field label="কেনা দাম (খরচ সহ)"><Input inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} /></Field>
        <Field label="কত % লাভ চান"><Input inputMode="decimal" value={profit} onChange={(e) => setProfit(e.target.value)} /></Field>
      </div>
      {num(cost) > 0 && (
        <p>
          বিক্রয় দাম: <b><MoneyText amount={result.price} symbol={currencySymbol} /></b> • লাভ:{' '}
          <MoneyText amount={result.profit} symbol={currencySymbol} />
        </p>
      )}
    </>
  );
}

export function GoalPlanner() {
  const { currencySymbol } = useAuth();
  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [saved, setSaved] = useState('');
  const [date, setDate] = useState('');
  const create = useCreate('savings', 'সঞ্চয় লক্ষ্য তৈরি হয়েছে');

  const today = todayIsoDate();
  const valid = num(goal) > 0 && date > today;
  const plan = valid ? monthlySaving(num(goal), num(saved), today, date) : null;

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="কিসের জন্য"><Input placeholder="ঈদের বাজার" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="কত টাকা লাগবে"><Input inputMode="decimal" value={goal} onChange={(e) => setGoal(e.target.value)} /></Field>
        <Field label="আগে থেকে জমা আছে"><Input inputMode="decimal" value={saved} onChange={(e) => setSaved(e.target.value)} /></Field>
        <Field label="কোন তারিখের মধ্যে"><Input type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      {plan && (
        <>
          <p>
            প্রতি মাসে রাখুন <b><MoneyText amount={plan.monthly} symbol={currencySymbol} /></b> ({toBanglaDigits(plan.months)} মাস)
          </p>
          <Button
            variant="secondary"
            size="sm"
            disabled={!name.trim() || create.isPending}
            onClick={() => create.mutate({ name: name.trim(), target_amount: num(goal), target_date: date })}
          >
            সঞ্চয় লক্ষ্য হিসেবে রাখুন
          </Button>
        </>
      )}
    </>
  );
}
