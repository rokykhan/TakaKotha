import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiRequest, ApiError } from '@/lib/api';
import { useAuth } from './AuthContext';
import { Button, Card, Field, Input } from '@/components/ui';
import { useUiStore } from '@/stores/uiStore';

function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f6f7f5] dark:bg-[#0b1116] ledger-grid p-4 sm:p-8">
      <div className="w-full max-w-[920px] grid grid-cols-1 md:grid-cols-[1fr_420px] gap-8 md:gap-12 items-center">
        {/* Left editorial ledger identity */}
        <div className="text-center md:text-left space-y-4">
          <div className="inline-flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-brand-700 text-white text-2xl font-bold">
              ৳
            </div>
            <div className="text-left">
              <p className="text-lg font-bold text-[#101820] dark:text-white leading-tight">টাকাকথা</p>
              <p className="text-xs text-[#52606d] dark:text-slate-400">প্রতিদিনের হিসাব খাতা</p>
            </div>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold text-[#101820] dark:text-white tracking-[-0.02em] leading-[1.2] max-w-md mx-auto md:mx-0">
            {title}
          </h1>
          <p className="text-[15px] text-[#52606d] dark:text-slate-400 leading-relaxed max-w-sm mx-auto md:mx-0">
            {subtitle}
          </p>
          <div className="hidden md:flex items-center gap-5 pt-4 border-t border-[#e2e6e0] dark:border-[#24303a] text-xs font-medium text-[#52606d] dark:text-slate-400">
            <span>আয় ও ব্যয়</span>
            <span className="h-3 w-px bg-[#d6dbd4] dark:bg-[#2c3a46]" />
            <span>বাকি ও পাওনা</span>
            <span className="h-3 w-px bg-[#d6dbd4] dark:bg-[#2c3a46]" />
            <span>অফলাইনেও চলে</span>
          </div>
        </div>

        {/* Right clean form sheet */}
        <Card className="p-6 sm:p-7 border-[#d6dbd4] dark:border-[#24303a]">{children}</Card>
      </div>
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
