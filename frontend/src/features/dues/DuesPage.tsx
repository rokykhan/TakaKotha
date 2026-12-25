import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  Plus,
  RefreshCw,
  MessageSquare,
  CheckCircle2,
  Trash2,
  ArrowDownLeft,
  ArrowUpRight,
  Share2,
  Copy,
  FileDown,
} from 'lucide-react';
import { apiRequest, ApiError, makeIdempotencyKey } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import type { DueRecord, DueSummaryResponse, Person, Wallet } from '@/types';
import { cn, formatDateDisplay, todayIsoDate } from '@/lib/format';
import { MoneyText } from '@/components/MoneyText';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState } from '@/components/EmptyState';
import { Modal } from '@/components/Modal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Pagination } from '@/components/Pagination';
import { Badge, Button, Card, ErrorState, Field, Input, PageSkeleton, Select, Textarea } from '@/components/ui';
import { ShareDueButton } from '@/features/standout/ShareDueButton';
import { AmountInput } from '@/components/AmountInput';
import { evaluateAmount } from '@/lib/calc';

export function DuesPage() {
  const { t } = useTranslation();
  const { activeAccount, currencySymbol } = useAuth();
  const locale = useUiStore((s) => s.locale);
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();
  const accountId = activeAccount?.id;

  const [tab, setTab] = useState<'all' | 'receivable' | 'payable'>('all');
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [direction, setDirection] = useState<'receivable' | 'payable'>('receivable');
  const [personName, setPersonName] = useState('');
  const [personPhone, setPersonPhone] = useState('');
  const [personSearch, setPersonSearch] = useState('');
  const [personId, setPersonId] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [settleTarget, setSettleTarget] = useState<DueRecord | null>(null);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleWalletId, setSettleWalletId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<DueRecord | null>(null);
  const [shareData, setShareData] = useState<{
    due: DueRecord;
    text: string;
    whatsapp_url: string;
    statement_pdf_url: string;
  } | null>(null);

  const duesQuery = useQuery({
    queryKey: ['dues', accountId, tab, page],
    enabled: Boolean(accountId),
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page) });
      if (tab !== 'all') params.set('direction', tab);
      return apiRequest<DueSummaryResponse>(`/accounts/${accountId}/dues?${params.toString()}`);
    },
  });

  const peopleQuery = useQuery({
    queryKey: ['people', accountId, personSearch],
    enabled: Boolean(accountId),
    queryFn: () => {
      const p = new URLSearchParams({ per_page: '100' });
      if (personSearch.trim()) p.set('q', personSearch.trim());
      return apiRequest<{ data: Person[] }>(`/accounts/${accountId}/people?${p.toString()}`);
    },
  });

  const walletsQuery = useQuery({
    queryKey: ['wallets', accountId],
    enabled: Boolean(accountId),
    queryFn: () => apiRequest<{ data: Wallet[] }>(`/accounts/${accountId}/wallets`),
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      let resolvedPersonId = personId ? Number(personId) : null;
      if (!resolvedPersonId) {
        const created = await apiRequest<{ data: Person }>(`/accounts/${accountId}/people`, {
          method: 'POST',
          body: { name: personName.trim(), phone: personPhone.trim() || null },
        });
        resolvedPersonId = created.data.id;
      }
      return apiRequest(`/accounts/${accountId}/dues`, {
        method: 'POST',
        body: {
          person_id: resolvedPersonId,
          direction,
          amount: Number(evaluateAmount(amount)),
          due_date: dueDate || null,
          note: note.trim() || null,
          occurred_at: todayIsoDate(),
        },
      });
    },
    onSuccess: () => {
      pushToast('success', 'নতুন লেনদেন সংরক্ষিত হয়েছে');
      setCreateOpen(false);
      setPersonId('');
      setPersonName('');
      setPersonPhone('');
      setAmount('');
      setDueDate('');
      setNote('');
      queryClient.invalidateQueries({ queryKey: ['dues', accountId] });
      queryClient.invalidateQueries({ queryKey: ['people', accountId] });
    },
    onError: (err) => setFormError(err instanceof ApiError ? err.message : 'সংরক্ষণ করা যায়নি'),
  });

  const settleMutation = useMutation({
    mutationFn: async () => {
      if (!settleTarget) return;
      return apiRequest(`/accounts/${accountId}/dues/${settleTarget.id}/settle`, {
        method: 'POST',
        idempotencyKey: makeIdempotencyKey(),
        body: {
          amount: Number(evaluateAmount(settleAmount)),
          wallet_id: settleWalletId ? Number(settleWalletId) : null,
        },
      });
    },
    onSuccess: () => {
      pushToast('success', 'পরিশোধ রেকর্ড করা হয়েছে');
      setSettleTarget(null);
      queryClient.invalidateQueries({ queryKey: ['dues', accountId] });
      queryClient.invalidateQueries({ queryKey: ['wallets', accountId] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'পরিশোধ করা যায়নি'),
  });

