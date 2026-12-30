import { useState } from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { MoneyText } from '@/components/MoneyText';
import { Button, Input } from '@/components/ui';
import { TAKA_NOTES, cashTotal, cleanCount } from '@/lib/cashCount';
import { toBanglaDigits } from '@/lib/format';
import { CashMatch } from './CashMatch';

export function CashCounter() {
  const { currencySymbol } = useAuth();
  const [counts, setCounts] = useState<Record<number, string>>({});
  const { total, pieces } = cashTotal(counts);

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">কোন নোট কয়টি আছে লিখুন।</p>
      <div className="space-y-2">
        {TAKA_NOTES.map((note) => (
          <label key={note} className="flex items-center gap-3 text-sm text-slate-700 dark:text-slate-200">
            <span className="w-16 font-semibold">৳{toBanglaDigits(note)}</span>
            <span>×</span>
            <Input
              className="w-24"
              inputMode="numeric"
              placeholder="০"
              value={counts[note] ?? ''}
              onChange={(e) => setCounts((prev) => ({ ...prev, [note]: cleanCount(e.target.value) }))}
            />
            <span className="ml-auto tabular-nums">
              <MoneyText amount={note * Number(counts[note] || 0)} symbol={currencySymbol} />
            </span>
          </label>
        ))}
      </div>
      <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 pt-3">
        <div>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            <MoneyText amount={total} symbol={currencySymbol} />
          </p>
          <p className="text-xs text-slate-500">মোট {toBanglaDigits(pieces)}টি নোট/কয়েন</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setCounts({})} disabled={pieces === 0}>
          মুছুন
        </Button>
      </div>
      {pieces > 0 && <CashMatch counted={total} />}
    </div>
  );
}
