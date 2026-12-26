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

