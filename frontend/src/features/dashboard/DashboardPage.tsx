import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  Plus,
  Minus,
  Search,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Trash2,
  SlidersHorizontal,
  Mic,
  MoreVertical,
  Shapes,
  PieChart,
  CalendarDays,
  Zap,
  Timer,
  CheckSquare,
  X,
  Paperclip,
  LayoutGrid,
  ImagePlus,
  ReceiptText,
  ArrowDownLeft,
  ArrowUpRight,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiRequest, ApiError, makeIdempotencyKey } from '@/lib/api';
import {
  accountMetaKey,
  dashboardSnapshotKey,
  offlineStore,
  type AccountMetaSnapshot,
  type DashboardSnapshot,
} from '@/lib/offlineStorage';
import { isNetworkError } from '@/lib/offlineSync';
import { useOffline } from '@/features/offline/OfflineProvider';
import { evaluateAmount, isCalculation } from '@/lib/calc';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import type { Category, DashboardSummary, Transaction, Wallet } from '@/types';
import {
  currentYearMonth,
  formatDateDisplay,
  formatDigits,
  formatMonthLabel,
  shiftMonth,
  todayIsoDate,
  cn,
} from '@/lib/format';
import { MoneyText } from '@/components/MoneyText';
import { EmptyState } from '@/components/EmptyState';
import { Modal } from '@/components/Modal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Pagination } from '@/components/Pagination';
import {
  CalendarGlanceModal,
  CategoriesModal,
  GraphModal,
  QuickEntryModal,
  RecurringModal,
  TrashModal,
} from './DashboardToolsModals';
import {
  CalculatorPad,
  computeNextRunDate,
  RecurringSetupModal,
  type RecurringConfig,
} from './NewEntryWidgets';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  Field,
  Input,
  PageSkeleton,
  Select,
} from '@/components/ui';

const BN_MONTHS_SHORT = [
  'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
];
const EN_MONTHS_SHORT = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function shortMonthName(yearMonth: string, locale: 'bn' | 'en'): string {
  const m = Number(yearMonth.split('-')[1]);
  if (!m || m < 1 || m > 12) return yearMonth;
  return locale === 'bn' ? BN_MONTHS_SHORT[m - 1] : EN_MONTHS_SHORT[m - 1];
}

function getDayStamp(iso: string, locale: 'bn' | 'en'): { day: string; month: string; year: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { day: iso.slice(8, 10), month: '', year: '' };
  const dayRaw = String(d.getDate()).padStart(2, '0');
  const month = locale === 'bn' ? BN_MONTHS_SHORT[d.getMonth()] : EN_MONTHS_SHORT[d.getMonth()].slice(0, 3);
  const yearRaw = String(d.getFullYear());
  return {
    day: locale === 'bn' ? formatDigits(dayRaw, 'bn') : dayRaw,
    month,
    year: locale === 'bn' ? formatDigits(yearRaw, 'bn') : yearRaw,
  };
}

function formatTimeShort(iso: string | undefined, locale: 'bn' | 'en'): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const raw = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  return locale === 'bn' ? formatDigits(raw, 'bn') : raw;
}

export function DashboardPage() {
  const { t } = useTranslation();
  const { user, activeAccount, currencySymbol, isOfflineAuth } = useAuth();
  const { isOnline, enqueueEntry } = useOffline();
  const userId = user?.id ?? null;
  const locale = useUiStore((s) => s.locale);
  const numeralStyle = useUiStore((s) => s.numeralStyle);
  const searchAsCategory = useUiStore((s) => s.searchAsCategory);
  const setSearchAsCategory = useUiStore((s) => s.setSearchAsCategory);
  const showDescriptionLabel = useUiStore((s) => s.showDescriptionLabel);
  const setShowDescriptionLabel = useUiStore((s) => s.setShowDescriptionLabel);
  const showMonthlyPercentBar = useUiStore((s) => s.showMonthlyPercentBar);
  const setShowMonthlyPercentBar = useUiStore((s) => s.setShowMonthlyPercentBar);
  const showHomeWidgets = useUiStore((s) => s.showHomeWidgets);
  const setShowHomeWidgets = useUiStore((s) => s.setShowHomeWidgets);
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();

  const [scope, setScope] = useState<'today' | 'month' | 'all'>('month');
  const [month, setMonth] = useState(currentYearMonth());
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [walletFilter, setWalletFilter] = useState('');

  // Popovers & menus
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [rowMenuId, setRowMenuId] = useState<number | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const filterRef = useRef<HTMLDivElement | null>(null);

  // Onboarding tip dismissal
  const [tipDismissed, setTipDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('aybay-tip-dismissed') === '1';
    } catch {
      return false;
    }
  });

  // Tool modals
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [graphOpen, setGraphOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [recurringOpen, setRecurringOpen] = useState(false);

  // Multi-select mode (নির্বাচন)
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  // Create / Edit transaction modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [txType, setTxType] = useState<'income' | 'expense'>('expense');
  const [amount, setAmount] = useState('');
  const [txCurrency, setTxCurrency] = useState('');
  const [exchangeRate, setExchangeRate] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [walletId, setWalletId] = useState('');
  const [description, setDescription] = useState('');
  const [occurredAt, setOccurredAt] = useState(todayIsoDate());
  const [entryTime, setEntryTime] = useState('');
  const [showModalExtras, setShowModalExtras] = useState(false);
  const [modalMenuOpen, setModalMenuOpen] = useState(false);
  const [quickEntryMode, setQuickEntryMode] = useState(false);
  const [quickSavedCount, setQuickSavedCount] = useState(0);
  const [recurringEnabled, setRecurringEnabled] = useState(false);
  const [recurringSetupOpen, setRecurringSetupOpen] = useState(false);
  const [recurringConfig, setRecurringConfig] = useState<RecurringConfig>(() => {
    const now = new Date();
    return {
      frequency: 'weekly',
      day_of_week: now.getDay(),
      day_of_month: now.getDate(),
      run_time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
    };
  });
  const modalMenuRef = useRef<HTMLDivElement | null>(null);
  const receiptInputRef = useRef<HTMLInputElement | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [removeReceipt, setRemoveReceipt] = useState(false);
  const [previewReceiptUrl, setPreviewReceiptUrl] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deletingTx, setDeletingTx] = useState<Transaction | null>(null);
  const [suggestedCategory, setSuggestedCategory] = useState<Category | null>(null);

  const accountId = activeAccount?.id;
  const activeFilterCount = (typeFilter !== 'all' ? 1 : 0) + (categoryFilter ? 1 : 0) + (walletFilter ? 1 : 0);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuOpen && menuRef.current && !menuRef.current.contains(target)) {
        setMenuOpen(false);
      }
      if (filtersOpen && filterRef.current && !filterRef.current.contains(target)) {
        setFiltersOpen(false);
      }
      if (modalMenuOpen && modalMenuRef.current && !modalMenuRef.current.contains(target)) {
        setModalMenuOpen(false);
      }
      setRowMenuId(null);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [menuOpen, filtersOpen, modalMenuOpen]);

  const [usingCachedDashboard, setUsingCachedDashboard] = useState(false);

  const dashboardQuery = useQuery({
    queryKey: ['dashboard', accountId, scope, month, page, search, typeFilter, categoryFilter, walletFilter],
    enabled: Boolean(accountId),
    queryFn: async () => {
      const canCache = page === 1 && !search.trim() && typeFilter === 'all' && !categoryFilter && !walletFilter;
      const cacheKey = userId && accountId ? dashboardSnapshotKey(userId, accountId, scope, month) : null;
      const params = new URLSearchParams({ scope, month, page: String(page) });
      if (search.trim()) params.set('q', search.trim());
      if (typeFilter !== 'all') params.set('type', typeFilter);
      if (categoryFilter) params.set('category_id', categoryFilter);
      if (walletFilter) params.set('wallet_id', walletFilter);

      try {
        const res = await apiRequest<DashboardSummary>(`/accounts/${accountId}/dashboard?${params.toString()}`);
        setUsingCachedDashboard(false);
        if (canCache && cacheKey) {
          await offlineStore.setSnapshot<DashboardSnapshot>(cacheKey, {
            summary: res,
            savedAt: new Date().toISOString(),
          });
        }
        return res;
      } catch (err) {
        if (isNetworkError(err) && cacheKey) {
          const cached = await offlineStore.getSnapshot<DashboardSnapshot>(cacheKey);
          if (cached?.summary) {
            setUsingCachedDashboard(true);
            return cached.summary;
          }
        }
        throw err;
      }
    },
  });

  const categoriesQuery = useQuery({
    queryKey: ['categories', accountId],
    enabled: Boolean(accountId),
    queryFn: async () => {
      const metaKey = userId && accountId ? accountMetaKey(userId, accountId) : null;
      try {
        const res = await apiRequest<{ data: Category[] }>(`/accounts/${accountId}/categories`);
        if (metaKey) {
          const prev = await offlineStore.getSnapshot<AccountMetaSnapshot>(metaKey);
          await offlineStore.setSnapshot<AccountMetaSnapshot>(metaKey, {
            wallets: prev?.wallets ?? [],
            categories: res.data,
            savedAt: new Date().toISOString(),
          });
        }
        return res;
      } catch (err) {
        if (isNetworkError(err) && metaKey) {
          const cached = await offlineStore.getSnapshot<AccountMetaSnapshot>(metaKey);
          if (cached?.categories) {
            return { data: cached.categories };
          }
        }
        throw err;
      }
    },
  });

  const walletsQuery = useQuery({
    queryKey: ['wallets', accountId],
    enabled: Boolean(accountId),
    queryFn: async () => {
      const metaKey = userId && accountId ? accountMetaKey(userId, accountId) : null;
      try {
        const res = await apiRequest<{
          data: Wallet[];
          total_balance?: string | null;
          totals_by_currency?: Record<string, string>;
        }>(`/accounts/${accountId}/wallets`);
        if (metaKey) {
          const prev = await offlineStore.getSnapshot<AccountMetaSnapshot>(metaKey);
          await offlineStore.setSnapshot<AccountMetaSnapshot>(metaKey, {
            wallets: res.data,
            categories: prev?.categories ?? [],
            savedAt: new Date().toISOString(),
          });
        }
        return res;
      } catch (err) {
        if (isNetworkError(err) && metaKey) {
          const cached = await offlineStore.getSnapshot<AccountMetaSnapshot>(metaKey);
          if (cached?.wallets) {
            return { data: cached.wallets, total_balance: null };
          }
        }
        throw err;
      }
    },
  });

  const duesWidgetQuery = useQuery({
    queryKey: ['dues-widget', accountId],
    enabled: Boolean(accountId) && showHomeWidgets,
    queryFn: () =>
      apiRequest<{ summary: { receivable_total: string; payable_total: string } }>(
        `/accounts/${accountId}/dues?per_page=1`
      ),
  });

  const categories = categoriesQuery.data?.data ?? [];
  const wallets = walletsQuery.data?.data ?? [];
  const filteredCategories = categories.filter((c) => c.type === txType || c.type === 'both');
  const categoryLabel = (c: Category) =>
    `${c.parent_id ? '↳ ' : ''}${c.icon ? `${c.icon} ` : ''}${c.name_bn || c.name}`;

  useEffect(() => {
    if (!modalOpen || !accountId || !activeAccount?.settings?.auto_category_enabled) {
      setSuggestedCategory(null);
      return;
    }
    const q = description.trim();
    if (q.length < 2 || categoryId) {
      setSuggestedCategory(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiRequest<{ category: Category | null }>(
          `/accounts/${accountId}/categories/suggest?q=${encodeURIComponent(q)}&type=${txType}`
        );
        setSuggestedCategory(res.category);
      } catch {
        setSuggestedCategory(null);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [description, txType, modalOpen, accountId, categoryId, activeAccount?.settings?.auto_category_enabled]);

  const selectedWallet = wallets.find((w) => String(w.id) === walletId);
  const effectiveCurrency = (txCurrency || selectedWallet?.currency || activeAccount?.base_currency || 'BDT').toUpperCase();
  const baseCurrency = (activeAccount?.base_currency || 'BDT').toUpperCase();
  const needsExchangeRate = effectiveCurrency !== baseCurrency;

  const openCreateModal = (type: 'income' | 'expense' = 'expense') => {
    setEditingTx(null);
    setTxType(type);
    setAmount('');
    setTxCurrency('');
    setExchangeRate('');
    setCategoryId('');
    setWalletId(wallets[0]?.id ? String(wallets[0].id) : '');
    setDescription('');
    setOccurredAt(todayIsoDate());
    setEntryTime(new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }));
    setShowModalExtras(false);
    setModalMenuOpen(false);
    setQuickEntryMode(false);
    setQuickSavedCount(0);
    setRecurringEnabled(false);
    setReceiptFile(null);
    setRemoveReceipt(false);
    setFormError(null);
    setSuggestedCategory(null);
    setModalOpen(true);
  };

  const openEditModal = (tx: Transaction) => {
    if (!isOnline || isOfflineAuth) {
      pushToast('info', 'অফলাইনে হিসাব সম্পাদনা করা যায় না। ইন্টারনেট চালু করুন।');
      return;
    }
    setEditingTx(tx);
    setTxType(tx.type);
    setAmount(String(Number(tx.amount)));
    setTxCurrency(tx.currency && tx.currency !== baseCurrency ? tx.currency : '');
    setExchangeRate(tx.currency && tx.currency !== baseCurrency ? String(Number(tx.exchange_rate)) : '');
    setCategoryId(tx.category_id ? String(tx.category_id) : '');
    setWalletId(tx.wallet_id ? String(tx.wallet_id) : '');
    setDescription(tx.description || '');
    setOccurredAt(tx.occurred_at.slice(0, 10));
    setEntryTime(formatTimeShort(tx.created_at, 'en'));
    setShowModalExtras(Boolean(tx.category_id || tx.wallet_id));
    setReceiptFile(null);
    setRemoveReceipt(false);
    setFormError(null);
    setSuggestedCategory(null);
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async (): Promise<{ queued: boolean }> => {
      if (!accountId) throw new Error('No account');
      const parsedAmount = evaluateAmount(amount);
      if (parsedAmount === null || parsedAmount <= 0) {
        throw new ApiError('সঠিক পরিমাণ বা হিসাব লিখুন (যেমন: 20+20 বা 500)', 422);
      }

      const offlineNow = !isOnline || isOfflineAuth;

      // Offline first version: only new income/expense JSON entries are queued.
      if (offlineNow) {
        if (editingTx) {
          throw new ApiError('অফলাইনে পুরনো হিসাব সম্পাদনা করা যায় না। ইন্টারনেট চালু করুন।', 0);
        }
        if (recurringEnabled) {
          throw new ApiError('অফলাইনে রিকারিং নিয়ম যোগ করা যায় না। আগে রিকারিং বন্ধ করুন।', 0);
        }
        if (receiptFile) {
          throw new ApiError('অফলাইনে রসিদের ছবি পাঠানো যায় না। ছবি সরিয়ে সংরক্ষণ করুন।', 0);
        }
        await enqueueEntry({
          accountId,
          type: txType,
          amount: parsedAmount,
          currency: effectiveCurrency,
          exchange_rate: needsExchangeRate ? Number(exchangeRate) : 1,
          category_id: categoryId ? Number(categoryId) : null,
          wallet_id: walletId ? Number(walletId) : null,
          description: description.trim() || null,
          occurred_at: occurredAt,
        });
        return { queued: true };
      }

      const useFormData = Boolean(receiptFile) || (Boolean(editingTx) && removeReceipt);

      const createRecurringIfNeeded = async () => {
        if (!editingTx && recurringEnabled) {
          await apiRequest(`/accounts/${accountId}/recurring`, {
            method: 'POST',
            body: {
              type: txType,
              amount: parsedAmount,
              currency: effectiveCurrency,
              exchange_rate: needsExchangeRate ? Number(exchangeRate) : 1,
              category_id: categoryId ? Number(categoryId) : null,
              wallet_id: walletId ? Number(walletId) : null,
              description: description.trim() || null,
              frequency: recurringConfig.frequency,
              run_time: recurringConfig.run_time,
              day_of_week: recurringConfig.frequency === 'weekly' ? recurringConfig.day_of_week : null,
              day_of_month: recurringConfig.frequency === 'monthly' ? recurringConfig.day_of_month : null,
              next_run_date: computeNextRunDate(occurredAt, recurringConfig),
            },
          });
        }
      };

      if (useFormData) {
        const fd = new FormData();
        fd.append('type', txType);
        fd.append('amount', String(parsedAmount));
        fd.append('currency', effectiveCurrency);
        fd.append('exchange_rate', String(needsExchangeRate ? Number(exchangeRate) : 1));
        if (categoryId) fd.append('category_id', categoryId);
        if (walletId) fd.append('wallet_id', walletId);
        if (description.trim()) fd.append('description', description.trim());
        fd.append('occurred_at', occurredAt);
        if (receiptFile) fd.append('receipt', receiptFile);
        if (editingTx && removeReceipt && !receiptFile) fd.append('remove_receipt', '1');
        if (editingTx) {
          fd.append('_method', 'PUT');
          await apiRequest(`/accounts/${accountId}/transactions/${editingTx.id}`, {
            method: 'POST',
            idempotencyKey: makeIdempotencyKey(),
            body: fd,
          });
          return { queued: false };
        }
        await apiRequest(`/accounts/${accountId}/transactions`, {
          method: 'POST',
          idempotencyKey: makeIdempotencyKey(),
          body: fd,
        });
        await createRecurringIfNeeded();
        return { queued: false };
      }

      const payload: Record<string, unknown> = {
        type: txType,
        amount: parsedAmount,
        currency: effectiveCurrency,
        exchange_rate: needsExchangeRate ? Number(exchangeRate) : 1,
        category_id: categoryId ? Number(categoryId) : null,
        wallet_id: walletId ? Number(walletId) : null,
        description: description.trim() || null,
        occurred_at: occurredAt,
      };
      if (editingTx) {
        await apiRequest(`/accounts/${accountId}/transactions/${editingTx.id}`, {
          method: 'PUT',
          idempotencyKey: makeIdempotencyKey(),
          body: payload,
        });
        return { queued: false };
      }

      const idempotencyKey = makeIdempotencyKey();
      try {
        await apiRequest(`/accounts/${accountId}/transactions`, {
          method: 'POST',
          idempotencyKey,
          body: payload,
        });
      } catch (err) {
        // Connection dropped during save: store in queue so it is never lost
        if (isNetworkError(err) && !recurringEnabled) {
          await enqueueEntry({
            id: idempotencyKey,
            accountId,
            type: txType,
            amount: parsedAmount,
            currency: effectiveCurrency,
            exchange_rate: needsExchangeRate ? Number(exchangeRate) : 1,
            category_id: categoryId ? Number(categoryId) : null,
            wallet_id: walletId ? Number(walletId) : null,
            description: description.trim() || null,
            occurred_at: occurredAt,
          });
          return { queued: true };
        }
        throw err;
      }
      await createRecurringIfNeeded();
      return { queued: false };
    },
    onSuccess: (result) => {
      if (result?.queued) {
        if (quickEntryMode) {
          setQuickSavedCount((n) => n + 1);
          setAmount('');
          setDescription('');
          setReceiptFile(null);
        } else {
          setModalOpen(false);
        }
        pushToast('info', 'অফলাইনে সংরক্ষণ হয়েছে — ইন্টারনেট এলে পাঠানো হবে');
        return;
      }
      if (!editingTx && quickEntryMode) {
        setQuickSavedCount((n) => n + 1);
        setAmount('');
        setDescription('');
        setReceiptFile(null);
        pushToast('success', 'কুইক এন্ট্রি যোগ হয়েছে — পরেরটি লিখুন');
      } else {
        pushToast(
          'success',
          editingTx
            ? 'হিসাব আপডেট হয়েছে'
            : recurringEnabled
              ? 'হিসাব ও রিকারিং নিয়ম যোগ হয়েছে'
              : 'নতুন হিসাব যোগ হয়েছে'
        );
        setModalOpen(false);
      }
      queryClient.invalidateQueries({ queryKey: ['dashboard', accountId] });
      queryClient.invalidateQueries({ queryKey: ['wallets', accountId] });
      queryClient.invalidateQueries({ queryKey: ['budgets', accountId] });
      queryClient.invalidateQueries({ queryKey: ['transactions-analytics', accountId] });
      queryClient.invalidateQueries({ queryKey: ['recurring', accountId] });
    },
    onError: (err) => {
      setFormError(err instanceof ApiError ? err.message : 'সংরক্ষণ করা যায়নি');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (tx: Transaction) => {
      if (!isOnline || isOfflineAuth) {
        throw new ApiError('অফলাইনে হিসাব মুছে ফেলা যায় না। ইন্টারনেট চালু করুন।', 0);
      }
      return apiRequest(`/accounts/${accountId}/transactions/${tx.id}`, {
        method: 'DELETE',
        idempotencyKey: makeIdempotencyKey(),
      });
    },
    onSuccess: () => {
      pushToast('success', 'হিসাব ট্র্যাশে পাঠানো হয়েছে');
      setDeletingTx(null);
      queryClient.invalidateQueries({ queryKey: ['dashboard', accountId] });
      queryClient.invalidateQueries({ queryKey: ['wallets', accountId] });
      queryClient.invalidateQueries({ queryKey: ['budgets', accountId] });
      queryClient.invalidateQueries({ queryKey: ['transactions-trash', accountId] });
      queryClient.invalidateQueries({ queryKey: ['transactions-analytics', accountId] });
    },
    onError: (err) => {
      pushToast('error', err instanceof ApiError ? err.message : 'মুছে ফেলা যায়নি');
    },
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: number[]) => {
      if (!isOnline || isOfflineAuth) {
        throw new ApiError('অফলাইনে হিসাব মুছে ফেলা যায় না। ইন্টারনেট চালু করুন।', 0);
      }
      return apiRequest<{ message: string }>(`/accounts/${accountId}/transactions/bulk-delete`, {
        method: 'POST',
        body: { ids },
      });
    },
    onSuccess: (res) => {
      pushToast('success', res.message || 'নির্বাচিত লেনদেন ট্র্যাশে পাঠানো হয়েছে');
      setSelectedIds([]);
      setSelectionMode(false);
      setBulkDeleteOpen(false);
      queryClient.invalidateQueries({ queryKey: ['dashboard', accountId] });
      queryClient.invalidateQueries({ queryKey: ['wallets', accountId] });
      queryClient.invalidateQueries({ queryKey: ['budgets', accountId] });
      queryClient.invalidateQueries({ queryKey: ['transactions-trash', accountId] });
      queryClient.invalidateQueries({ queryKey: ['transactions-analytics', accountId] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'মুছে ফেলা যায়নি'),
  });

  const summary = dashboardQuery.data;
  const txList = summary?.transactions.data ?? [];

  // Group transactions by date for the airy reference feed
  const groupedDays = useMemo(() => {
    const map = new Map<string, { date: string; income: number; expense: number; items: Transaction[] }>();
    for (const tx of txList) {
      const key = tx.occurred_at.slice(0, 10);
      let group = map.get(key);
      if (!group) {
        group = { date: key, income: 0, expense: 0, items: [] };
        map.set(key, group);
      }
      const amt = Number(tx.base_amount);
      if (tx.type === 'income') group.income += amt;
      else group.expense += amt;
      group.items.push(tx);
    }
    return Array.from(map.values());
  }, [txList]);

  const totalIncNum = Number(summary?.total_income ?? 0);
  const totalExpNum = Number(summary?.total_expense ?? 0);
  const netBalanceNum = Number(summary?.closing_balance ?? 0);
  const incExpSum = totalIncNum + totalExpNum;
  const incPct = incExpSum > 0 ? Math.round((totalIncNum / incExpSum) * 100) : 0;
  const expPct = incExpSum > 0 ? 100 - incPct : 0;

  const selectedRows = txList.filter((tx) => selectedIds.includes(tx.id));
  const selectedNet = selectedRows.reduce(
    (acc, tx) => acc + (tx.type === 'income' ? Number(tx.base_amount) : -Number(tx.base_amount)),
    0
  );

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    setSelectedIds(selectedIds.length === txList.length ? [] : txList.map((tx) => tx.id));
  };

  const dismissTip = () => {
    setTipDismissed(true);
    try {
      localStorage.setItem('aybay-tip-dismissed', '1');
    } catch {
      // ignore
    }
  };

  const txTotalCount = summary?.transaction_count ?? 0;
  const showOnboardingTip = !tipDismissed && txTotalCount >= 1 && txTotalCount < 4;

  return (
    <div className="pb-24">
      {/* 2-Column Reference Layout: Feed (Left) + Sticky Summary (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] xl:grid-cols-[1fr_360px] gap-6 items-start">
        {/* ==================== LEFT COLUMN ==================== */}
        <div className="space-y-4 min-w-0">
          {/* Search Bar + Filter Button + More Options (⋮) */}
          <div className="flex items-center gap-2.5">
            {searchAsCategory ? (
              <div className="flex-1">
                <select
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setPage(1);
                  }}
                  className="w-full h-11 rounded-xl border border-[#d6dbd4] dark:border-[#2c3a46] bg-white dark:bg-[#121a21] px-4 text-sm text-[#101820] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-600/25 cursor-pointer"
                >
                  <option value="">সব ক্যাটাগরি (কুইক ফিল্টার)</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name_bn || c.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 h-4.5 w-4.5 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder={locale === 'bn' ? 'সার্চ...' : 'Search...'}
                  className="w-full h-11 rounded-xl border border-[#d6dbd4] dark:border-[#2c3a46] bg-white dark:bg-[#121a21] pl-11 pr-4 text-sm text-[#101820] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-600/25"
                />
              </div>
            )}

            {/* Voice entry shortcut */}
            <Link
              to="/tools"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#d6dbd4] dark:border-[#2c3a46] bg-white dark:bg-[#121a21] hover:bg-brand-50 hover:border-brand-300 dark:hover:bg-brand-900/25 text-brand-700 dark:text-brand-300 transition-colors"
              aria-label="বলে লিখুন"
              title="বলে লিখুন"
            >
              <Mic className="h-4.5 w-4.5" />
            </Link>

            {/* Blue Filter Toggle Button */}
            <div className="relative" ref={filterRef}>
              <button
                type="button"
                onClick={() => setFiltersOpen((v) => !v)}
                className="relative inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand-700 hover:bg-brand-800 text-white transition-colors cursor-pointer"
                aria-label="Filters"
                title="ফিল্টার"
              >
                <SlidersHorizontal className="h-4.5 w-4.5" />
                {activeFilterCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-rose-500 text-[10px] font-bold text-white flex items-center justify-center ring-2 ring-[#f4f6fa] dark:ring-slate-950">
                    {formatDigits(activeFilterCount, numeralStyle)}
                  </span>
                )}
              </button>

              {filtersOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-4 space-y-3 z-40">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">ফিল্টার</span>
                    {activeFilterCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setTypeFilter('all');
                          setCategoryFilter('');
                          setWalletFilter('');
                          setPage(1);
                        }}
                        className="text-xs font-medium text-brand-700 hover:underline cursor-pointer"
                      >
                        রিসেট
                      </button>
                    )}
                  </div>
                  <Field label="ধরন">
                    <Select
                      value={typeFilter}
                      onChange={(e) => {
                        setTypeFilter(e.target.value as 'all' | 'income' | 'expense');
                        setPage(1);
                      }}
                    >
                      <option value="all">সব ধরন (আয় ও ব্যয়)</option>
                      <option value="income">শুধু আয়</option>
                      <option value="expense">শুধু ব্যয়</option>
                    </Select>
                  </Field>
                  <Field label="ক্যাটাগরি">
                    <Select
                      value={categoryFilter}
                      onChange={(e) => {
                        setCategoryFilter(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="">সব ক্যাটাগরি</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name_bn || c.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="ওয়ালেট">
                    <Select
                      value={walletFilter}
                      onChange={(e) => {
                        setWalletFilter(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="">সব ওয়ালেট</option>
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
              )}
            </div>

            {/* White More Options Button (⋮) */}
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#d6dbd4] dark:border-[#2c3a46] bg-white dark:bg-[#121a21] text-slate-700 dark:text-slate-200 hover:bg-[#eef1ec] dark:hover:bg-[#1d2832] transition-colors cursor-pointer"
                aria-label={t('common.moreOptions')}
                title={t('common.moreOptions')}
              >
                <MoreVertical className="h-4.5 w-4.5" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl py-2 z-40">
                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); setCategoriesOpen(true); }}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Shapes className="h-4.5 w-4.5 text-slate-500" />
                    <span>ক্যাটাগরি</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); setTrashOpen(true); }}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Trash2 className="h-4.5 w-4.5 text-slate-500" />
                    <span>ট্র্যাশ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); setGraphOpen(true); }}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <PieChart className="h-4.5 w-4.5 text-slate-500" />
                    <span>গ্রাফ দেখুন</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); setCalendarOpen(true); }}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <CalendarDays className="h-4.5 w-4.5 text-slate-500" />
                    <span>এক নজরে</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); setQuickOpen(true); }}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Zap className="h-4.5 w-4.5 text-slate-500" />
                    <span>কুইক এন্ট্রি</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); setRecurringOpen(true); }}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Timer className="h-4.5 w-4.5 text-slate-500" />
                    <span>রিপিট</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setSelectionMode((v) => !v);
                      setSelectedIds([]);
                    }}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <CheckSquare className={cn('h-4.5 w-4.5', selectionMode ? 'text-brand-700' : 'text-slate-500')} />
                    <span>{selectionMode ? 'নির্বাচন বন্ধ করুন' : 'নির্বাচন'}</span>
                  </button>

                  <div className="my-1.5 border-t border-slate-100 dark:border-slate-800" />

                  <label className="flex items-center justify-between gap-3 px-4 py-2 text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                    <span>সার্চের জায়গায় ক্যাটাগরি</span>
                    <input
                      type="checkbox"
                      checked={searchAsCategory}
                      onChange={(e) => setSearchAsCategory(e.target.checked)}
                      className="h-4 w-4 rounded accent-brand-700 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-3 px-4 py-2 text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                    <span>বিবরণ শব্দটা দেখান</span>
                    <input
                      type="checkbox"
                      checked={showDescriptionLabel}
                      onChange={(e) => setShowDescriptionLabel(e.target.checked)}
                      className="h-4 w-4 rounded accent-brand-700 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-3 px-4 py-2 text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                    <span>মাসিক পার্সেন্টেজ বার</span>
                    <input
                      type="checkbox"
                      checked={showMonthlyPercentBar}
                      onChange={(e) => setShowMonthlyPercentBar(e.target.checked)}
                      className="h-4 w-4 rounded accent-brand-700 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-3 px-4 py-2 text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                    <span className="inline-flex items-center gap-1.5">
                      <LayoutGrid className="h-3.5 w-3.5 text-slate-400" />
                      হোম উইজেট
                    </span>
                    <input
                      type="checkbox"
                      checked={showHomeWidgets}
                      onChange={(e) => setShowHomeWidgets(e.target.checked)}
                      className="h-4 w-4 rounded accent-brand-700 cursor-pointer"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>

          {/* Optional Home Widget Strip (হোম উইজেট) */}
          {showHomeWidgets && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Link
                to="/wallets"
                className="rounded-xl bg-white dark:bg-[#121a21] border border-[#e2e6e0] dark:border-[#24303a] p-4 hover:border-brand-400 dark:hover:border-brand-700 transition-colors"
              >
                <p className="text-xs font-medium text-slate-500">মোট ওয়ালেট ব্যালেন্স</p>
                <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                  {walletsQuery.data?.total_balance !== null && walletsQuery.data?.total_balance !== undefined ? (
                    <MoneyText amount={walletsQuery.data.total_balance} symbol={currencySymbol} />
                  ) : (
                    `${Object.keys(walletsQuery.data?.totals_by_currency ?? {}).length} মুদ্রা`
                  )}
                </p>
              </Link>
              <Link
                to="/dues"
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 hover:border-emerald-300 dark:hover:border-emerald-700 transition-colors"
              >
                <p className="text-xs font-medium text-slate-500">পাবো (বাকি)</p>
                <p className="mt-1 text-lg font-bold text-emerald-600 dark:text-emerald-400">
                  <MoneyText amount={duesWidgetQuery.data?.summary.receivable_total ?? 0} symbol={currencySymbol} />
                </p>
              </Link>
              <Link
                to="/dues"
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 hover:border-rose-300 dark:hover:border-rose-700 transition-colors"
              >
                <p className="text-xs font-medium text-slate-500">দিবো (বাকি)</p>
                <p className="mt-1 text-lg font-bold text-rose-600 dark:text-rose-400">
                  <MoneyText amount={duesWidgetQuery.data?.summary.payable_total ?? 0} symbol={currencySymbol} />
                </p>
              </Link>
            </div>
          )}

          {/* Selection mode toolbar */}
          {selectionMode && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-brand-50 dark:bg-brand-950/35 border border-brand-200 dark:border-brand-800 px-4 py-2.5 text-sm">
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-2 font-medium text-slate-800 dark:text-slate-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={txList.length > 0 && selectedIds.length === txList.length}
                    onChange={toggleSelectAll}
                    className="h-4 w-4 rounded accent-brand-700 cursor-pointer"
                  />
                  সব নির্বাচন ({formatDigits(selectedIds.length, numeralStyle)})
                </label>
                {selectedIds.length > 0 && (
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    নিট: <MoneyText amount={selectedNet} symbol={currencySymbol} signed />
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {selectedIds.length > 0 && (
                  <Button size="sm" variant="danger" onClick={() => setBulkDeleteOpen(true)}>
                    <Trash2 className="h-3.5 w-3.5" />
                    ট্র্যাশে পাঠান ({formatDigits(selectedIds.length, numeralStyle)})
                  </Button>
                )}
                <button
                  type="button"
                  onClick={() => { setSelectionMode(false); setSelectedIds([]); }}
                  className="rounded-lg p-1 text-slate-500 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="Close selection mode"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* Date-Grouped Transaction Feed */}
          {dashboardQuery.isLoading ? (
            <PageSkeleton cards={2} />
          ) : dashboardQuery.isError ? (
            <ErrorState onRetry={() => void dashboardQuery.refetch()} />
          ) : groupedDays.length === 0 ? (
            <Card className="p-8">
              <EmptyState
                icon={<SlidersHorizontal className="h-7 w-7" />}
                title={t('dashboard.emptyTitle')}
                description={t('dashboard.emptyDesc')}
                action={
                  <div className="flex items-center gap-2">
                    <Button variant="income" onClick={() => openCreateModal('income')}>
                      <Plus className="h-4 w-4" /> {t('dashboard.addIncome')}
                    </Button>
                    <Button variant="expense" onClick={() => openCreateModal('expense')}>
                      <Minus className="h-4 w-4" /> {t('dashboard.addExpense')}
                    </Button>
                  </div>
                }
              />
            </Card>
          ) : (
            <div className="space-y-4">
              {groupedDays.map((group) => {
                const dayNet = group.income - group.expense;
                const stamp = getDayStamp(group.date, locale);
                return (
                  <section
                    key={group.date}
                    className="rounded-2xl border border-[#e1e4dc] dark:border-[#20302e] bg-white dark:bg-[#101918] overflow-hidden sheet-elevated"
                  >
                    {/* Voucher Day Header: Bold Date Stamp + Crisp Daily Flow */}
                    <div className="flex items-center justify-between gap-3 px-4 py-3 bg-[#f7f8f4] dark:bg-[#14201e] border-b border-[#e5e8e1] dark:border-[#20302e]">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-[#06352e] text-white leading-none">
                          <span className="text-[17px] font-bold tabular-nums">{stamp.day}</span>
                          <span className="text-[9px] text-brass-300 mt-0.5 truncate max-w-[38px]">{stamp.month.slice(0, 4)}</span>
                        </div>
                        <div className="leading-tight min-w-0">
                          <p className="text-sm font-bold text-[#0f1c19] dark:text-slate-100 truncate">
                            {formatDateDisplay(group.date, locale)}
                          </p>
                          <p className="text-[11px] text-[#52635e] dark:text-slate-400">
                            {formatDigits(group.items.length, numeralStyle)}টি হিসাব
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 sm:gap-3 text-xs font-semibold tabular-nums shrink-0">
                        {group.income > 0 && (
                          <span className="rounded-lg bg-emerald-50 dark:bg-emerald-950/60 px-2 py-1 text-emerald-700 dark:text-emerald-300">
                            +<MoneyText amount={group.income} symbol="" />
                          </span>
                        )}
                        {group.expense > 0 && (
                          <span className="rounded-lg bg-rose-50 dark:bg-rose-950/60 px-2 py-1 text-rose-700 dark:text-rose-300">
                            -<MoneyText amount={group.expense} symbol="" />
                          </span>
                        )}
                        <span className="hidden sm:inline-block rounded-lg bg-[#edf0ea] dark:bg-[#1b2927] px-2 py-1 text-[#06352e] dark:text-brand-200">
                          <MoneyText amount={dayNet} symbol={currencySymbol} signed />
                        </span>
                      </div>
                    </div>

                    {/* Ruled Voucher Rows with Category Icon Squircle */}
                    <div className="divide-y divide-[#edf0ea] dark:divide-[#1a2725]">
                      {group.items.map((tx) => {
                        const isInc = tx.type === 'income';
                        const catLabel = tx.category?.name_bn || tx.category?.name;
                        const catEmoji = tx.category?.icon;
                        const primaryText = tx.description
                          ? (showDescriptionLabel ? `বিবরণ: ${tx.description}` : tx.description)
                          : (showDescriptionLabel
                              ? `বিবরণ: ${catLabel || (isInc ? 'আয়' : 'ব্যয়')}`
                              : (catLabel || (isInc ? 'আয়' : 'ব্যয়')));
                        const timeLabel = formatTimeShort(tx.created_at, locale);

                        return (
                          <div
                            key={tx.id}
                            className={cn(
                              'group relative flex items-center gap-3.5 px-4 py-3.5 transition-colors',
                              isInc
                                ? 'hover:bg-[#f2faf5] dark:hover:bg-emerald-950/15'
                                : 'hover:bg-[#fdf4f4] dark:hover:bg-rose-950/15',
                              selectionMode && selectedIds.includes(tx.id) && 'bg-brand-50/70 dark:bg-brand-950/25'
                            )}
                          >
                            {selectionMode && (
                              <input
                                type="checkbox"
                                checked={selectedIds.includes(tx.id)}
                                onChange={() => toggleSelect(tx.id)}
                                className="h-4 w-4 shrink-0 rounded accent-brand-700 cursor-pointer"
                              />
                            )}

                            {/* Squircle Icon Medallion */}
                            <div
                              className={cn(
                                'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-base font-bold',
                                isInc
                                  ? 'bg-[#e3f5ea] dark:bg-emerald-900/45 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-[#fce9e9] dark:bg-rose-900/45 text-rose-700 dark:text-rose-300'
                              )}
                            >
                              {catEmoji ? (
                                <span aria-hidden="true">{catEmoji}</span>
                              ) : isInc ? (
                                <ArrowDownLeft className="h-4.5 w-4.5 stroke-[2.25]" />
                              ) : (
                                <ArrowUpRight className="h-4.5 w-4.5 stroke-[2.25]" />
                              )}
                            </div>

                            {/* Description + meta */}
                            <div className="flex-1 min-w-0">
                              <p className="text-[15px] font-semibold text-[#0f1c19] dark:text-slate-100 truncate">
                                {primaryText}
                              </p>
                              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#52635e] dark:text-slate-400">
                                {timeLabel && <span>{timeLabel}</span>}
                                {catLabel && tx.description && (
                                  <Badge tone={isInc ? 'emerald' : 'rose'} className="py-0 text-[10px]">
                                    {catLabel}
                                  </Badge>
                                )}
                                {tx.wallet?.name && (
                                  <span className="rounded bg-[#f0f2ed] dark:bg-[#1a2624] px-1.5 py-0.5 text-[11px] font-medium text-[#3b4d48] dark:text-slate-300">
                                    {tx.wallet.name}
                                  </span>
                                )}
                                {tx.receipt_url && (
                                  <button
                                    type="button"
                                    onClick={() => setPreviewReceiptUrl(tx.receipt_url!)}
                                    className="inline-flex items-center gap-1 rounded bg-brass-50 dark:bg-brass-500/15 border border-brass-300/60 px-2 py-0.5 text-[11px] font-medium text-brass-600 dark:text-brass-300 hover:bg-brass-100 cursor-pointer"
                                  >
                                    <Paperclip className="h-3 w-3" />
                                    রসিদ
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Amount */}
                            <p
                              className={cn(
                                'text-base sm:text-[17px] font-bold tabular-nums whitespace-nowrap',
                                isInc ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                              )}
                            >
                              {isInc ? '+' : '-'}<MoneyText amount={tx.amount} symbol={currencySymbol} />
                            </p>

                            {/* Row action menu */}
                            <div className="relative shrink-0" onMouseDown={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={() => setRowMenuId(rowMenuId === tx.id ? null : tx.id)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/80 hover:text-slate-700 dark:hover:bg-slate-800 cursor-pointer"
                                aria-label="Row actions"
                              >
                                <MoreVertical className="h-4 w-4" />
                              </button>
                              {rowMenuId === tx.id && (
                                <div className="absolute right-0 mt-1 w-36 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1 z-30">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRowMenuId(null);
                                      openEditModal(tx);
                                    }}
                                    className="flex w-full items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                    সম্পাদনা
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRowMenuId(null);
                                      setDeletingTx(tx);
                                    }}
                                    className="flex w-full items-center gap-2 px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    ট্র্যাশে পাঠান
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}

              {summary && summary.transactions.last_page > 1 && (
                <Pagination
                  meta={{
                    current_page: summary.transactions.current_page,
                    last_page: summary.transactions.last_page,
                    per_page: 50,
                    total: summary.transactions.total,
                  }}
                  onPageChange={setPage}
                />
              )}
            </div>
          )}
        </div>

        {/* ==================== RIGHT COLUMN: Signature Taka-Note Hero Card ==================== */}
        <aside className="order-first lg:order-last lg:sticky lg:top-[88px] space-y-4">
          <div className="relative overflow-hidden rounded-2xl taka-guilloche text-white p-5 shadow-xl shadow-[#06352e]/20 space-y-5">
            {/* Giant subtle watermark */}
            <span
              aria-hidden="true"
              className="pointer-events-none select-none absolute -bottom-8 -right-3 text-[160px] font-bold leading-none text-white/[0.045]"
            >
              ৳
            </span>

            {/* Period Switcher in translucent emerald glass */}
            <div className="relative z-10 flex items-center gap-1 rounded-xl bg-black/20 p-1">
              <button
                type="button"
                onClick={() => { setScope('today'); setPage(1); }}
                className={cn(
                  'flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                  scope === 'today'
                    ? 'bg-brass-400 text-[#06352e]'
                    : 'text-emerald-100/80 hover:text-white'
                )}
              >
                আজ
              </button>

              <div
                className={cn(
                  'flex-[1.6] flex items-center justify-between rounded-lg px-1 py-1 text-xs font-semibold transition-colors',
                  scope === 'month'
                    ? 'bg-brass-400 text-[#06352e]'
                    : 'text-emerald-100/80 hover:bg-white/10'
                )}
              >
                <button
                  type="button"
                  onClick={() => {
                    setScope('month');
                    setMonth((m) => shiftMonth(m, -1));
                    setPage(1);
                  }}
                  className="p-0.5 rounded hover:bg-black/10 cursor-pointer"
                  aria-label="Previous month"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => { setScope('month'); setPage(1); }}
                  className="truncate px-1 cursor-pointer"
                >
                  {shortMonthName(month, locale)}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScope('month');
                    setMonth((m) => shiftMonth(m, 1));
                    setPage(1);
                  }}
                  className="p-0.5 rounded hover:bg-black/10 cursor-pointer"
                  aria-label="Next month"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => { setScope('all'); setPage(1); }}
                className={cn(
                  'flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                  scope === 'all'
                    ? 'bg-brass-400 text-[#06352e]'
                    : 'text-emerald-100/80 hover:text-white'
                )}
              >
                মোট
              </button>
            </div>

            {/* Hero Net Balance */}
            <div className="relative z-10 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-emerald-200/85">
                  {scope === 'today' ? 'আজকের অবশিষ্ট' : scope === 'all' ? 'মোট অবশিষ্ট' : `${shortMonthName(month, locale)} এর অবশিষ্ট`}
                </p>
                {(usingCachedDashboard || !isOnline || isOfflineAuth) && (
                  <span className="rounded-full bg-brass-400/20 border border-brass-300/40 px-2 py-0.5 text-[10px] font-semibold text-brass-300">
                    পুরনো (অফলাইন)
                  </span>
                )}
              </div>
              <p className="text-[34px] sm:text-[38px] font-bold leading-none tracking-[-0.025em] tabular-nums">
                <MoneyText amount={netBalanceNum} symbol={currencySymbol} />
              </p>
            </div>

            {/* Dual Income / Expense Tiles */}
            <div className="relative z-10 grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-white/[0.08] border border-white/10 p-3">
                <div className="flex items-center justify-between text-[11px] text-emerald-200/85">
                  <span>আয়</span>
                  <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-300" />
                </div>
                <p className="mt-1 text-lg font-bold tabular-nums text-emerald-200">
                  <MoneyText amount={totalIncNum} symbol={currencySymbol} />
                </p>
              </div>
              <div className="rounded-xl bg-white/[0.08] border border-white/10 p-3">
                <div className="flex items-center justify-between text-[11px] text-rose-200/85">
                  <span>ব্যয়</span>
                  <ArrowUpRight className="h-3.5 w-3.5 text-rose-300" />
                </div>
                <p className="mt-1 text-lg font-bold tabular-nums text-rose-200">
                  <MoneyText amount={totalExpNum} symbol={currencySymbol} />
                </p>
              </div>
            </div>

            {/* Cashflow Ratio Meter */}
            {(incExpSum > 0 || showMonthlyPercentBar) && (
              <div className="relative z-10 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-emerald-100/80 tabular-nums">
                  <span>আয় {formatDigits(incPct, numeralStyle)}%</span>
                  <span>ব্যয় {formatDigits(expPct, numeralStyle)}%</span>
                </div>
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-black/25">
                  {incPct > 0 && <div className="bg-emerald-400 transition-all" style={{ width: `${incPct}%` }} />}
                  {expPct > 0 && <div className="bg-rose-400 transition-all" style={{ width: `${expPct}%` }} />}
                </div>
              </div>
            )}

            {/* Direct Quick Add Actions */}
            <div className="relative z-10 grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => openCreateModal('income')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500/90 hover:bg-emerald-400 text-[#052922] py-2.5 text-xs font-bold transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5 stroke-[2.75]" />
                আয় লিখুন
              </button>
              <button
                type="button"
                onClick={() => openCreateModal('expense')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-500/90 hover:bg-rose-400 text-white py-2.5 text-xs font-bold transition-colors cursor-pointer"
              >
                <Minus className="h-3.5 w-3.5 stroke-[2.75]" />
                ব্যয় লিখুন
              </button>
            </div>

            {/* Carryover Footer */}
            {(scope === 'month' && (Number(summary?.opening_balance ?? 0) !== 0 || (summary?.carryover_mode === 'wallet_balances' && Number(summary?.period_adjustments ?? 0) !== 0))) && (
              <div className="relative z-10 border-t border-white/12 pt-3 space-y-1 text-[11px] text-emerald-100/80">
                {Number(summary?.opening_balance ?? 0) !== 0 && (
                  <div className="flex items-center justify-between">
                    <span>প্রারম্ভিক ব্যালেন্স</span>
                    <span className="font-semibold text-white tabular-nums">
                      <MoneyText amount={summary?.opening_balance ?? 0} symbol={currencySymbol} />
                    </span>
                  </div>
                )}
                {summary?.carryover_mode === 'wallet_balances' && Number(summary?.period_adjustments ?? 0) !== 0 && (
                  <div className="flex items-center justify-between">
                    <span>দেনা-পাওনা / সঞ্চয় সমন্বয়</span>
                    <span className="font-semibold text-white tabular-nums">
                      <MoneyText amount={summary?.period_adjustments ?? 0} symbol={currencySymbol} signed />
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* ==================== FLOATING ACTION BUTTON (+ নতুন) & TIP ==================== */}
      <div className="fixed bottom-6 right-6 z-30 flex items-end gap-4">
        {showOnboardingTip && (
          <div className="hidden sm:block max-w-[260px] rounded-2xl bg-[#06352e] text-white p-4 shadow-xl relative border border-white/10">
            <button
              type="button"
              onClick={dismissTip}
              className="absolute top-2 right-2 rounded-full p-1 text-emerald-200 hover:bg-white/15 hover:text-white cursor-pointer"
              aria-label="Dismiss tip"
            >
              <X className="h-3.5 w-3.5" />
            </button>
            <p className="text-sm font-bold leading-snug pr-5">দারুণ! প্রথম হিসাব হয়ে গেছে</p>
            <p className="mt-1 text-xs text-emerald-100/80">আজকের আরেকটা আয় বা খরচ লিখে ফেলুন</p>
            <div className="mt-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                {[0, 1, 2, 3].map((i) => (
                  <span
                    key={i}
                    className={cn(
                      'h-1.5 w-4 rounded-full',
                      i < txTotalCount ? 'bg-brass-400' : 'bg-white/25'
                    )}
                  />
                ))}
              </div>
              <span className="text-[11px] font-medium text-brass-300">
                ৪টার মধ্যে {formatDigits(txTotalCount, numeralStyle)}টা
              </span>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => openCreateModal('expense')}
          className="inline-flex items-center gap-2.5 rounded-full bg-[#06352e] hover:bg-[#08443d] active:scale-[0.98] text-white pl-2.5 pr-5 py-2.5 text-sm font-bold shadow-xl shadow-[#06352e]/30 border border-brass-400/30 transition-all cursor-pointer"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brass-400 text-[#06352e]">
            <Plus className="h-4.5 w-4.5 stroke-[2.75]" />
          </span>
          <span>{locale === 'bn' ? 'নতুন হিসাব' : 'New Entry'}</span>
        </button>
      </div>

      {/* ==================== CREATE / EDIT MODAL + FLOATING CALCULATOR ==================== */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            onClick={() => setModalOpen(false)}
          />
          <div className="relative z-10 flex flex-col lg:flex-row items-center lg:items-start gap-4 w-full max-w-lg lg:max-w-[796px]">
            {/* Main Entry Modal Card */}
            <div className="w-full max-w-lg rounded-xl bg-white dark:bg-[#121a21] border border-[#e2e6e0] dark:border-[#24303a] shadow-2xl overflow-visible">
              {/* Modal Header */}
              <div className="flex items-center justify-between px-6 pt-5 pb-3">
                <div className="flex items-center gap-2">
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                    {editingTx ? 'সম্পাদনা' : 'নতুন'}
                  </h2>
                  {quickEntryMode && quickSavedCount > 0 && (
                    <Badge tone="emerald">যোগ হয়েছে: {formatDigits(quickSavedCount, numeralStyle)}</Badge>
                  )}
                  {recurringEnabled && !editingTx && (
                    <Badge tone="brand">
                      <Timer className="h-3 w-3 mr-1" /> রিকারিং
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-1 relative" ref={modalMenuRef}>
                  <button
                    type="button"
                    onClick={() => setModalMenuOpen((v) => !v)}
                    className={cn(
                      'rounded-full p-2 transition-colors cursor-pointer',
                      modalMenuOpen
                        ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/30'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    )}
                    title="আরও অপশন"
                    aria-label="Entry options"
                  >
                    <MoreVertical className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="rounded-full p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                    aria-label="Close"
                  >
                    <X className="h-5 w-5" />
                  </button>

                  {/* Modal ⋮ Popover (matched to uploaded screenshot) */}
                  {modalMenuOpen && (
                    <div className="absolute right-0 top-11 w-64 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl py-2 z-50">
                      {!editingTx && (
                        <>
                          <label className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                            <span className="flex items-center gap-2.5">
                              <Zap className="h-4.5 w-4.5 text-slate-600 dark:text-slate-300 shrink-0" />
                              <span>
                                <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">কুইক এন্ট্রি</span>
                                <span className="block text-[11px] text-slate-500">বারবার লেখা এন্ট্রি এক চাপে</span>
                              </span>
                            </span>
                            <input
                              type="checkbox"
                              checked={quickEntryMode}
                              onChange={(e) => setQuickEntryMode(e.target.checked)}
                              className="h-4 w-4 rounded accent-brand-700 cursor-pointer"
                            />
                          </label>
                          <label className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                            <span className="flex items-center gap-2.5">
                              <Timer className="h-4.5 w-4.5 text-slate-600 dark:text-slate-300 shrink-0" />
                              <span>
                                <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">রিকারিং</span>
                                <span className="block text-[11px] text-slate-500">নির্দিষ্ট দিনে নিজে থেকে যোগ</span>
                              </span>
                            </span>
                            <input
                              type="checkbox"
                              checked={recurringEnabled}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setModalMenuOpen(false);
                                  setRecurringSetupOpen(true);
                                } else {
                                  setRecurringEnabled(false);
                                }
                              }}
                              className="h-4 w-4 rounded accent-brand-700 cursor-pointer"
                            />
                          </label>
                          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                        </>
                      )}
                      <label className="flex items-center justify-between gap-3 px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                        <span className="text-sm font-medium text-slate-800 dark:text-slate-100">ক্যাটাগরি ও ওয়ালেট</span>
                        <input
                          type="checkbox"
                          checked={showModalExtras}
                          onChange={(e) => setShowModalExtras(e.target.checked)}
                          className="h-4 w-4 rounded accent-brand-700 cursor-pointer"
                        />
                      </label>
                    </div>
                  )}
                </div>
              </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveMutation.mutate();
              }}
              className="px-6 pb-6 space-y-4"
            >
              {(!isOnline || isOfflineAuth) && !editingTx && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2 text-xs text-amber-800 dark:text-amber-200">
                  অফলাইন মোড: এই হিসাবটি ডিভাইসে জমা থাকবে এবং ইন্টারনেট এলে পাঠানো হবে। (রসিদ ও রিকারিং শুধু অনলাইনে)
                </div>
              )}
              {formError && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2 text-sm text-rose-600 dark:text-rose-300">
                  {formError}
                </div>
              )}

              {/* Row 1: Date & Time pills (left) + আয় / ব্যয় pill toggle (right) */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const el = dateInputRef.current;
                      if (el && 'showPicker' in el && typeof el.showPicker === 'function') {
                        el.showPicker();
                      } else {
                        el?.focus();
                      }
                    }}
                    className="relative rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 px-3.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    {formatDateDisplay(occurredAt, locale)}
                    <input
                      ref={dateInputRef}
                      type="date"
                      required
                      value={occurredAt}
                      onChange={(e) => setOccurredAt(e.target.value)}
                      className="sr-only"
                      tabIndex={-1}
                    />
                  </button>
                  <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                    {entryTime || new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })}
                  </span>
                </div>

                <div className="inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-800 p-1">
                  <button
                    type="button"
                    onClick={() => { setTxType('income'); setCategoryId(''); }}
                    className={cn(
                      'rounded-full px-4 py-1 text-xs font-bold transition-all cursor-pointer',
                      txType === 'income'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    )}
                  >
                    আয়
                  </button>
                  <button
                    type="button"
                    onClick={() => { setTxType('expense'); setCategoryId(''); }}
                    className={cn(
                      'rounded-full px-4 py-1 text-xs font-bold transition-all cursor-pointer',
                      txType === 'expense'
                        ? 'bg-[#dc2626] text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    )}
                  >
                    ব্যয়
                  </button>
                </div>
              </div>

              {/* Row 2: Amount box with calculator support (e.g. 20+20, ৫০×২) + inline Receipt button */}
              <div className="rounded-xl border border-[#d6dbd4] dark:border-[#2c3a46] bg-white dark:bg-[#0d141a] px-4 py-3 flex items-center justify-between gap-3 focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-600/20 transition-all">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                      টাকার পরিমাণ লিখুন
                    </label>
                    {isCalculation(amount) && evaluateAmount(amount) !== null && (
                      <span className="rounded-md bg-brand-50 dark:bg-brand-900/30 px-2 py-0.5 text-[11px] font-bold text-brand-700 dark:text-brand-300 tabular-nums">
                        = {formatDigits(evaluateAmount(amount)!, numeralStyle)}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    autoFocus
                    value={amount}
                    onChange={(e) => {
                      setAmount(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    placeholder="0 (যেমন: 20+20)"
                    className="mt-0.5 w-full bg-transparent text-3xl font-bold text-slate-900 dark:text-white placeholder:text-slate-300 placeholder:text-lg focus:outline-none tabular-nums"
                  />
                </div>
                <input
                  ref={receiptInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    setReceiptFile(file);
                    if (file) setRemoveReceipt(false);
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => receiptInputRef.current?.click()}
                  className={cn(
                    'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors cursor-pointer',
                    receiptFile || (editingTx?.receipt_url && !removeReceipt)
                      ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300'
                      : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                  )}
                  title="রসিদের ছবি বা PDF যোগ করুন"
                  aria-label="Upload receipt"
                >
                  <ImagePlus className="h-6 w-6 stroke-[1.75]" />
                </button>
              </div>

              {/* Attached receipt status chip */}
              {receiptFile && (
                <div className="flex items-center justify-between rounded-lg bg-brand-50 dark:bg-brand-900/20 px-3 py-1.5 text-xs text-brand-800 dark:text-brand-300">
                  <span className="truncate font-medium">রসিদ: {receiptFile.name}</span>
                  <button type="button" onClick={() => setReceiptFile(null)} className="text-rose-600 hover:underline ml-2 shrink-0 cursor-pointer">
                    সরান
                  </button>
                </div>
              )}
              {editingTx?.receipt_url && !removeReceipt && !receiptFile && (
                <div className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setPreviewReceiptUrl(editingTx.receipt_url!)}
                    className="text-brand-700 hover:underline font-medium cursor-pointer"
                  >
                    বর্তমান রসিদ দেখুন
                  </button>
                  <button
                    type="button"
                    onClick={() => setRemoveReceipt(true)}
                    className="text-rose-600 hover:underline cursor-pointer"
                  >
                    সরিয়ে ফেলুন
                  </button>
                </div>
              )}

              {/* Row 3: Description textarea with Receipt icon */}
              <div className="rounded-xl border border-[#d6dbd4] dark:border-[#2c3a46] bg-white dark:bg-[#0d141a] p-3.5 flex items-start gap-2.5 focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-600/20 transition-all">
                <ReceiptText className="h-5 w-5 text-slate-400 mt-0.5 shrink-0" />
                <div className="flex-1 min-w-0">
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="বিবরণ (অপশনাল)"
                    className="w-full resize-y bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                  />
                  {suggestedCategory && (
                    <button
                      type="button"
                      onClick={() => {
                        setCategoryId(String(suggestedCategory.id));
                        setSuggestedCategory(null);
                      }}
                      className="mt-1 inline-flex items-center gap-1 rounded-md bg-brand-50 dark:bg-brand-900/30 px-2.5 py-0.5 text-xs font-medium text-brand-800 dark:text-brand-300 cursor-pointer"
                    >
                      প্রস্তাবিত: {suggestedCategory.name_bn || suggestedCategory.name}
                    </button>
                  )}
                </div>
              </div>

              {/* Optional Category / Wallet / FX (toggle via ⋮ or auto-shown when FX needed) */}
              {(showModalExtras || needsExchangeRate) && (
                <div className="space-y-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 p-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label="ক্যাটাগরি">
                      <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                        <option value="">নির্বাচন করুন</option>
                        {filteredCategories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {categoryLabel(c)}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="ওয়ালেট">
                      <Select
                        value={walletId}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setWalletId(nextId);
                          const w = wallets.find((item) => String(item.id) === nextId);
                          if (w && w.currency !== baseCurrency) {
                            setTxCurrency(w.currency);
                          } else if (txCurrency && (!w || w.currency === baseCurrency)) {
                            setTxCurrency('');
                            setExchangeRate('');
                          }
                        }}
                      >
                        <option value="">কোনো ওয়ালেট নয়</option>
                        {wallets.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name} ({w.currency})
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </div>
                  {needsExchangeRate && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Field label="মুদ্রা">
                        <Input
                          maxLength={10}
                          value={effectiveCurrency}
                          onChange={(e) => setTxCurrency(e.target.value.toUpperCase())}
                        />
                      </Field>
                      <Field label={`বিনিময় হার (1 ${effectiveCurrency} = ? ${baseCurrency})`}>
                        <Input
                          type="number"
                          step="0.000001"
                          min="0.000001"
                          required
                          value={exchangeRate}
                          onChange={(e) => setExchangeRate(e.target.value)}
                        />
                      </Field>
                    </div>
                  )}
                </div>
              )}

              {/* Full-width primary CTA */}
              <button
                type="submit"
                disabled={saveMutation.isPending}
                className="w-full h-12 rounded-xl bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white text-base font-bold transition-colors cursor-pointer"
              >
                {saveMutation.isPending
                  ? 'সংরক্ষণ হচ্ছে...'
                  : editingTx
                    ? 'আপডেট করুন'
                    : !isOnline || isOfflineAuth
                      ? 'অফলাইনে জমা রাখুন'
                      : 'অ্যাড করুন'}
              </button>
            </form>
            </div>

            {/* Floating Calculator Pad beside modal on desktop */}
            <div className="hidden lg:block">
              <CalculatorPad value={amount} onChange={(next) => { setAmount(next); if (formError) setFormError(null); }} />
            </div>
          </div>

          <RecurringSetupModal
            open={recurringSetupOpen}
            initial={recurringConfig}
            onClose={() => setRecurringSetupOpen(false)}
            onSave={(cfg) => {
              setRecurringConfig(cfg);
              setRecurringEnabled(true);
              setRecurringSetupOpen(false);
            }}
          />
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletingTx)}
        onClose={() => setDeletingTx(null)}
        onConfirm={() => deletingTx && deleteMutation.mutate(deletingTx)}
        title="হিসাব ট্র্যাশে পাঠাবেন?"
        description="এই লেনদেনটি ট্র্যাশে যাবে এবং সংশ্লিষ্ট ওয়ালেট ব্যালেন্স সমন্বয় হবে। পরে পুনরুদ্ধার করতে পারবেন।"
        loading={deleteMutation.isPending}
      />

      <ConfirmDialog
        open={bulkDeleteOpen}
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={() => bulkDeleteMutation.mutate(selectedIds)}
        title={`${formatDigits(selectedIds.length, numeralStyle)}টি লেনদেন ট্র্যাশে পাঠাবেন?`}
        description="সব নির্বাচিত লেনদেন ট্র্যাশে যাবে এবং সংশ্লিষ্ট ওয়ালেট ব্যালেন্স সমন্বয় হবে। পরে ট্র্যাশ থেকে পুনরুদ্ধার করতে পারবেন।"
        loading={bulkDeleteMutation.isPending}
      />

      {accountId && (
        <>
          <CategoriesModal
            open={categoriesOpen}
            onClose={() => setCategoriesOpen(false)}
            accountId={accountId}
            categories={categories}
          />
          <TrashModal
            open={trashOpen}
            onClose={() => setTrashOpen(false)}
            accountId={accountId}
            currencySymbol={currencySymbol}
          />
          <GraphModal
            open={graphOpen}
            onClose={() => setGraphOpen(false)}
            accountId={accountId}
            month={month}
            currencySymbol={currencySymbol}
          />
          <CalendarGlanceModal
            open={calendarOpen}
            onClose={() => setCalendarOpen(false)}
            accountId={accountId}
            month={month}
            currencySymbol={currencySymbol}
          />
          <QuickEntryModal
            open={quickOpen}
            onClose={() => setQuickOpen(false)}
            accountId={accountId}
            categories={categories}
            wallets={wallets}
            baseCurrency={baseCurrency}
          />
          <RecurringModal
            open={recurringOpen}
            onClose={() => setRecurringOpen(false)}
            accountId={accountId}
            categories={categories}
            wallets={wallets}
            currencySymbol={currencySymbol}
          />
        </>
      )}
      <Modal
        open={Boolean(previewReceiptUrl)}
        onClose={() => setPreviewReceiptUrl(null)}
        title="রসিদ প্রিভিউ"
        maxWidthClass="max-w-2xl"
      >
        {previewReceiptUrl && (
          <div className="space-y-3">
            <img
              src={previewReceiptUrl}
              alt="Receipt"
              className="max-h-[70vh] w-full object-contain rounded-xl bg-slate-100 dark:bg-slate-800"
            />
            <div className="flex justify-end">
              <a
                href={previewReceiptUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-medium text-brand-700 hover:underline"
              >
                নতুন ট্যাবে খুলুন
              </a>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
