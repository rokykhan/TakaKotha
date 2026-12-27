import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Shield, KeyRound, Smartphone } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import { PageHeader } from '@/components/PageHeader';
import { Badge, Button, Card, Field, Input } from '@/components/ui';

export function SecurityPage() {
  const { user, refetchAuth } = useAuth();
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [twoFactorPassword, setTwoFactorPassword] = useState('');
  const [setupData, setSetupData] = useState<{ secret: string; otpauth_url: string; recovery_codes: string[] } | null>(null);
  const [otpCode, setOtpCode] = useState('');

  const securityQuery = useQuery({
    queryKey: ['security'],
    queryFn: () =>
      apiRequest<{
        email: string;
        phone: string | null;
        two_factor_enabled: boolean;
        login_methods: { provider: string; linked: boolean }[];
      }>('/security'),
  });

  const passwordMutation = useMutation({
    mutationFn: () =>
      apiRequest('/security/password', {
        method: 'PUT',
        body: {
          current_password: currentPassword,
          password: newPassword,
          password_confirmation: confirmPassword,
        },
      }),
    onSuccess: () => {
      pushToast('success', 'পাসওয়ার্ড পরিবর্তন হয়েছে');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'পরিবর্তন করা যায়নি'),
  });

  const enable2faMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ secret: string; otpauth_url: string; recovery_codes: string[] }>('/security/2fa/enable', {
        method: 'POST',
        body: { password: twoFactorPassword },
      }),
    onSuccess: (res) => {
      setSetupData(res);
      setTwoFactorPassword('');
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'চালু করা যায়নি'),
  });

  const confirm2faMutation = useMutation({
    mutationFn: () =>
      apiRequest('/security/2fa/confirm', { method: 'POST', body: { code: otpCode } }),
    onSuccess: async () => {
      pushToast('success', '২-ধাপ যাচাইকরণ (2FA) সক্রিয় হয়েছে');
      setSetupData(null);
      setOtpCode('');
      await refetchAuth();
      queryClient.invalidateQueries({ queryKey: ['security'] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'কোড সঠিক নয়'),
  });

  const disable2faMutation = useMutation({
    mutationFn: () =>
      apiRequest('/security/2fa', {
        method: 'DELETE',
        body: { password: twoFactorPassword },
      }),
    onSuccess: async () => {
      pushToast('success', '২-ধাপ যাচাইকরণ বন্ধ করা হয়েছে');
      setTwoFactorPassword('');
      await refetchAuth();
      queryClient.invalidateQueries({ queryKey: ['security'] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'বন্ধ করা যায়নি'),
  });

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="লগইন ও নিরাপত্তা"
        subtitle="পাসওয়ার্ড, লগইন পদ্ধতি ও ২-ধাপ যাচাইকরণ পরিচালনা করুন"
        backTo="/settings/account"
      />

      <div className="space-y-5">
        {/* Login methods */}
        <Card className="p-5 space-y-3">
          <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
            <Shield className="h-5 w-5 text-brand-600" />
            লগইন পদ্ধতি
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            <div className="flex items-center justify-between py-2.5">
              <span>ইমেইল ({securityQuery.data?.email || user?.email})</span>
              <Badge tone="emerald">সংযুক্ত</Badge>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <span>ফোন নম্বর ({securityQuery.data?.phone || 'যোগ করা হয়নি'})</span>
              <Badge tone={securityQuery.data?.phone ? 'emerald' : 'slate'}>
                {securityQuery.data?.phone ? 'সংযুক্ত' : 'অসংযুক্ত'}
              </Badge>
            </div>
          </div>
        </Card>

        {/* Password */}
        <Card className="p-5">
          <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100 mb-4">
            <KeyRound className="h-5 w-5 text-brand-600" />
            পাসওয়ার্ড পরিবর্তন
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              passwordMutation.mutate();
            }}
            className="space-y-4 max-w-md"
          >
            <Field label="বর্তমান পাসওয়ার্ড">
              <Input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
            </Field>
            <Field label="নতুন পাসওয়ার্ড">
              <Input type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            </Field>
            <Field label="নতুন পাসওয়ার্ড নিশ্চিত করুন">
              <Input type="password" required minLength={8} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
            </Field>
            <Button type="submit" loading={passwordMutation.isPending}>
              পাসওয়ার্ড আপডেট করুন
            </Button>
          </form>
        </Card>

        {/* Optional 2-step verification */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
              <Smartphone className="h-5 w-5 text-brand-600" />
              ২-ধাপ যাচাইকরণ (2FA / TOTP)
            </div>
            <Badge tone={user?.two_factor_enabled ? 'emerald' : 'slate'}>
              {user?.two_factor_enabled ? 'সক্রিয়' : 'নিষ্ক্রিয়'}
            </Badge>
          </div>
          <p className="text-sm text-slate-500">
            Google Authenticator বা যেকোনো TOTP অ্যাপ দিয়ে অতিরিক্ত নিরাপত্তা স্তর যোগ করুন।
          </p>
          {user?.two_factor_enabled ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                disable2faMutation.mutate();
              }}
              className="space-y-3 max-w-sm"
            >
              <Field label="বর্তমান পাসওয়ার্ড নিশ্চিত করুন">
                <Input
                  type="password"
                  required
                  value={twoFactorPassword}
                  onChange={(e) => setTwoFactorPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </Field>
              <Button type="submit" variant="danger" size="sm" loading={disable2faMutation.isPending}>
                2FA বন্ধ করুন
              </Button>
            </form>
          ) : setupData ? (
            <div className="space-y-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 p-4 text-sm">
              <p className="font-medium">আপনার অথেনটিকেটর অ্যাপে এই সিক্রেট কী যোগ করুন:</p>
              <code className="block rounded-lg bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs break-all">
                {setupData.secret}
              </code>
              <p className="text-xs text-slate-500">রিকভারি কোডসমূহ (নিরাপদ স্থানে রাখুন):</p>
              <div className="grid grid-cols-2 gap-1.5 font-mono text-xs">
                {setupData.recovery_codes.map((c) => (
                  <div key={c} className="rounded bg-white dark:bg-slate-950 px-2 py-1">{c}</div>
                ))}
              </div>
              <div className="flex items-end gap-2 pt-2">
                <Field label="৬ সংখ্যার কোড">
                  <Input value={otpCode} onChange={(e) => setOtpCode(e.target.value)} placeholder="123456" maxLength={6} />
                </Field>
                <Button onClick={() => confirm2faMutation.mutate()} loading={confirm2faMutation.isPending}>
                  নিশ্চিত করুন
                </Button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                enable2faMutation.mutate();
              }}
              className="space-y-3 max-w-sm"
            >
              <Field label="বর্তমান পাসওয়ার্ড নিশ্চিত করুন">
                <Input
                  type="password"
                  required
                  value={twoFactorPassword}
                  onChange={(e) => setTwoFactorPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </Field>
              <Button type="submit" loading={enable2faMutation.isPending}>
                2FA চালু করুন
              </Button>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
