import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import { Button, Field, Select } from '@/components/ui';
import { shareImage } from '@/lib/shareImage';
import { formatDateDisplay, formatMoney } from '@/lib/format';

interface Due {
  id: number;
  status: string;
  amount: string;
  settled_amount: string;
  remaining_amount: string;
  occurred_at: string;
  due_date: string | null;
  person: { name: string } | null;
}

export function DueReceipt() {
  const { activeAccount, currencySymbol } = useAuth();
  const pushToast = useUiStore((s) => s.pushToast);
  const [chosen, setChosen] = useState('');
  const { data, isError } = useQuery({
    queryKey: ['receipt-dues', activeAccount?.id],
    enabled: Boolean(activeAccount?.id),
    staleTime: 0,
    queryFn: () => apiRequest<{ dues: Due[] }>(`/accounts/${activeAccount?.id}/dues?direction=receivable&per_page=100`),
  });

  if (!data) return <p>{isError ? 'তালিকা আনা যায়নি।' : '...'}</p>;
  const open = data.dues.filter((d) => d.status !== 'settled');
  if (open.length === 0) return <p className="text-slate-500">কোনো বাকি নেই।</p>;

  const due = open.find((d) => String(d.id) === chosen) ?? open[0];
  const money = (v: string) => formatMoney(v, { symbol: currencySymbol });
  // The private note on the due is left out on purpose.
  const lines = [
    `নাম: ${due.person?.name ?? ''}`,
    `তারিখ: ${formatDateDisplay(due.occurred_at)}`,
    `মোট: ${money(due.amount)}`,
    `পরিশোধ: ${money(due.settled_amount)}`,
    `বাকি: ${money(due.remaining_amount)}`,
    ...(due.due_date ? [`দেওয়ার তারিখ: ${formatDateDisplay(due.due_date)}`] : []),
  ];

  return (
    <>
      <Field label="কার রসিদ">
        <Select value={String(due.id)} onChange={(e) => setChosen(e.target.value)}>
          {open.map((d) => (
            <option key={d.id} value={d.id}>{d.person?.name} • {money(d.remaining_amount)}</option>
          ))}
        </Select>
      </Field>
      {lines.map((line) => <p key={line}>{line}</p>)}
      <Button
        variant="secondary"
        size="sm"
        onClick={() =>
          shareImage(`বাকির রসিদ • ${activeAccount?.name ?? ''}`, lines, `receipt-${due.id}`).catch(() =>
            pushToast('error', 'ছবি তৈরি করা যায়নি')
          )
        }
      >
        ছবি করে পাঠান
      </Button>
    </>
  );
}
