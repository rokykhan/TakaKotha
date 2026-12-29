import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Plus, ArrowRightLeft, History, Wallet as WalletIcon, Trash2, Archive, ArchiveRestore } from 'lucide-react';
import { apiRequest, ApiError, makeIdempotencyKey } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import type { PaginationMeta, Wallet, WalletTransaction } from '@/types';
import { formatDateDisplay, todayIsoDate } from '@/lib/format';
import { MoneyText } from '@/components/MoneyText';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState } from '@/components/EmptyState';
import { Modal } from '@/components/Modal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Pagination } from '@/components/Pagination';
import { Badge, Button, Card, ErrorState, Field, Input, PageSkeleton, Select } from '@/components/ui';
import { AmountInput } from '@/components/AmountInput';
import { evaluateAmount } from '@/lib/calc';

const WALLET_TYPES: Record<Wallet['type'], string> = {
  cash: 'নগদ (Cash)',
  bank: 'ব্যাংক',
  mfs: 'মোবাইল ব্যাংকিং (bKash/Nagad)',
  card: 'কার্ড',
  other: 'অন্যান্য',
};

export function WalletsPage() {
  const { t } = useTranslation();
  const { activeAccount, currencySymbol } = useAuth();
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();
  const accountId = activeAccount?.id;

  const [createOpen, setCreateOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<Wallet['type']>('cash');
  const [walletCurrency, setWalletCurrency] = useState(activeAccount?.base_currency || 'BDT');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [fromWalletId, setFromWalletId] = useState('');
  const [toWalletId, setToWalletId] = useState('');
  const [transferAmount, setTransferAmount] = useState('');
  const [exchangeRate, setExchangeRate] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Wallet | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const walletsQuery = useQuery({
    queryKey: ['wallets', accountId, showArchived],
    enabled: Boolean(accountId),
    queryFn: () =>
      apiRequest<{
        data: Wallet[];
        total_balance: string | null;
        totals_by_currency?: Record<string, string>;
        mixed_currencies?: boolean;
      }>(`/accounts/${accountId}/wallets${showArchived ? '?include_archived=1' : ''}`),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/accounts/${accountId}/wallets`, {
        method: 'POST',
        body: {
          name: name.trim(),
          type,
          currency: walletCurrency.trim().toUpperCase() || activeAccount?.base_currency || 'BDT',
          opening_balance: Number(evaluateAmount(openingBalance) ?? 0),
        },
      }),
    onSuccess: () => {
      pushToast('success', 'নতুন ওয়ালেট যোগ হয়েছে');
      setCreateOpen(false);
      setName('');
      setOpeningBalance('0');
      queryClient.invalidateQueries({ queryKey: ['wallets', accountId] });
    },
    onError: (err) => setFormError(err instanceof ApiError ? err.message : 'তৈরি করা যায়নি'),
  });

  const transferMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/accounts/${accountId}/wallets/transfer`, {
        method: 'POST',
        idempotencyKey: makeIdempotencyKey(),
        body: {
          from_wallet_id: Number(fromWalletId),
          to_wallet_id: Number(toWalletId),
          amount: Number(evaluateAmount(transferAmount)),
          exchange_rate: exchangeRate ? Number(exchangeRate) : undefined,
          note: transferNote.trim() || null,
          occurred_at: todayIsoDate(),
        },
      }),
    onSuccess: () => {
      pushToast('success', 'ট্রান্সফার সম্পন্ন হয়েছে');
      setTransferOpen(false);
      setTransferAmount('');
      setExchangeRate('');
      setTransferNote('');
      queryClient.invalidateQueries({ queryKey: ['wallets', accountId] });
      queryClient.invalidateQueries({ queryKey: ['wallet-history', accountId] });
    },
    onError: (err) => setFormError(err instanceof ApiError ? err.message : 'ট্রান্সফার ব্যর্থ হয়েছে'),
  });

  const archiveMutation = useMutation({
    mutationFn: (w: Wallet) =>
      apiRequest(`/accounts/${accountId}/wallets/${w.id}/archive`, {
        method: 'PATCH',
        body: { is_archived: !w.is_archived },
      }),
    onSuccess: (_res, w) => {
      pushToast('success', w.is_archived ? 'ওয়ালেট পুনরায় সক্রিয় করা হয়েছে' : 'ওয়ালেট আর্কাইভ করা হয়েছে');
      queryClient.invalidateQueries({ queryKey: ['wallets', accountId] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'আপডেট করা যায়নি'),
  });

  const deleteMutation = useMutation({
    mutationFn: (w: Wallet) =>
      apiRequest(`/accounts/${accountId}/wallets/${w.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      pushToast('success', 'ওয়ালেট মুছে ফেলা হয়েছে');
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ['wallets', accountId] });
    },
    onError: (err) => {
      setDeleteTarget(null);
      pushToast('error', err instanceof ApiError ? err.message : 'ওয়ালেট মুছে ফেলা যায়নি');
    },
  });

  const wallets = walletsQuery.data?.data ?? [];
  const totalsByCurrency = walletsQuery.data?.totals_by_currency ?? {};
  const mixedCurrencies = Boolean(walletsQuery.data?.mixed_currencies);
  const fromWallet = wallets.find((w) => String(w.id) === fromWalletId);
  const toWallet = wallets.find((w) => String(w.id) === toWalletId);
  const isCrossCurrencyTransfer = Boolean(fromWallet && toWallet && fromWallet.currency !== toWallet.currency);

  const symbolForCurrency = (cur?: string) => {
    if (!cur || cur === activeAccount?.base_currency) return currencySymbol;
    if (cur === 'USD') return '$';
    if (cur === 'EUR') return '€';
    if (cur === 'INR') return '₹';
    if (cur === 'BDT') return '৳';
    return `${cur} `;
  };

  return (
    <div>
      <PageHeader
        title={t('wallets.title')}
        subtitle={t('wallets.subtitle')}
        actions={
          <>
            <Link to="/wallets/history">
              <Button variant="secondary">
                <History className="h-4 w-4" />
                {t('wallets.history')}
              </Button>
            </Link>
            {wallets.length >= 2 && (
              <Button
                variant="secondary"
                onClick={() => {
                  setFormError(null);
                  setFromWalletId(String(wallets[0].id));
                  setToWalletId(String(wallets[1].id));
                  setTransferOpen(true);
                }}
              >
                <ArrowRightLeft className="h-4 w-4" />
                {t('wallets.transfer')}
              </Button>
            )}
            <Button
              onClick={() => {
                setFormError(null);
                setCreateOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              {t('wallets.newWallet')}
            </Button>
          </>
        }
      />

      {walletsQuery.isLoading ? (
        <PageSkeleton cards={2} />
      ) : walletsQuery.isError ? (
        <ErrorState onRetry={() => void walletsQuery.refetch()} />
      ) : (
        <div className="space-y-6">
          <Card className="p-6 bg-gradient-to-br from-slate-900 to-brand-900 text-white border-transparent flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm text-teal-100">
                {mixedCurrencies ? 'মুদ্রাভিত্তিক মোট ব্যালেন্স' : 'মোট ব্যালেন্স (সব ওয়ালেট)'}
              </p>
              {mixedCurrencies ? (
                <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
                  {Object.entries(totalsByCurrency).map(([cur, total]) => (
                    <p key={cur} className="text-2xl font-bold">
                      <MoneyText amount={total} symbol={symbolForCurrency(cur)} />{' '}
                      <span className="text-xs font-medium text-teal-200">{cur}</span>
                    </p>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-3xl font-bold">
                  <MoneyText amount={walletsQuery.data?.total_balance ?? 0} symbol={currencySymbol} />
                </p>
              )}
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-teal-100 cursor-pointer">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="rounded"
              />
              আর্কাইভড ওয়ালেট দেখান
            </label>
          </Card>

          {wallets.length === 0 ? (
            <EmptyState
              icon={<WalletIcon className="h-7 w-7" />}
              title="এখনো কোনো ওয়ালেট যোগ করা হয়নি"
              description="নগদ, ব্যাংক বা bKash/Nagad ওয়ালেট যোগ করুন।"
              action={
                <Button onClick={() => setCreateOpen(true)}>
                  <Plus className="h-4 w-4" /> নতুন ওয়ালেট যোগ করুন
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {wallets.map((w) => (
                <Card key={w.id} className={`p-5 flex flex-col justify-between gap-4 ${w.is_archived ? 'opacity-70' : ''}`}>
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-semibold text-slate-900 dark:text-slate-100">{w.name}</h3>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <Badge tone="brand">{WALLET_TYPES[w.type]}</Badge>
                        <Badge tone="slate">{w.currency}</Badge>
                        {w.is_archived && <Badge tone="amber">Archived</Badge>}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => archiveMutation.mutate(w)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-amber-50 hover:text-amber-600 dark:hover:bg-amber-950/30 cursor-pointer"
                        title={w.is_archived ? 'Unarchive wallet' : 'Archive wallet'}
                        aria-label={w.is_archived ? 'Unarchive wallet' : 'Archive wallet'}
                      >
                        {w.is_archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(w)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30 cursor-pointer"
                        aria-label="Delete wallet"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <p className="text-2xl font-bold text-slate-900 dark:text-white">
                    <MoneyText amount={w.current_balance} symbol={symbolForCurrency(w.currency)} />
                  </p>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

