import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { UsersRound, Crown, Bell, Star, Check, Activity, Plus, Trash2 } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import type { AccountMember, ActivityLogItem, NotificationItem, PaginationMeta, PlanItem, StarEntry } from '@/types';
import { formatDateDisplay, formatDigits } from '@/lib/format';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState } from '@/components/EmptyState';
import { Modal } from '@/components/Modal';
import { Pagination } from '@/components/Pagination';
import { Badge, Button, Card, Field, Input, PageSkeleton, Select } from '@/components/ui';

export function FamilyPage() {
  const { user, activeAccount, refetchAuth } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();
  const accountId = activeAccount?.id;
  const isOwner = activeAccount?.role === 'owner';
  const canManage = isOwner || activeAccount?.role === 'admin';
  const urlInviteToken = searchParams.get('invite') || '';

  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'admin' | 'editor' | 'viewer'>('viewer');

  const membersQuery = useQuery({
    queryKey: ['members', accountId],
    enabled: Boolean(accountId),
    queryFn: () => apiRequest<{ data: AccountMember[] }>(`/accounts/${accountId}/members`),
  });

  const outgoingInvitesQuery = useQuery({
    queryKey: ['account-invitations', accountId],
    enabled: Boolean(accountId) && canManage,
    queryFn: () =>
      apiRequest<{
        data: { id: number; email: string; role: string; status: string; expires_at: string | null }[];
      }>(`/accounts/${accountId}/invitations`),
  });

  const incomingInvitesQuery = useQuery({
    queryKey: ['my-invitations'],
    queryFn: () =>
      apiRequest<{
        data: {
          id: number;
          token: string | null;
          requires_email_verification?: boolean;
          role: string;
          account: { id: number; name: string } | null;
          invited_by: { id: number; name: string; email: string } | null;
        }[];
      }>('/invitations'),
  });

  const updateRoleMutation = useMutation({
    mutationFn: ({ memberId, nextRole }: { memberId: number; nextRole: 'admin' | 'editor' | 'viewer' }) =>
      apiRequest(`/accounts/${accountId}/members/${memberId}`, {
        method: 'PUT',
        body: { role: nextRole },
      }),
    onSuccess: () => {
      pushToast('success', 'সদস্যের ভূমিকা আপডেট হয়েছে');
      queryClient.invalidateQueries({ queryKey: ['members', accountId] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'আপডেট করা যায়নি'),
  });

  const removeMemberMutation = useMutation({
    mutationFn: (memberId: number) =>
      apiRequest(`/accounts/${accountId}/members/${memberId}`, { method: 'DELETE' }),
    onSuccess: async (_res, memberId) => {
      pushToast('success', memberId === user?.id ? 'আপনি অ্যাকাউন্ট থেকে বের হয়েছেন' : 'সদস্য অপসারণ করা হয়েছে');
      queryClient.invalidateQueries({ queryKey: ['members', accountId] });
      if (memberId === user?.id) {
        await refetchAuth();
      }
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'অপসারণ করা যায়নি'),
  });

  const inviteMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/accounts/${accountId}/invitations`, {
        method: 'POST',
        body: { email: email.trim(), role },
      }),
    onSuccess: () => {
      pushToast('success', 'আমন্ত্রণ পাঠানো হয়েছে। যোগদানের জন্য অনুমোদন প্রয়োজন।');
      setInviteOpen(false);
      setEmail('');
      queryClient.invalidateQueries({ queryKey: ['members', accountId] });
      queryClient.invalidateQueries({ queryKey: ['account-invitations', accountId] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'আমন্ত্রণ পাঠানো যায়নি'),
  });

  const revokeMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/accounts/${accountId}/invitations/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      pushToast('success', 'আমন্ত্রণ বাতিল করা হয়েছে');
      queryClient.invalidateQueries({ queryKey: ['account-invitations', accountId] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'বাতিল করা যায়নি'),
  });

  const respondMutation = useMutation({
    mutationFn: ({ token, action }: { token: string; action: 'accept' | 'decline' }) =>
      apiRequest(`/invitations/${token}/${action}`, { method: 'POST' }),
    onSuccess: async (_res, vars) => {
      pushToast('success', vars.action === 'accept' ? 'আমন্ত্রণ গ্রহণ করা হয়েছে' : 'আমন্ত্রণ প্রত্যাখ্যান করা হয়েছে');
      queryClient.invalidateQueries({ queryKey: ['my-invitations'] });
      await refetchAuth();
      queryClient.invalidateQueries({ queryKey: ['members', accountId] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'কাজটি সম্পন্ন করা যায়নি'),
  });

  const members = membersQuery.data?.data ?? [];
  const outgoing = outgoingInvitesQuery.data?.data ?? [];
  const incoming = incomingInvitesQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="ফ্যামিলি ম্যানেজমেন্ট"
        subtitle="পরিবারের সদস্য বা টিমমেটদের সাথে নির্বাচিত অ্যাকাউন্ট শেয়ার করুন"
        actions={
          canManage ? (
            <Button onClick={() => setInviteOpen(true)}>
              <Plus className="h-4 w-4" />
              সদস্য আমন্ত্রণ করুন
            </Button>
          ) : undefined
        }
      />

      {urlInviteToken && (
        <Card className="p-5 space-y-3 border-brand-300 dark:border-brand-700 bg-brand-50/40 dark:bg-brand-900/10">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            ইমেইল লিংক থেকে একটি আমন্ত্রণ পাওয়া গেছে। গ্রহণ বা প্রত্যাখ্যান করবেন?
          </p>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={() => {
                respondMutation.mutate({ token: urlInviteToken, action: 'accept' });
                setSearchParams({});
              }}
              loading={respondMutation.isPending}
            >
              গ্রহণ করুন
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                respondMutation.mutate({ token: urlInviteToken, action: 'decline' });
                setSearchParams({});
              }}
              loading={respondMutation.isPending}
            >
              প্রত্যাখ্যান
            </Button>
          </div>
        </Card>
      )}

      {incoming.length > 0 && (
        <Card className="p-5 space-y-3 border-brand-200 dark:border-brand-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            আপনার জন্য অপেক্ষমাণ আমন্ত্রণসমূহ
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {incoming.map((inv) => (
              <div key={inv.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {inv.account?.name || 'অ্যাকাউন্ট'}
                  </p>
                  <p className="text-xs text-slate-500">
                    আমন্ত্রণকারী: {inv.invited_by?.name || inv.invited_by?.email || '—'} • ভূমিকা: {inv.role}
                  </p>
                </div>
                {inv.token ? (
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      onClick={() => respondMutation.mutate({ token: inv.token!, action: 'accept' })}
                      loading={respondMutation.isPending}
                    >
                      গ্রহণ করুন
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => respondMutation.mutate({ token: inv.token!, action: 'decline' })}
                      loading={respondMutation.isPending}
                    >
                      প্রত্যাখ্যান
                    </Button>
                  </div>
                ) : (
                  <p className="text-xs text-amber-600 dark:text-amber-400">
                    ইমেইলে পাঠানো লিংকে ক্লিক করে গ্রহণ করুন
                  </p>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {membersQuery.isLoading ? (
        <PageSkeleton cards={1} />
      ) : members.length <= 1 ? (
        <EmptyState
          icon={<UsersRound className="h-7 w-7" />}
          title="কোনো সক্রিয় ফ্যামিলি সদস্য নেই"
          description="একসাথে হিসাব রাখতে পরিবারের সদস্য বা হিসাবরক্ষককে আমন্ত্রণ জানান।"
          action={canManage ? <Button onClick={() => setInviteOpen(true)}>আমন্ত্রণ পাঠান</Button> : undefined}
        />
      ) : (
        <Card className="divide-y divide-slate-100 dark:divide-slate-800">
          {members.map((m) => {
            const isTargetOwner = m.role === 'owner';
            const isSelf = m.user_id === user?.id;
            const canEditRole = canManage && !isTargetOwner && (isOwner || m.role !== 'admin');
            const canRemove = (!isTargetOwner && isSelf) || canEditRole;

            return (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">{m.name}</p>
                  <p className="text-xs text-slate-500">{m.email}</p>
                </div>
                <div className="flex items-center gap-2">
                  {canEditRole ? (
                    <Select
                      value={m.role}
                      onChange={(e) =>
                        updateRoleMutation.mutate({
                          memberId: m.user_id,
                          nextRole: e.target.value as 'admin' | 'editor' | 'viewer',
                        })
                      }
                      className="w-32 py-1 text-xs"
                    >
                      <option value="viewer">Viewer</option>
                      <option value="editor">Editor</option>
                      {isOwner && <option value="admin">Admin</option>}
                    </Select>
                  ) : (
                    <Badge tone="brand" className="capitalize">{m.role}</Badge>
                  )}
                  {canRemove && (
                    <button
                      type="button"
                      onClick={() => removeMemberMutation.mutate(m.user_id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30 cursor-pointer"
                      title={isSelf ? 'Leave account' : 'Remove member'}
                      aria-label={isSelf ? 'Leave account' : 'Remove member'}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </Card>
      )}

      {canManage && outgoing.length > 0 && (
        <Card className="p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            পাঠানো অপেক্ষমাণ আমন্ত্রণসমূহ
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            {outgoing.map((inv) => (
              <div key={inv.id} className="flex items-center justify-between gap-2 py-2.5">
                <div>
                  <p className="font-medium text-slate-900 dark:text-slate-100">{inv.email}</p>
                  <p className="text-xs text-slate-500 capitalize">{inv.role}</p>
                </div>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => revokeMutation.mutate(inv.id)}
                  loading={revokeMutation.isPending}
                >
                  বাতিল
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="সদস্য আমন্ত্রণ করুন" maxWidthClass="max-w-md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            inviteMutation.mutate();
          }}
          className="space-y-4"
        >
          <Field label="ইমেইল ঠিকানা">
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="ভূমিকা (Role)">
            <Select value={role} onChange={(e) => setRole(e.target.value as 'admin' | 'editor' | 'viewer')}>
              <option value="viewer">Viewer (শুধু দেখবে)</option>
              <option value="editor">Editor (যোগ ও সম্পাদনা)</option>
              <option value="admin">Admin (পূর্ণ নিয়ন্ত্রণ)</option>
            </Select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setInviteOpen(false)}>বাতিল</Button>
            <Button type="submit" loading={inviteMutation.isPending}>পাঠান</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

const PREMIUM_FEATURES: { label: string; free: boolean; premium: boolean }[] = [
  { label: 'আয় ব্যয় ট্র্যাকার', free: true, premium: true },
  { label: 'মাসিক রিপোর্ট', free: true, premium: true },
  { label: 'আয় ব্যয় ফিল্টার', free: true, premium: true },
  { label: 'পার্সেন্টেজ বার', free: true, premium: true },
  { label: 'প্রোফাইল', free: true, premium: true },
  { label: 'Qora দিয়ে লাইভ সাপোর্ট', free: true, premium: true },
  { label: 'স্টার জমিয়ে প্রিমিয়াম', free: true, premium: true },
  { label: 'কম্পিউটার থেকে ব্যবহার', free: true, premium: true },
  { label: 'মাল্টি একাউন্ট', free: false, premium: true },
  { label: 'কুইক এন্ট্রি', free: false, premium: true },
  { label: 'রিপিট', free: false, premium: true },
  { label: 'পাবো দিবো (প্রিমিয়ামে আনলিমিটেড)', free: false, premium: true },
  { label: 'পাবো দিবোর হিসাব পাঠানো', free: false, premium: true },
  { label: 'আয় ব্যয় গ্রাফ', free: false, premium: true },
  { label: 'সঞ্চয় ট্র্যাকার', free: false, premium: true },
  { label: 'বাজেট ম্যানেজমেন্ট', free: false, premium: true },
  { label: 'রিপোর্ট কাস্টমাইজেশন', free: false, premium: true },
  { label: 'বাৎসরিক রিপোর্ট', free: false, premium: true },
  { label: 'ওয়ালেট', free: false, premium: true },
  { label: 'মাল্টি কারেন্সি এন্ট্রি', free: false, premium: true },
  { label: 'নোট', free: false, premium: true },
  { label: 'রসিদের ছবি', free: false, premium: true },
  { label: 'ক্যাটাগরির আইকন ও ইমোজি', free: false, premium: true },
  { label: 'সাব ক্যাটাগরি', free: false, premium: true },
  { label: 'টাস্ক ম্যানেজমেন্ট', free: false, premium: true },
  { label: 'সিকিউরিটি পিন', free: false, premium: true },
  { label: 'হোম উইজেট', free: false, premium: true },
  { label: 'ডার্ক মোড', free: false, premium: true },
  { label: 'বিজ্ঞাপন মুক্ত', free: false, premium: true },
  { label: 'আনলিমিটেড ট্রানজেকশন', free: false, premium: true },
];

const GATEWAY_LABELS: Record<string, string> = {
  bkash: 'বিকাশ (bKash)',
  nagad: 'নগদ (Nagad)',
  card: 'কার্ড (Card)',
  bank: 'ব্যাংক (Bank)',
};

export function PremiumPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const numeralStyle = useUiStore((s) => s.numeralStyle);
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState(false);
  const [selectedSlug, setSelectedSlug] = useState('yearly');
  const [gateway, setGateway] = useState<'bkash' | 'nagad' | 'card' | 'bank'>('bkash');
  const [tick, setTick] = useState(0);

  const overviewQuery = useQuery({
    queryKey: ['billing-overview'],
    queryFn: () =>
      apiRequest<{
        billing_enabled: boolean;
        gateways: string[];
        catalog: {
          slug: string;
          name: string;
          name_bn: string;
          price: number;
          monthly_text_bn: string;
          badge_bn: string | null;
          duration_months: number | null;
        }[];
        subscription: {
          plan_slug: string;
          plan_expires_at: string | null;
          trial_started: boolean;
          trial_ends_at: string | null;
          is_trial_active: boolean;
          remaining_seconds: number;
        };
      }>('/billing/overview'),
  });

  const startTrialMutation = useMutation({
    mutationFn: () => apiRequest<{ message: string }>('/billing/trial/start', { method: 'POST' }),
    onSuccess: (res) => {
      pushToast('success', res.message || '৭ দিনের ফ্রি ট্রায়াল শুরু হয়েছে');
      queryClient.invalidateQueries({ queryKey: ['billing-overview'] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'ট্রায়াল শুরু করা যায়নি'),
  });

  const checkoutMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ message: string; data?: { transaction_ref: string } }>('/billing/checkout', {
        method: 'POST',
        body: { plan_slug: selectedSlug, gateway },
      }),
    onSuccess: (res) => {
      pushToast('success', res.data?.transaction_ref ? `${res.message} (${res.data.transaction_ref})` : res.message);
      queryClient.invalidateQueries({ queryKey: ['billing-overview'] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'পেমেন্ট শুরু করা যায়নি'),
  });

  const sub = overviewQuery.data?.subscription;
  const trialEndsMs = sub?.trial_ends_at ? new Date(sub.trial_ends_at).getTime() : 0;

  React.useEffect(() => {
    if (!sub?.is_trial_active) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [sub?.is_trial_active]);

  // Live countdown breakdown (recomputes each tick)
  const diffSec = sub?.is_trial_active && trialEndsMs > 0
    ? Math.max(0, Math.floor((trialEndsMs - Date.now()) / 1000))
    : 0;
  void tick;
  const daysLeft = Math.floor(diffSec / 86400);
  const hoursLeft = Math.floor((diffSec % 86400) / 3600);
  const minsLeft = Math.floor((diffSec % 3600) / 60);
  const secsLeft = diffSec % 60;

  const billingEnabled = Boolean(overviewQuery.data?.billing_enabled);
  const catalog = overviewQuery.data?.catalog ?? [];
  const visibleFeatures = expanded ? PREMIUM_FEATURES : PREMIUM_FEATURES.slice(0, 12);

  return (
    <div>
      {overviewQuery.isLoading ? (
        <PageSkeleton cards={2} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] xl:grid-cols-[1fr_360px] gap-6 items-start">
          {/* Left: Feature Comparison Matrix */}
          <Card className="overflow-hidden">
            <div className="grid grid-cols-[1fr_64px_76px] items-center px-5 py-3.5 bg-slate-50/80 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800 text-xs font-bold">
              <span className="text-slate-700 dark:text-slate-200">ফিচার সমূহ</span>
              <span className="text-center text-emerald-600">ফ্রি</span>
              <span className="text-center text-orange-500">প্রিমিয়াম</span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {visibleFeatures.map((f) => (
                <div key={f.label} className="grid grid-cols-[1fr_64px_76px] items-center px-5 py-3 text-sm">
                  <span className="font-medium text-slate-800 dark:text-slate-100">{f.label}</span>
                  <div className="flex justify-center">
                    {f.free ? (
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white">
                        <Check className="h-3 w-3 stroke-[3]" />
                      </span>
                    ) : (
                      <span className="flex h-5 w-5 items-center justify-center rounded-full border border-slate-300 dark:border-slate-600 text-slate-400 text-[10px]">
                        ×
                      </span>
                    )}
                  </div>
                  <div className="flex justify-center">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-orange-500 text-white">
                      <Check className="h-3 w-3 stroke-[3]" />
                    </span>
                  </div>
                </div>
              ))}
            </div>
            <div className="p-3 text-center border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg bg-brand-50 dark:bg-brand-900/30 px-4 py-1.5 text-xs font-semibold text-brand-800 dark:text-brand-200 hover:bg-brand-100 cursor-pointer"
              >
                {expanded ? 'কম দেখুন ▲' : 'আরও দেখুন ▼'}
              </button>
            </div>
          </Card>

          {/* Right: Trial Countdown Card + Plans Card */}
          <aside className="space-y-4 lg:sticky lg:top-[96px]">
            {/* Vibrant Orange Trial Card */}
            <div className="relative overflow-hidden rounded-2xl taka-guilloche text-white p-6 text-center space-y-4 shadow-xl shadow-[#06352e]/20">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-brass-400 text-[#06352e] shadow-md">
                <Crown className="h-6 w-6" />
              </div>
              {sub?.is_trial_active ? (
                <>
                  <div>
                    <h3 className="text-lg font-bold">আপনি ফ্রি ট্রায়াল নিয়েছেন</h3>
                    <p className="text-xs text-orange-100 mt-0.5">
                      {formatDigits(daysLeft, numeralStyle)} দিন বাকি
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white text-slate-900 p-3.5 shadow-inner">
                    <p className="text-[11px] font-medium text-orange-500 mb-2">মেয়াদ শেষ হতে বাকি</p>
                    <div className="grid grid-cols-4 gap-2">
                      {[
                        { val: daysLeft, label: 'দিন' },
                        { val: hoursLeft, label: 'ঘণ্টা' },
                        { val: minsLeft, label: 'মিনিট' },
                        { val: secsLeft, label: 'সেকেন্ড' },
                      ].map((u) => (
                        <div key={u.label} className="rounded-xl bg-orange-50 py-2">
                          <p className="text-lg font-bold text-orange-600 tabular-nums">
                            {formatDigits(String(u.val).padStart(2, '0'), numeralStyle)}
                          </p>
                          <p className="text-[10px] text-orange-500">{u.label}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <h3 className="text-lg font-bold">
                      {sub?.trial_started ? 'আপনার ট্রায়াল শেষ হয়েছে' : '৭ দিনের ফ্রি প্রিমিয়াম ট্রায়াল'}
                    </h3>
                    <p className="text-xs text-orange-100 mt-1">
                      সব প্রিমিয়াম ফিচার বিনামূল্যে ব্যবহার করে দেখুন।
                    </p>
                  </div>
                  {!sub?.trial_started && (
                    <Button
                      onClick={() => startTrialMutation.mutate()}
                      loading={startTrialMutation.isPending}
                      className="w-full bg-white text-orange-600 hover:bg-orange-50 font-bold"
                    >
                      ফ্রি ট্রায়াল শুরু করুন
                    </Button>
                  )}
                </>
              )}
            </div>

            {/* Plans & Payment Gateways Card */}
            <Card className="p-5 space-y-3.5">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">প্রিমিয়াম কিনুন</h3>
                <p className="text-xs text-slate-500">সব প্রিমিয়াম ফিচার খুলে যাবে।</p>
              </div>
              <div className="space-y-2">
                {catalog.map((plan) => {
                  const selected = selectedSlug === plan.slug;
                  return (
                    <button
                      key={plan.slug}
                      type="button"
                      onClick={() => setSelectedSlug(plan.slug)}
                      className={`w-full rounded-2xl border p-3.5 flex items-center justify-between text-left transition-all cursor-pointer ${
                        selected
                          ? 'border-brand-600 bg-brand-50/70 dark:bg-brand-900/25 ring-1 ring-brand-600'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div>
                        <p className="font-bold text-sm text-slate-900 dark:text-slate-100">{plan.name_bn}</p>
                        <p className="text-[11px] text-slate-500">{plan.monthly_text_bn}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-slate-900 dark:text-white">
                          ৳{formatDigits(plan.price, numeralStyle)}
                        </p>
                        {plan.badge_bn && (
                          <span className="text-[10px] font-semibold text-brand-700 dark:text-brand-300">
                            {plan.badge_bn}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-1.5 pt-1">
                {(['bkash', 'nagad', 'card', 'bank'] as const).map((gw) => (
                  <button
                    key={gw}
                    type="button"
                    onClick={() => setGateway(gw)}
                    className={`rounded-xl border py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                      gateway === gw
                        ? 'border-orange-500 bg-orange-50 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {GATEWAY_LABELS[gw]}
                  </button>
                ))}
              </div>

              <Button
                className="w-full bg-orange-500 hover:bg-orange-600 text-white font-bold"
                loading={checkoutMutation.isPending}
                onClick={() => checkoutMutation.mutate()}
              >
                <Crown className="h-4 w-4" />
                প্রিমিয়াম কিনুন
              </Button>
              <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                {billingEnabled
                  ? 'পেমেন্ট মেথড: বিকাশ, নগদ, কার্ড ও ব্যাংক।'
                  : 'অনলাইন পেমেন্ট গেটওয়ে (bKash/Nagad/Card/Bank) বর্তমানে বন্ধ আছে — চালু করতে সার্ভারে BILLING_ENABLED=true সেট করুন।'}
              </p>
            </Card>
          </aside>
        </div>
      )}
    </div>
  );
}

export function NotificationsPage() {
  const locale = useUiStore((s) => s.locale);
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ['notifications', page],
    queryFn: () =>
      apiRequest<{ data: NotificationItem[]; unread_count: number; meta?: PaginationMeta }>(
        `/notifications?page=${page}`
      ),
  });

  const readAllMutation = useMutation({
    mutationFn: () => apiRequest('/notifications/read-all', { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['notifications-unread'] });
    },
  });

  const items = query.data?.data ?? [];

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="নোটিফিকেশন"
        actions={
          items.length > 0 ? (
            <Button variant="secondary" size="sm" onClick={() => readAllMutation.mutate()}>
              সব পড়া হয়েছে চিহ্নিত করুন
            </Button>
          ) : undefined
        }
      />
      {query.isLoading ? (
        <PageSkeleton cards={1} />
      ) : items.length === 0 ? (
        <EmptyState icon={<Bell className="h-7 w-7" />} title="কোনো নোটিফিকেশন নেই" />
      ) : (
        <>
          <Card className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((n) => (
              <div key={n.id} className={`p-4 ${!n.read_at ? 'bg-brand-50/40 dark:bg-brand-900/10' : ''}`}>
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-sm text-slate-900 dark:text-slate-100">{n.title}</p>
                  <span className="text-xs text-slate-400">{formatDateDisplay(n.created_at, locale)}</span>
                </div>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{n.body}</p>
              </div>
            ))}
          </Card>
          <Pagination meta={query.data?.meta} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}

export function StarsPage() {
  const locale = useUiStore((s) => s.locale);
  const numeralStyle = useUiStore((s) => s.numeralStyle);
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['stars', page],
    queryFn: () =>
      apiRequest<{ balance: number; data: StarEntry[]; meta?: PaginationMeta }>(
        `/stars?page=${page}`
      ),
  });

  const entries = query.data?.data ?? [];

  return (
    <div className="max-w-3xl">
      <PageHeader title="স্টার ব্যালেন্স" subtitle="SMS তাগাদা, রিওয়ার্ড ও রেফারেল ক্রেডিটের হিসাব" />
      <div className="relative overflow-hidden rounded-2xl taka-guilloche text-white p-6 mb-6 shadow-xl shadow-[#06352e]/15">
        <span aria-hidden="true" className="pointer-events-none select-none absolute -bottom-8 -right-3 text-[120px] font-bold leading-none text-white/[0.045]">★</span>
        <div className="relative z-10 flex items-center gap-2 text-brass-300 text-sm font-medium">
          <Star className="h-4 w-4 fill-brass-300 text-brass-300" />
          বর্তমান স্টার ব্যালেন্স
        </div>
        <p className="relative z-10 mt-2 text-4xl font-bold tabular-nums">{formatDigits(query.data?.balance ?? 0, numeralStyle)}</p>
      </div>
      {entries.length === 0 ? (
        <EmptyState icon={<Star className="h-7 w-7" />} title="এখনো কোনো স্টার লেনদেন নেই" />
      ) : (
        <>
          <Card className="divide-y divide-slate-100 dark:divide-slate-800">
            {entries.map((e) => (
              <div key={e.id} className="flex items-center justify-between px-5 py-3.5 text-sm">
                <div>
                  <p className="font-medium text-slate-900 dark:text-slate-100">{e.reason}</p>
                  <p className="text-xs text-slate-400">{formatDateDisplay(e.created_at, locale)}</p>
                </div>
                <span className={`font-bold ${e.delta >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {e.delta >= 0 ? '+' : ''}{formatDigits(e.delta, numeralStyle)}
                </span>
              </div>
            ))}
          </Card>
          <Pagination meta={query.data?.meta} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}

export function ActivityPage() {
  const locale = useUiStore((s) => s.locale);
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['activity', page],
    queryFn: () =>
      apiRequest<{ data: ActivityLogItem[]; meta?: PaginationMeta }>(`/activity?page=${page}`),
  });
  const logs = query.data?.data ?? [];

  return (
    <div className="max-w-3xl">
      <PageHeader title="অ্যাক্টিভিটি লগ" backTo="/settings" />
      {query.isLoading ? (
        <PageSkeleton cards={1} />
      ) : logs.length === 0 ? (
        <EmptyState icon={<Activity className="h-7 w-7" />} title="কোনো অ্যাক্টিভিটি রেকর্ড নেই" />
      ) : (
        <>
          <Card className="divide-y divide-slate-100 dark:divide-slate-800">
            {logs.map((l) => (
              <div key={l.id} className="flex items-center justify-between px-5 py-3.5 text-sm">
                <span className="font-medium text-slate-800 dark:text-slate-200">{l.action}</span>
                <span className="text-xs text-slate-400">{formatDateDisplay(l.created_at, locale)}</span>
              </div>
            ))}
          </Card>
          <Pagination meta={query.data?.meta} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}
