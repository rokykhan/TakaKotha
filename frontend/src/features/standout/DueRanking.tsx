import { useMutation, useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import { MoneyText } from '@/components/MoneyText';
import { Button } from '@/components/ui';
import { formatDateDisplay, toBanglaDigits } from '@/lib/format';

interface Debtor {
  person_id: number;
  name: string;
  due_id: number;
  remaining: string;
  days_old: number;
  days_overdue: number;
  last_paid_at: string | null;
}

export function DueRanking() {
  const { activeAccount, currencySymbol } = useAuth();
  const accountId = activeAccount?.id;
  const pushToast = useUiStore((s) => s.pushToast);
  const { data, isError } = useQuery({
    queryKey: ['due-ranking', accountId],
    enabled: Boolean(accountId),
    staleTime: 0,
    queryFn: () => apiRequest<{ data: Debtor[] }>(`/accounts/${accountId}/due-ranking`),
  });

  const remind = useMutation({
    mutationFn: (dueId: number) =>
      apiRequest<{ whatsapp_url: string }>(`/accounts/${accountId}/dues/${dueId}/share-text`),
    // Same tab: a new tab opened after a request is often blocked on phones.
    onSuccess: (res) => window.location.assign(res.whatsapp_url),
    onError: () => pushToast('error', 'মেসেজ তৈরি করা যায়নি'),
  });

  if (isError) return <p className="text-rose-600">তালিকা আনা যায়নি।</p>;
  if (!data) return <p>...</p>;
  if (data.data.length === 0) return <p className="text-slate-500">কারও কাছে পাওনা নেই।</p>;

  return (
    <ol className="space-y-2">
      {data.data.map((p, i) => (
        <li key={p.person_id} className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-2">
          <div>
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              {toBanglaDigits(i + 1)}. {p.name} • <MoneyText amount={p.remaining} symbol={currencySymbol} />
            </p>
            <p className="text-xs text-slate-500">
              {p.days_overdue > 0
                ? `তারিখ পেরিয়েছে ${toBanglaDigits(p.days_overdue)} দিন`
                : `${toBanglaDigits(p.days_old)} দিন আগের বাকি`}
              {p.last_paid_at && ` • শেষ পরিশোধ ${formatDateDisplay(p.last_paid_at)}`}
            </p>
          </div>
          <Button variant="secondary" size="sm" disabled={remind.isPending} onClick={() => remind.mutate(p.due_id)}>
            মনে করান
          </Button>
        </li>
      ))}
    </ol>
  );
}
