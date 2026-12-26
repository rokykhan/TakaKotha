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

