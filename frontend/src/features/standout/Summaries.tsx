import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import { Button, Field, Select } from '@/components/ui';
import { shareImage } from '@/lib/shareImage';
import { formatDateDisplay, formatMoney, formatMonthLabel } from '@/lib/format';

interface Period {
  month: string;
  income: string;
  expense: string;
  categories: { name: string; total: string }[];
}
interface Summary {
  this_month: Period;
  last_month: Period;
  today: Period & { date: string; new_receivable: string; cash: string };
}

function useSummary() {
  const { activeAccount, currencySymbol } = useAuth();
  const query = useQuery({
    queryKey: ['summary', activeAccount?.id],
    enabled: Boolean(activeAccount?.id),
    staleTime: 0,
    queryFn: () => apiRequest<Summary>(`/accounts/${activeAccount?.id}/summary`),
  });
  const money = (v: string | number) => formatMoney(v, { symbol: currencySymbol });
  return { ...query, money, name: activeAccount?.name ?? '' };
}

/** Lines on screen, with a button that turns them into a picture. */
function Story({ title, lines, file }: { title: string; lines: string[]; file: string }) {
  const pushToast = useUiStore((s) => s.pushToast);
  return (
    <>
      {lines.map((line) => <p key={line}>{line}</p>)}
      <Button
        variant="secondary"
        size="sm"
        onClick={() => shareImage(title, lines, file).catch(() => pushToast('error', 'ছবি তৈরি করা যায়নি'))}
      >
        ছবি করে পাঠান
      </Button>
    </>
  );
}

const Status = ({ error }: { error: boolean }) => <p>{error ? 'হিসাব আনা যায়নি।' : '...'}</p>;

export function DaySummary() {
  const { data, isError, money, name } = useSummary();
  if (!data) return <Status error={isError} />;
  const t = data.today;
  return (
    <Story
      title={`${name} • ${formatDateDisplay(t.date)}`}
      file={`sales-${t.date}`}
      lines={[
        `বিক্রি/আয়: ${money(t.income)}`,
        `খরচ: ${money(t.expense)}`,
        `বাকি দিয়েছেন: ${money(t.new_receivable)}`,
        `এখন ক্যাশে আছে: ${money(t.cash)}`,
      ]}
    />
  );
}

export function MonthStory() {
  const { data, isError, money, name } = useSummary();
  if (!data) return <Status error={isError} />;
  const now = data.this_month;
  const before = data.last_month;

  const compare = (label: string, a: string, b: string) => {
    const diff = Number(a) - Number(b);
    if (Number(b) === 0) return `${label}: ${money(a)}`;
    if (diff === 0) return `${label}: ${money(a)}, গত মাসের সমান`;
    return `${label}: ${money(a)}, গত মাসের চেয়ে ${money(Math.abs(diff))} ${diff > 0 ? 'বেশি' : 'কম'}`;
  };
  const top = now.categories[0];

  return (
    <>
      <Story
        title={`${name} • ${formatMonthLabel(now.month)}`}
        file={`month-${now.month}`}
        lines={[
          compare('আয়', now.income, before.income),
          compare('খরচ', now.expense, before.expense),
          `হাতে থাকল: ${money(Number(now.income) - Number(now.expense))}`,
          ...(top ? [`সবচেয়ে বেশি খরচ: ${top.name} (${money(top.total)})`] : []),
        ]}
      />
      <p className="text-xs text-slate-500">চলতি মাস এখনো শেষ হয়নি, তাই গত মাসের সাথে তুলনাটি আংশিক।</p>
    </>
  );
}

export function AskQuestions() {
  const { data, isError, money } = useSummary();
  const [period, setPeriod] = useState<'this_month' | 'last_month'>('last_month');
  const [question, setQuestion] = useState('expense');
  if (!data) return <Status error={isError} />;

  const p = data[period];
  const when = period === 'this_month' ? 'এ মাসে' : 'গত মাসে';
  const category = p.categories.find((c) => `cat:${c.name}` === question);
  const answer =
    question === 'expense' ? `${when} মোট খরচ ${money(p.expense)}।`
    : question === 'income' ? `${when} মোট আয় ${money(p.income)}।`
    : question === 'top'
      ? p.categories[0] ? `${when} সবচেয়ে বেশি খরচ “${p.categories[0].name}” খাতে, ${money(p.categories[0].total)}।` : `${when} কোনো খরচ লেখা নেই।`
    : `${when} “${question.slice(4)}” খাতে খরচ ${money(category?.total ?? 0)}।`;
  const names = [...new Set([...data.this_month.categories, ...data.last_month.categories].map((c) => c.name))];

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="কখন">
          <Select value={period} onChange={(e) => setPeriod(e.target.value as 'this_month' | 'last_month')}>
            <option value="last_month">গত মাস</option>
            <option value="this_month">এ মাস</option>
          </Select>
        </Field>
        <Field label="প্রশ্ন">
          <Select value={question} onChange={(e) => setQuestion(e.target.value)}>
            <option value="expense">মোট খরচ কত?</option>
            <option value="income">মোট আয় কত?</option>
            <option value="top">কোথায় সবচেয়ে বেশি খরচ?</option>
            {names.map((n) => <option key={n} value={`cat:${n}`}>{n} খাতে খরচ কত?</option>)}
          </Select>
        </Field>
      </div>
      <p className="text-lg font-semibold text-slate-900 dark:text-slate-100">{answer}</p>
    </>
  );
}
