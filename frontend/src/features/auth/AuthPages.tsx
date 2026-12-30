import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiRequest, ApiError } from '@/lib/api';
import { useAuth } from './AuthContext';
import { Button, Card, Field, Input } from '@/components/ui';
import { useUiStore } from '@/stores/uiStore';

function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-[1.08fr_0.92fr] bg-[#f4f5f1] dark:bg-[#09100f]">
      {/* Left signature Taka-Note forest-emerald showcase */}
      <aside className="hidden lg:flex flex-col justify-between taka-guilloche text-white p-12 xl:p-16 relative overflow-hidden">
        {/* Giant faint Bangla taka watermark */}
        <span
          aria-hidden="true"
          className="pointer-events-none select-none absolute -bottom-16 -right-8 text-[320px] font-bold leading-none text-white/[0.04]"
        >
          ৳
        </span>

        {/* Top brand mark */}
        <div className="relative z-10 flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brass-400 text-[#06352e] text-2xl font-bold shadow-lg shadow-black/20">
            ৳
          </div>
          <div>
            <p className="text-xl font-bold tracking-tight leading-none">টাকাকথা</p>
            <p className="text-xs text-emerald-200/85 mt-1">ব্যক্তিগত ও ব্যবসার ডিজিটাল খাতা</p>
          </div>
        </div>

        {/* Center story + tactile sample voucher */}
        <div className="relative z-10 max-w-lg space-y-8">
          <div className="space-y-3">
            <h2 className="text-4xl xl:text-[42px] font-bold leading-[1.18] tracking-[-0.02em]">
              প্রতিদিনের টাকা,
              <br />
              পরিষ্কার এক খাতায়।
            </h2>
            <p className="text-base text-emerald-100/80 leading-relaxed max-w-md">
              বাজার খরচ, দোকানের বিক্রি, বাকি-পাওনা আর সঞ্চয় — নেট থাকুক বা না থাকুক, সব হিসাব থাকবে হাতের মুঠোয়।
            </p>
          </div>

          {/* Tactile sample Bangladeshi cashbook card */}
          <div className="rounded-2xl bg-white/[0.08] backdrop-blur-md border border-white/15 p-5 shadow-2xl shadow-black/25 space-y-4">
            <div className="flex items-center justify-between border-b border-white/12 pb-3">
              <div>
                <p className="text-[11px] text-emerald-200/80">৩০ ডিসেম্বর, আজকের খাতা</p>
                <p className="text-2xl font-bold tabular-nums tracking-tight mt-0.5">
                  ৳ ২৩,৬৯০
                  <span className="ml-2 text-xs font-medium text-brass-300">অবশিষ্ট</span>
                </p>
              </div>
              <span className="rounded-full bg-brass-400/20 border border-brass-300/30 px-2.5 py-1 text-[11px] font-semibold text-brass-300">
                অফলাইন চালু
              </span>
            </div>
            <div className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2.5 text-emerald-50">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  মাসিক বেতন
                </span>
                <span className="font-semibold tabular-nums text-emerald-300">+৳২৫,০০০</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2.5 text-emerald-50">
                  <span className="h-2 w-2 rounded-full bg-rose-400" />
                  কাঁচাবাজার
                </span>
                <span className="font-semibold tabular-nums text-rose-300">-৳১,২৫০</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2.5 text-emerald-50">
                  <span className="h-2 w-2 rounded-full bg-rose-400" />
                  রিকশা ভাড়া
                </span>
                <span className="font-semibold tabular-nums text-rose-300">-৳৬০</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom calm note */}
        <div className="relative z-10 flex items-center gap-6 text-xs text-emerald-200/75 font-medium">
          <span>পিন লক সুরক্ষা</span>
          <span className="h-3 w-px bg-white/20" />
          <span>bKash/Nagad রিডার</span>
          <span className="h-3 w-px bg-white/20" />
          <span>বাংলা PDF রিপোর্ট</span>
        </div>
      </aside>

      {/* Right clean form area */}
      <main className="flex flex-col items-center justify-center p-5 sm:p-10 vellum-dots">
        <div className="w-full max-w-[420px] space-y-6">
          {/* Mobile brand mark */}
          <div className="flex lg:hidden items-center justify-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#06352e] text-brass-400 text-xl font-bold">
              ৳
            </div>
            <span className="text-xl font-bold text-[#0f1c19] dark:text-white">টাকাকথা</span>
          </div>

          <div className="text-center lg:text-left">
            <h1 className="text-2xl sm:text-3xl font-bold text-[#0f1c19] dark:text-white tracking-[-0.02em]">
              {title}
            </h1>
            <p className="mt-1.5 text-sm text-[#52635e] dark:text-slate-400">{subtitle}</p>
          </div>

          <Card className="p-6 sm:p-7 sheet-elevated rounded-2xl border-[#dde1d8] dark:border-[#20302e]">
            {children}
          </Card>
        </div>
      </main>
    </div>
  );
}

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { refetchAuth } = useAuth();
  const pushToast = useUiStore((s) => s.pushToast);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [needsTwoFactor, setNeedsTwoFactor] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ two_factor_required?: boolean }>('/auth/login', {
        method: 'POST',
        body: { email, password, two_factor_code: needsTwoFactor ? twoFactorCode : undefined },
      });
      if (res.two_factor_required) {
        setNeedsTwoFactor(true);
        return;
      }
      await refetchAuth();
      pushToast('success', 'সফলভাবে লগইন হয়েছে');
      navigate('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'লগইন করা যায়নি');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title={t('auth.loginTitle')} subtitle={t('auth.loginSubtitle')}>
      <form onSubmit={onSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-sm text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}
        <Field label={t('auth.email')}>
          <Input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </Field>
        <Field label={t('auth.password')}>
          <Input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
          />
        </Field>
        {needsTwoFactor && (
          <Field label={t('auth.twoFactorCode')} hint={t('auth.twoFactorHint')}>
            <Input
              type="text"
              required
              value={twoFactorCode}
              onChange={(e) => setTwoFactorCode(e.target.value)}
              placeholder="123456"
            />
          </Field>
        )}
        <Button type="submit" className="w-full" size="lg" loading={loading}>
          {needsTwoFactor ? t('auth.verifyButton') : t('auth.loginButton')}
        </Button>
        <div className="flex items-center justify-between text-xs pt-2 text-slate-500">
          <Link to="/forgot-password" className="hover:text-brand-600">
            {t('auth.forgotPassword')}
          </Link>
          <Link to="/register" className="font-medium text-brand-600 hover:text-brand-700">
            {t('auth.createAccountLink')}
          </Link>
        </div>
        <div className="text-center text-xs text-slate-500">
          <Link to="/restore-account" className="hover:text-brand-600">
            {t('auth.restoreAccountLink')}
          </Link>
        </div>
        <div className="mt-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 text-xs text-slate-500 dark:text-slate-400">
          ডেমো অ্যাকাউন্ট: <span className="font-mono text-slate-700 dark:text-slate-200">demo@aybay.local</span> / <span className="font-mono text-slate-700 dark:text-slate-200">password123</span>
        </div>
      </form>
    </AuthShell>
  );
}

export function RegisterPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { refetchAuth } = useAuth();
  const pushToast = useUiStore((s) => s.pushToast);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await apiRequest('/auth/register', {
        method: 'POST',
        body: { name, email, phone: phone || undefined, password, password_confirmation: passwordConfirmation },
      });
      await refetchAuth();
      pushToast('success', 'অ্যাকাউন্ট তৈরি হয়েছে');
      navigate('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'নিবন্ধন করা যায়নি');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title={t('auth.registerTitle')} subtitle={t('auth.registerSubtitle')}>
      <form onSubmit={onSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-sm text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}
        <Field label={t('auth.name')}>
          <Input required value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t('auth.email')}>
          <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </Field>
        <Field label={t('auth.phoneOptional')}>
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="017XXXXXXXX" />
        </Field>
        <Field label={t('auth.password')}>
          <Input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label={t('auth.confirmPassword')}>
          <Input type="password" required minLength={8} value={passwordConfirmation} onChange={(e) => setPasswordConfirmation(e.target.value)} />
        </Field>
        <Button type="submit" className="w-full" size="lg" loading={loading}>
          {t('auth.registerButton')}
        </Button>
        <p className="text-center text-xs text-slate-500 pt-1">
          {t('auth.alreadyHaveAccount')}{' '}
          <Link to="/login" className="font-medium text-brand-600 hover:text-brand-700">
            {t('auth.loginButton')}
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await apiRequest('/auth/forgot-password', { method: 'POST', body: { email } });
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'রিসেট লিংক পাঠানো যায়নি');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title={t('auth.forgotTitle')} subtitle={t('auth.forgotSubtitle')}>
      {sent ? (
        <div className="space-y-4 text-center">
          <p className="text-sm text-emerald-700 dark:text-emerald-300">
            {t('auth.forgotSent')}
          </p>
          <Link to="/login" className="inline-block text-sm font-medium text-brand-600">
            {t('auth.backToLogin')}
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <Field label={t('auth.email')}>
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Button type="submit" className="w-full" loading={loading}>
            {t('auth.sendResetLink')}
          </Button>
          <p className="text-center text-xs">
            <Link to="/login" className="text-slate-500 hover:text-brand-600">
              {t('auth.backToLogin')}
            </Link>
          </p>
        </form>
      )}
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const initialEmail = searchParams.get('email') || '';

  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      setError(t('auth.resetInvalidToken'));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await apiRequest('/auth/reset-password', {
        method: 'POST',
        body: {
          token,
          email: email.trim(),
          password,
          password_confirmation: passwordConfirmation,
        },
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('auth.resetInvalidToken'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title={t('auth.resetTitle')} subtitle={t('auth.resetSubtitle')}>
      {done ? (
        <div className="space-y-4 text-center">
          <p className="text-sm text-emerald-700 dark:text-emerald-300">
            {t('auth.resetSuccess')}
          </p>
          <Link to="/login" className="inline-block text-sm font-medium text-brand-600">
            {t('auth.backToLogin')}
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          {error && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-sm text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}
          <Field label={t('auth.email')}>
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label={t('auth.newPassword')}>
            <Input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Field label={t('auth.confirmPassword')}>
            <Input type="password" required minLength={8} value={passwordConfirmation} onChange={(e) => setPasswordConfirmation(e.target.value)} />
          </Field>
          <Button type="submit" className="w-full" loading={loading}>
            {t('auth.resetButton')}
          </Button>
          <p className="text-center text-xs">
            <Link to="/login" className="text-slate-500 hover:text-brand-600">
              {t('auth.backToLogin')}
            </Link>
          </p>
        </form>
      )}
    </AuthShell>
  );
}

export function RestoreAccountPage() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [restored, setRestored] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await apiRequest('/auth/restore-account', {
        method: 'POST',
        body: { email: email.trim(), password },
      });
      setRestored(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'অ্যাকাউন্ট পুনরুদ্ধার করা যায়নি');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title={t('auth.restoreTitle')} subtitle={t('auth.restoreSubtitle')}>
      {restored ? (
        <div className="space-y-4 text-center">
          <p className="text-sm text-emerald-700 dark:text-emerald-300">
            {t('auth.restoreSuccess')}
          </p>
          <Link to="/login" className="inline-block text-sm font-medium text-brand-600">
            {t('auth.backToLogin')}
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          {error && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-sm text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}
          <Field label={t('auth.email')}>
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label={t('auth.password')}>
            <Input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Button type="submit" className="w-full" loading={loading}>
            {t('auth.restoreButton')}
          </Button>
          <p className="text-center text-xs">
            <Link to="/login" className="text-slate-500 hover:text-brand-600">
              {t('auth.backToLogin')}
            </Link>
          </p>
        </form>
      )}
    </AuthShell>
  );
}
