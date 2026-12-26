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

