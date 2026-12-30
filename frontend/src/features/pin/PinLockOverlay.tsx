import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Delete, Lock, LogOut } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { isNetworkError } from '@/lib/offlineSync';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import { formatDigits } from '@/lib/format';
import { cn } from '@/lib/format';

export function PinLockOverlay() {
  const { t } = useTranslation();
  const { user, refetchAuth, logout } = useAuth();
  const numeralStyle = useUiStore((s) => s.numeralStyle);
  const [digits, setDigits] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!user || !user.pin_enabled || user.pin_verified) {
    return null;
  }

  const verifyPin = async (pin: string) => {
    setBusy(true);
    setError(null);
    try {
      await apiRequest('/pin/verify', { method: 'POST', body: { pin } });
      await refetchAuth();
    } catch (err) {
      setShaking(true);
      setTimeout(() => setShaking(false), 400);
      setDigits('');
      if (isNetworkError(err)) {
        setError('পিন যাচাই করতে ইন্টারনেট সংযোগ প্রয়োজন।');
      } else if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('ভুল পিন কোড');
      }
    } finally {
      setBusy(false);
    }
  };

  const pressDigit = (d: string) => {
    if (busy || digits.length >= 4) return;
    const next = digits + d;
    setDigits(next);
    setError(null);
    if (next.length === 4) {
      void verifyPin(next);
    }
  };

  const backspace = () => {
    if (busy) return;
    setDigits((d) => d.slice(0, -1));
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/90 backdrop-blur-md p-4">
      <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-7 text-center shadow-2xl">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 dark:bg-brand-900/30 text-brand-600 dark:text-brand-400">
          <Lock className="h-7 w-7" />
        </div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">{t('pin.lockedTitle')}</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          {t('pin.lockedSubtitle')}
        </p>

        <div className={cn('my-6 flex items-center justify-center gap-4', shaking && 'animate-shake')}>
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className={cn(
                'h-4 w-4 rounded-full border-2 transition-all',
                i < digits.length
                  ? 'border-brand-600 bg-brand-600 scale-110'
                  : 'border-slate-300 dark:border-slate-600'
              )}
            />
          ))}
        </div>

        {error && (
          <p className="mb-4 text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
        )}

        <div className="grid grid-cols-3 gap-3">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => pressDigit(d)}
              disabled={busy}
              className="h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 text-xl font-semibold text-slate-900 dark:text-slate-100 hover:bg-brand-50 hover:text-brand-700 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              {formatDigits(d, numeralStyle)}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void logout()}
            className="h-14 rounded-2xl flex items-center justify-center text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
            title="লগ আউট"
          >
            <LogOut className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => pressDigit('0')}
            disabled={busy}
            className="h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 text-xl font-semibold text-slate-900 dark:text-slate-100 hover:bg-brand-50 hover:text-brand-700 dark:hover:bg-slate-700 transition-colors cursor-pointer"
          >
            {formatDigits('0', numeralStyle)}
          </button>
          <button
            type="button"
            onClick={backspace}
            disabled={busy}
            className="h-14 rounded-2xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Delete"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
