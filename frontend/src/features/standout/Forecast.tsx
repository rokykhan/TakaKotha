import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { MoneyText } from '@/components/MoneyText';
import { formatDateDisplay, toBanglaDigits } from '@/lib/format';

interface ForecastData {
  enough_data: boolean;
  balance: string;
  per_day?: string;
  history_days?: number;
  upcoming_payable?: string;
  run_out_date?: string | null;
  horizon_days?: number;
}

export function Forecast() {
  const { activeAccount, currencySymbol } = useAuth();
  const accountId = activeAccount?.id;
  const { data, isError } = useQuery({
    queryKey: ['forecast', accountId],
    enabled: Boolean(accountId),
    staleTime: 0,
    queryFn: () => apiRequest<ForecastData>(`/accounts/${accountId}/forecast`),
  });

  if (isError) return <p className="text-rose-600">পূর্বাভাস আনা যায়নি।</p>;
  if (!data) return <p>...</p>;
  if (!data.enough_data) return <p className="text-slate-500">অন্তত ৭ দিনের খরচ লেখা হলে পূর্বাভাস দেখা যাবে।</p>;

  return (
    <div className="space-y-2">
      <p className="text-xl font-bold text-slate-900 dark:text-slate-100">
        {data.run_out_date
          ? `আনুমানিক ${formatDateDisplay(data.run_out_date)} তারিখে টাকা শেষ হতে পারে।`
          : `আগামী ${toBanglaDigits(data.horizon_days!)} দিনে টাকা শেষ হওয়ার সম্ভাবনা দেখা যাচ্ছে না।`}
      </p>
      <p className="text-xs text-slate-500">
        এটি আনুমানিক। ওয়ালেটে আছে <MoneyText amount={data.balance} symbol={currencySymbol} />, গত{' '}
        {toBanglaDigits(data.history_days!)} দিনে গড়ে দৈনিক খরচ <MoneyText amount={data.per_day!} symbol={currencySymbol} />,
        তারিখ দেওয়া দেনা <MoneyText amount={data.upcoming_payable!} symbol={currencySymbol} />। সামনের আয় ধরা হয়নি।
      </p>
    </div>
  );
}
