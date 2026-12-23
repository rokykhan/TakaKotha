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
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiRequest, ApiError, makeIdempotencyKey } from '@/lib/api';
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

function formatTimeShort(iso: string | undefined, locale: 'bn' | 'en'): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const raw = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  return locale === 'bn' ? formatDigits(raw, 'bn') : raw;
}

export function DashboardPage() {
  const { t } = useTranslation();
  const { activeAccount, currencySymbol } = useAuth();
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

