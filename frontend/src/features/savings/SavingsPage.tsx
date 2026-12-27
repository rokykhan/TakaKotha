import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, PiggyBank, Trash2, ArrowDownCircle, ArrowUpCircle } from 'lucide-react';
import { apiRequest, ApiError, makeIdempotencyKey } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import type { PaginationMeta, SavingsGoal, Wallet } from '@/types';
import { formatDateDisplay, formatDigits } from '@/lib/format';
import { MoneyText } from '@/components/MoneyText';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState } from '@/components/EmptyState';
import { Modal } from '@/components/Modal';
import { Pagination } from '@/components/Pagination';
import { Button, Card, ErrorState, Field, Input, PageSkeleton, Select, Textarea } from '@/components/ui';
import { AmountInput } from '@/components/AmountInput';
import { evaluateAmount } from '@/lib/calc';

export function SavingsPage() {
  const { activeAccount, currencySymbol } = useAuth();
  const locale = useUiStore((s) => s.locale);
  const numeralStyle = useUiStore((s) => s.numeralStyle);
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();
  const accountId = activeAccount?.id;

  const [createOpen, setCreateOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [name, setName] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [notes, setNotes] = useState('');

  const [contribGoal, setContribGoal] = useState<SavingsGoal | null>(null);
  const [contribType, setContribType] = useState<'deposit' | 'withdraw'>('deposit');
  const [contribAmount, setContribAmount] = useState('');
  const [contribWalletId, setContribWalletId] = useState('');

  const goalsQuery = useQuery({
    queryKey: ['savings', accountId, page],
    enabled: Boolean(accountId),
    queryFn: () =>
      apiRequest<{ data: SavingsGoal[]; meta?: PaginationMeta }>(
        `/accounts/${accountId}/savings?page=${page}`
      ),
  });

  const walletsQuery = useQuery({
    queryKey: ['wallets', accountId],
    enabled: Boolean(accountId),
    queryFn: () => apiRequest<{ data: Wallet[] }>(`/accounts/${accountId}/wallets`),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/accounts/${accountId}/savings`, {
        method: 'POST',
        body: {
          name: name.trim(),
          target_amount: targetAmount ? Number(evaluateAmount(targetAmount)) : null,
          target_date: targetDate || null,
          notes: notes.trim() || null,
        },
      }),
    onSuccess: () => {
      pushToast('success', 'সঞ্চয়ের খাত যোগ হয়েছে');
      setCreateOpen(false);
      setName('');
      setTargetAmount('');
      setTargetDate('');
      setNotes('');
      queryClient.invalidateQueries({ queryKey: ['savings', accountId] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'তৈরি করা যায়নি'),
  });

  const contribMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/accounts/${accountId}/savings/${contribGoal?.id}/contributions`, {
        method: 'POST',
        idempotencyKey: makeIdempotencyKey(),
        body: {
          type: contribType,
          amount: Number(evaluateAmount(contribAmount)),
          wallet_id: contribWalletId ? Number(contribWalletId) : null,
        },
      }),
    onSuccess: () => {
      pushToast('success', contribType === 'deposit' ? 'সঞ্চয়ে জমা হয়েছে' : 'সঞ্চয় থেকে উত্তোলন হয়েছে');
      setContribGoal(null);
      setContribAmount('');
      queryClient.invalidateQueries({ queryKey: ['savings', accountId] });
      queryClient.invalidateQueries({ queryKey: ['wallets', accountId] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'আপডেট করা যায়নি'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/accounts/${accountId}/savings/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      pushToast('success', 'সঞ্চয়ের খাত মুছে ফেলা হয়েছে');
      queryClient.invalidateQueries({ queryKey: ['savings', accountId] });
    },
  });

  const goals = goalsQuery.data?.data ?? [];
  const wallets = walletsQuery.data?.data ?? [];

  return (
    <div>
      <PageHeader
        title="সঞ্চয়"
        subtitle="ভবিষ্যতের লক্ষ্য অনুযায়ী সঞ্চয়ের খাত ও জমা ট্র্যাক করুন"
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            নতুন সঞ্চয়ের খাত
          </Button>
        }
      />

