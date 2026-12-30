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
          {/* Signature Taka-Note Net Dues Hero Banner */}
          {(() => {
            const recTotal = Number(summary?.receivable_total ?? 0);
            const payTotal = Number(summary?.payable_total ?? 0);
            const sumTotal = recTotal + payTotal;
            const recPct = sumTotal > 0 ? Math.round((recTotal / sumTotal) * 100) : 50;
            const payPct = sumTotal > 0 ? 100 - recPct : 50;
            return (
              <div className="relative overflow-hidden rounded-2xl taka-guilloche text-white p-6 shadow-xl shadow-[#06352e]/15">
                <span aria-hidden="true" className="pointer-events-none select-none absolute -bottom-10 -right-4 text-[180px] font-bold leading-none text-white/[0.04]">৳</span>
                <div className="relative z-10 grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-6 items-center">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-emerald-200/85">নিট অবস্থা (পাবো বিয়োগ দিবো)</span>
                      {Number(summary?.open_count ?? 0) > 0 && (
                        <span className="rounded-full bg-brass-400/20 border border-brass-300/35 px-2.5 py-0.5 text-[11px] font-semibold text-brass-300">
                          {summary?.open_count}টি খোলা হিসাব
                        </span>
                      )}
                    </div>
                    <p className="text-3xl sm:text-4xl font-bold tabular-nums tracking-[-0.025em]">
                      <MoneyText amount={summary?.net_total ?? 0} symbol={currencySymbol} signed />
                    </p>
                    {sumTotal > 0 && (
                      <div className="pt-2 max-w-md space-y-1.5">
                        <div className="flex h-2 w-full overflow-hidden rounded-full bg-black/25">
                          <div className="bg-emerald-400 transition-all" style={{ width: `${recPct}%` }} />
                          <div className="bg-rose-400 transition-all" style={{ width: `${payPct}%` }} />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-emerald-100/80 tabular-nums">
                          <span>পাবো {recPct}%</span>
                          <span>দিবো {payPct}%</span>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-white/[0.09] border border-white/12 p-4">
                      <div className="flex items-center justify-between text-xs text-emerald-200/90">
                        <span>মোট পাবো</span>
                        <ArrowDownLeft className="h-4 w-4 text-emerald-300" />
                      </div>
                      <p className="mt-1.5 text-xl sm:text-2xl font-bold tabular-nums text-emerald-200">
                        <MoneyText amount={summary?.receivable_total ?? 0} symbol={currencySymbol} />
                      </p>
                    </div>
                    <div className="rounded-xl bg-white/[0.09] border border-white/12 p-4">
                      <div className="flex items-center justify-between text-xs text-rose-200/90">
                        <span>মোট দিবো</span>
                        <ArrowUpRight className="h-4 w-4 text-rose-300" />
                      </div>
                      <p className="mt-1.5 text-xl sm:text-2xl font-bold tabular-nums text-rose-200">
                        <MoneyText amount={summary?.payable_total ?? 0} symbol={currencySymbol} />
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Tabs */}
          <div className="inline-flex items-center gap-1 rounded-xl bg-white dark:bg-[#101918] border border-[#e1e4dc] dark:border-[#20302e] p-1 sheet-elevated">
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
                  'rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors cursor-pointer',
                  tab === tb.id
                    ? 'bg-[#06352e] text-brass-300'
                    : 'text-[#52635e] hover:text-[#0f1c19] dark:text-slate-400 dark:hover:text-slate-100'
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
              {dues.map((due) => {
                const isRec = due.direction === 'receivable';
                const totalAmt = Number(due.amount || 0);
                const settledAmt = Number(due.settled_amount || 0);
                const paidPct = totalAmt > 0 ? Math.min(100, Math.round((settledAmt / totalAmt) * 100)) : 0;
                const initial = (due.person?.name || '?').trim().charAt(0).toUpperCase();
                return (
                <Card
                  key={due.id}
                  className="p-5 flex flex-col gap-3.5 rounded-2xl border-[#e1e4dc] dark:border-[#20302e] sheet-elevated"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={cn(
                          'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-base font-bold',
                          isRec
                            ? 'bg-[#e3f5ea] dark:bg-emerald-900/45 text-emerald-800 dark:text-emerald-200'
                            : 'bg-[#fce9e9] dark:bg-rose-900/45 text-rose-800 dark:text-rose-200'
                        )}
                      >
                        {initial}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="font-bold text-[#0f1c19] dark:text-slate-100 truncate">
                            {due.person?.name}
                          </h3>
                          <Badge tone={isRec ? 'emerald' : 'rose'}>
                            {isRec ? 'পাবো' : 'দিবো'}
                          </Badge>
                          {due.status === 'settled' && <Badge tone="slate">পরিশোধিত</Badge>}
                          {due.status === 'partial' && <Badge tone="amber">আংশিক</Badge>}
                        </div>
                        {due.person?.phone && (
                          <p className="text-xs text-[#52635e] dark:text-slate-400 mt-0.5 tabular-nums">{due.person.phone}</p>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={cn(
                          'text-xl font-bold tabular-nums',
                          isRec
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        )}
                      >
                        <MoneyText amount={due.remaining_amount} symbol={currencySymbol} />
                      </p>
                      <p className="text-[11px] text-[#52635e] dark:text-slate-400 tabular-nums">
                        মোট: <MoneyText amount={due.amount} symbol={currencySymbol} />
                      </p>
                    </div>
                  </div>
                  {due.note && <p className="text-sm text-[#3d4f4a] dark:text-slate-300 bg-[#f7f8f4] dark:bg-[#14201e] rounded-lg px-3 py-2">{due.note}</p>}
                  {totalAmt > 0 && settledAmt > 0 && (
                    <div className="space-y-1">
                      <div className="h-1.5 w-full rounded-full bg-[#edf0ea] dark:bg-[#1d2b29] overflow-hidden">
                        <div
                          className={cn('h-full rounded-full transition-all', isRec ? 'bg-emerald-600' : 'bg-rose-600')}
                          style={{ width: `${paidPct}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-[#52635e] dark:text-slate-400 tabular-nums">
                        পরিশোধিত: <MoneyText amount={settledAmt} symbol={currencySymbol} /> ({paidPct}%)
                      </p>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-xs text-[#52635e] dark:text-slate-400 pt-2 border-t border-[#edf0ea] dark:border-[#1d2b29]">
                    <span>
                      তারিখ: {formatDateDisplay(due.occurred_at, locale)}
                      {due.due_date ? `, শেষ সময়: ${formatDateDisplay(due.due_date, locale)}` : ''}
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
                      className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/30 cursor-pointer"
                      aria-label="Delete due"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </Card>
                );
              })}
            </div>
          )}
          <Pagination meta={duesQuery.data?.meta} onPageChange={setPage} />
        </div>
      )}

      {/* Create Due Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="নতুন পাওনা / দেনা রেকর্ড">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          {formError && <p className="text-sm text-rose-600">{formError}</p>}
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => setDirection('receivable')}
              className={cn(
                'rounded-lg py-2 text-sm font-semibold cursor-pointer',
                direction === 'receivable' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'
              )}
            >
              পাবো (Receivable)
            </button>
            <button
              type="button"
              onClick={() => setDirection('payable')}
              className={cn(
                'rounded-lg py-2 text-sm font-semibold cursor-pointer',
                direction === 'payable' ? 'bg-rose-600 text-white' : 'text-slate-600 dark:text-slate-300'
              )}
            >
              দিবো (Payable)
            </button>
          </div>
          {(people.length > 0 || personSearch) && (
            <div className="space-y-2">
              <Field label="ব্যক্তি খুঁজুন (ঐচ্ছিক)">
                <Input
                  value={personSearch}
                  onChange={(e) => setPersonSearch(e.target.value)}
                  placeholder="নাম বা ফোন নম্বর লিখুন..."
                />
              </Field>
              <Field label="আগে থেকে থাকা ব্যক্তি নির্বাচন করুন (ঐচ্ছিক)">
                <Select value={personId} onChange={(e) => setPersonId(e.target.value)}>
                  <option value="">নতুন ব্যক্তি যোগ করুন</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} {p.phone ? `(${p.phone})` : ''}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          )}
          {!personId && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="ব্যক্তির নাম">
                <Input required value={personName} onChange={(e) => setPersonName(e.target.value)} placeholder="যেমন: করিম মিয়া" />
              </Field>
              <Field label="মোবাইল নম্বর">
                <Input value={personPhone} onChange={(e) => setPersonPhone(e.target.value)} placeholder="017XXXXXXXX" />
              </Field>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="পরিমাণ">
              <AmountInput min={0.01} required value={amount} onValueChange={setAmount} />
            </Field>
            <Field label="পরিশোধের সম্ভাব্য তারিখ">
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </Field>
          </div>
          <Field label="নোট">
            <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>বাতিল</Button>
            <Button type="submit" loading={createMutation.isPending}>সেইভ</Button>
          </div>
        </form>
      </Modal>

      {/* Settle Modal */}
      <Modal open={Boolean(settleTarget)} onClose={() => setSettleTarget(null)} title="পরিশোধ রেকর্ড করুন" maxWidthClass="max-w-md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            settleMutation.mutate();
          }}
          className="space-y-4"
        >
          <Field label="পরিশোধের পরিমাণ">
            <AmountInput
              min={0.01}
              max={Number(settleTarget?.remaining_amount ?? 0)}
              required
              value={settleAmount}
              onValueChange={setSettleAmount}
            />
          </Field>
          <Field label="ওয়ালেট (ঐচ্ছিক)">
            <Select value={settleWalletId} onChange={(e) => setSettleWalletId(e.target.value)}>
              <option value="">ওয়ালেট লিংক করবেন না</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </Select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setSettleTarget(null)}>বাতিল</Button>
            <Button type="submit" loading={settleMutation.isPending}>নিশ্চিত করুন</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget)}
        title="রেকর্ড মুছে ফেলবেন?"
        description="এই পাওনা/দেনা রেকর্ডটি স্থায়ীভাবে আর্কাইভ/মুছে ফেলা হবে।"
        loading={deleteMutation.isPending}
      />

      <Modal
        open={Boolean(shareData)}
        onClose={() => setShareData(null)}
        title="পাবো / দিবো হিসাব পাঠান"
        maxWidthClass="max-w-lg"
      >
        {shareData && (
          <div className="space-y-4">
            <pre className="whitespace-pre-wrap rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-4 text-sm font-sans text-slate-800 dark:text-slate-100 leading-relaxed">
              {shareData.text}
            </pre>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={() => void copyShareText()}>
                <Copy className="h-4 w-4" />
                কপি করুন
              </Button>
              <a
                href={shareData.whatsapp_url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Button size="sm" variant="secondary" className="text-emerald-700 dark:text-emerald-400">
                  <MessageSquare className="h-4 w-4" />
                  WhatsApp এ পাঠান
                </Button>
              </a>
              <a
                href={shareData.statement_pdf_url}
                target="_blank"
                rel="noopener noreferrer"
                className="ml-auto"
              >
                <Button size="sm" variant="secondary">
                  <FileDown className="h-4 w-4" />
                  PDF স্টেটমেন্ট
                </Button>
              </a>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
