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

  const smsMutation = useMutation({
    mutationFn: (due: DueRecord) =>
      apiRequest<{ message: string }>(`/accounts/${accountId}/dues/${due.id}/remind-sms`, {
        method: 'POST',
        idempotencyKey: makeIdempotencyKey(),
      }),
    onSuccess: (res) => {
      pushToast('success', res.message || 'তাগাদা SMS কিউতে যুক্ত হয়েছে (Log মোড)');
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'SMS পাঠানো যায়নি'),
  });

  const openShareModal = async (due: DueRecord) => {
    try {
      const res = await apiRequest<{
        text: string;
        whatsapp_url: string;
        statement_pdf_url: string;
      }>(`/accounts/${accountId}/dues/${due.id}/share-text`);
      setShareData({ due, ...res });
    } catch (err) {
      pushToast('error', err instanceof ApiError ? err.message : 'স্টেটমেন্ট লোড করা যায়নি');
    }
  };

  const copyShareText = async () => {
    if (!shareData) return;
    try {
      await navigator.clipboard.writeText(shareData.text);
      pushToast('success', 'হিসাবের বার্তা কপি হয়েছে');
    } catch {
      pushToast('error', 'কপি করা যায়নি');
    }
  };

  const deleteMutation = useMutation({
    mutationFn: (due: DueRecord) =>
      apiRequest(`/accounts/${accountId}/dues/${due.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      pushToast('success', 'রেকর্ড মুছে ফেলা হয়েছে');
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ['dues', accountId] });
    },
  });

  const summary = duesQuery.data?.summary;
  const dues = duesQuery.data?.dues ?? [];
  const people = peopleQuery.data?.data ?? [];
  const wallets = walletsQuery.data?.data ?? [];

  return (
    <div>
      <PageHeader
        title={t('dues.title')}
        subtitle={t('dues.subtitle')}
        actions={
          <>
            <Button variant="secondary" onClick={() => void duesQuery.refetch()}>
              <RefreshCw className="h-4 w-4" />
              {t('common.refresh')}
            </Button>
            <Button
              onClick={() => {
                setFormError(null);
                setCreateOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              {t('dues.newRecord')}
            </Button>
          </>
        }
      />

      {duesQuery.isLoading ? (
        <PageSkeleton cards={3} />
      ) : duesQuery.isError ? (
        <ErrorState onRetry={() => void duesQuery.refetch()} />
      ) : (
        <div className="space-y-6">
          {/* Summary cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className="p-5">
              <div className="flex items-center justify-between text-sm text-slate-500 dark:text-slate-400">
                <span>মোট পাবো</span>
                <ArrowDownLeft className="h-5 w-5 text-emerald-500" />
              </div>
              <p className="mt-2 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                <MoneyText amount={summary?.receivable_total ?? 0} symbol={currencySymbol} />
              </p>
            </Card>
            <Card className="p-5">
              <div className="flex items-center justify-between text-sm text-slate-500 dark:text-slate-400">
                <span>মোট দিবো</span>
                <ArrowUpRight className="h-5 w-5 text-rose-500" />
              </div>
              <p className="mt-2 text-2xl font-bold text-rose-600 dark:text-rose-400">
                <MoneyText amount={summary?.payable_total ?? 0} symbol={currencySymbol} />
              </p>
            </Card>
            <Card className="p-5">
              <div className="text-sm text-slate-500 dark:text-slate-400">নিট অবস্থা (মোট)</div>
              <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
                <MoneyText amount={summary?.net_total ?? 0} symbol={currencySymbol} signed />
              </p>
            </Card>
          </div>

          {/* Tabs */}
          <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
            {[
              { id: 'all', label: t('dues.all') },
              { id: 'receivable', label: t('dues.receivable') },
              { id: 'payable', label: t('dues.payable') },
            ].map((tb) => (
              <button
                key={tb.id}
                type="button"
                onClick={() => {
                  setTab(tb.id as 'all' | 'receivable' | 'payable');
                  setPage(1);
                }}
                className={cn(
                  'rounded-xl px-4 py-1.5 text-sm font-semibold transition-colors cursor-pointer',
                  tab === tb.id
                    ? 'bg-brand-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                )}
              >
                {tb.label}
              </button>
            ))}
          </div>

          {dues.length === 0 ? (
            <EmptyState
              title="কোনো পাওনা বা দেনা রেকর্ড নেই"
              description="নতুন পাবো বা দিবো হিসাব যোগ করে ট্র্যাকিং শুরু করুন।"
              action={
                <Button onClick={() => setCreateOpen(true)}>
                  <Plus className="h-4 w-4" /> নতুন রেকর্ড যোগ করুন
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {dues.map((due) => (
                <Card key={due.id} className="p-5 flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                          {due.person?.name}
                        </h3>
                        <Badge tone={due.direction === 'receivable' ? 'emerald' : 'rose'}>
                          {due.direction === 'receivable' ? 'পাবো' : 'দিবো'}
                        </Badge>
                        {due.status === 'settled' && <Badge tone="slate">পরিশোধিত</Badge>}
                        {due.status === 'partial' && <Badge tone="amber">আংশিক</Badge>}
                      </div>
                      {due.person?.phone && (
                        <p className="text-xs text-slate-500 mt-0.5">{due.person.phone}</p>
                      )}
                    </div>
                    <div className="text-right">
                      <p
                        className={cn(
                          'text-lg font-bold',
                          due.direction === 'receivable'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        )}
                      >
                        <MoneyText amount={due.remaining_amount} symbol={currencySymbol} />
                      </p>
                      <p className="text-xs text-slate-400">
                        মোট: <MoneyText amount={due.amount} symbol={currencySymbol} />
                      </p>
                    </div>
                  </div>
                  {due.note && <p className="text-sm text-slate-600 dark:text-slate-300">{due.note}</p>}
                  <div className="flex items-center justify-between text-xs text-slate-500 pt-1 border-t border-slate-100 dark:border-slate-800">
                    <span>
                      তারিখ: {formatDateDisplay(due.occurred_at, locale)}
                      {due.due_date ? ` • শেষ সময়: ${formatDateDisplay(due.due_date, locale)}` : ''}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {due.status !== 'settled' && (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setSettleTarget(due);
                            setSettleAmount(String(Number(due.remaining_amount)));
                            setSettleWalletId(wallets[0]?.id ? String(wallets[0].id) : '');
                          }}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          পরিশোধ
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => smsMutation.mutate(due)}
                          disabled={!due.person?.phone || smsMutation.isPending}
                          title={!due.person?.phone ? 'মোবাইল নম্বর নেই' : 'তাগাদা SMS পাঠান'}
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          তাগাদা SMS পাঠান
                        </Button>
                      </>
                    )}
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void openShareModal(due)}
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      শেয়ার / PDF
                    </Button>
                    {accountId && due.person && activeAccount?.role !== 'viewer' && (
                      <ShareDueButton accountId={accountId} personId={due.person.id} personName={due.person.name} />
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(due)}
                      className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30"
                      aria-label="Delete due"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </Card>
              ))}
            </div>
          )}
          <Pagination meta={duesQuery.data?.meta} onPageChange={setPage} />
        </div>
      )}

