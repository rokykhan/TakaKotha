import React, { useState } from 'react';
import { Delete, Lock, ShieldCheck } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import { formatDigits, cn } from '@/lib/format';
import { PageHeader } from '@/components/PageHeader';
import { Button, Card, Field, Input } from '@/components/ui';

export function PinSettingsPage() {
  const { user, refetchAuth } = useAuth();
  const numeralStyle = useUiStore((s) => s.numeralStyle);
  const pushToast = useUiStore((s) => s.pushToast);

  const [step, setStep] = useState<'enter' | 'confirm'>('enter');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const activeValue = step === 'enter' ? pin : confirmPin;

  const pressDigit = (d: string) => {
    if (activeValue.length >= 4) return;
    if (step === 'enter') setPin((v) => v + d);
    else setConfirmPin((v) => v + d);
  };

  const backspace = () => {
    if (step === 'enter') setPin((v) => v.slice(0, -1));
    else setConfirmPin((v) => v.slice(0, -1));
  };

  const savePin = async () => {
    if (step === 'enter') {
      if (pin.length !== 4) return;
      setStep('confirm');
      return;
    }
    if (confirmPin !== pin) {
      pushToast('error', 'দুটি পিন মিলেনি, আবার চেষ্টা করুন');
      setPin('');
      setConfirmPin('');
      setStep('enter');
      return;
    }
    setBusy(true);
    try {
      await apiRequest('/pin/setup', { method: 'POST', body: { pin, pin_confirmation: confirmPin } });
      pushToast('success', '৪-ডিজিট পিন সফলভাবে সেট হয়েছে');
      setPin('');
      setConfirmPin('');
      setStep('enter');
      await refetchAuth();
    } catch (err) {
      pushToast('error', err instanceof ApiError ? err.message : 'পিন সেট করা যায়নি');
    } finally {
      setBusy(false);
    }
  };

  const disablePin = async () => {
    setBusy(true);
    try {
      await apiRequest('/pin/toggle', {
        method: 'POST',
        body: { enabled: false, password },
      });
      setPassword('');
      pushToast('success', 'পিন সুরক্ষা বন্ধ করা হয়েছে');
      await refetchAuth();
    } catch (err) {
      pushToast('error', err instanceof ApiError ? err.message : 'বন্ধ করা যায়নি');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="পিন সেট করুন"
        subtitle="ব্রাউজার চালু হলে আপনার হিসাব সুরক্ষিত রাখতে ৪-ডিজিট পিন ব্যবহার করুন"
      />

      <div className="max-w-md mx-auto space-y-5">
        <Card className="p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className={cn('h-10 w-10 rounded-xl flex items-center justify-center', user?.pin_enabled ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-500')}>
              {user?.pin_enabled ? <ShieldCheck className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
            </div>
            <div>
              <p className="font-semibold text-slate-900 dark:text-slate-100">PIN সুরক্ষা</p>
              <p className="text-xs text-slate-500">
                {user?.pin_enabled ? 'বর্তমানে চালু আছে' : 'বর্তমানে বন্ধ আছে'}
              </p>
            </div>
          </div>
          <span className={cn('px-2.5 py-1 rounded-full text-xs font-semibold', user?.pin_enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600')}>
            {user?.pin_enabled ? 'ON' : 'OFF'}
          </span>
        </Card>

        <Card className="p-6 text-center">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {step === 'enter'
              ? user?.pin_enabled ? 'নতুন ৪ সংখ্যার পিন দিন' : '৪ সংখ্যার পিন নির্ধারণ করুন'
              : 'পিনটি পুনরায় নিশ্চিত করুন'}
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            নিরাপত্তার জন্য পিন এনক্রিপ্টেড হ্যাশ (Argon2id) আকারে সংরক্ষিত হয়।
          </p>

          <div className="my-6 flex items-center justify-center gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className={cn(
                  'h-4 w-4 rounded-full border-2 transition-all',
                  i < activeValue.length
                    ? 'border-brand-600 bg-brand-600 scale-110'
                    : 'border-slate-300 dark:border-slate-600'
                )}
              />
            ))}
          </div>

          <div className="grid grid-cols-3 gap-3 max-w-xs mx-auto">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => pressDigit(d)}
                className="h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 text-xl font-semibold hover:bg-brand-50 hover:text-brand-700 dark:hover:bg-slate-700 cursor-pointer"
              >
                {formatDigits(d, numeralStyle)}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setPin('');
                setConfirmPin('');
                setStep('enter');
              }}
              className="h-14 rounded-2xl text-xs font-medium text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              রিসেট
            </button>
            <button
              type="button"
              onClick={() => pressDigit('0')}
              className="h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 text-xl font-semibold hover:bg-brand-50 hover:text-brand-700 dark:hover:bg-slate-700 cursor-pointer"
            >
              {formatDigits('0', numeralStyle)}
            </button>
            <button
              type="button"
              onClick={backspace}
              className="h-14 rounded-2xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Delete className="h-5 w-5" />
            </button>
          </div>

          <Button
            className="mt-6 w-full max-w-xs"
            disabled={activeValue.length !== 4}
            loading={busy}
            onClick={() => void savePin()}
          >
            {step === 'enter' ? 'পরবর্তী ধাপ' : 'পিন সংরক্ষণ করুন'}
          </Button>
        </Card>

        {user?.pin_enabled && (
          <Card className="p-5 space-y-3 border-rose-200/70 dark:border-rose-900/50">
            <h3 className="text-sm font-semibold text-rose-700 dark:text-rose-400">
              পিন সুরক্ষা বন্ধ করুন
            </h3>
            <Field label="বর্তমান পাসওয়ার্ড নিশ্চিত করুন">
              <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
            </Field>
            <Button variant="danger" size="sm" disabled={!password} loading={busy} onClick={() => void disablePin()}>
              পিন বন্ধ করুন
            </Button>
          </Card>
        )}
      </div>
    </div>
  );
}
