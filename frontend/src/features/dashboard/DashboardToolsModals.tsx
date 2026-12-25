import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Pencil,
  Trash2,
  RotateCcw,
  Zap,
  Play,
  Pause,
} from 'lucide-react';
import { apiRequest, ApiError, makeIdempotencyKey } from '@/lib/api';
import { evaluateAmount, isCalculation } from '@/lib/calc';
import { useUiStore } from '@/stores/uiStore';
import type {
  Category,
  PaginationMeta,
  RecurringTransaction,
  Transaction,
  TransactionAnalytics,
  Wallet,
} from '@/types';
import { cn, formatDateDisplay, formatDigits, formatMonthLabel, todayIsoDate } from '@/lib/format';
import { MoneyText } from '@/components/MoneyText';
import { Modal } from '@/components/Modal';
import { Pagination } from '@/components/Pagination';
import { Badge, Button, Field, Input, Select } from '@/components/ui';

const COLOR_PRESETS = ['#10b981', '#0d9488', '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6', '#ec4899', '#f43f5e', '#f97316', '#eab308'];
const EMOJI_PRESETS = [
  '🍔', '🍚', '☕', '🛒', '🏠', '💡', '💧', '📶',
  '🚗', '⛽', '🚌', '✈️', '🛍️', '👕', '📱', '💻',
  '🏥', '💊', '📚', '🎓', '💼', '💰', '💵', '🏦',
  '🎁', '🎉', '🐾', '🎮', '🏋️', '🧾', '🛠️', '📦',
];

const FREQ_LABELS: Record<RecurringTransaction['frequency'], string> = {
  daily: 'প্রতিদিন',
  weekly: 'প্রতি সপ্তাহে',
  monthly: 'প্রতি মাসে',
  yearly: 'প্রতি বছরে',
};

// ---------------------------------------------------------------------------
// 1. Categories CRUD Modal (নতুন ক্যাটাগরি — matched to reference screenshot)
// ---------------------------------------------------------------------------
export function CategoriesModal({
  open,
  onClose,
  accountId,
  categories,
}: {
  open: boolean;
  onClose: () => void;
  accountId: number;
  categories: Category[];
}) {
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<'income' | 'expense' | 'both'>('both');
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const [icon, setIcon] = useState('');
  const [color, setColor] = useState('#2563eb');
  const [pickerOpen, setPickerOpen] = useState(false);

  const resetForm = (nextType: 'income' | 'expense' | 'both' = tab) => {
    setEditing(null);
    setName('');
    setParentId('');
    setIcon('');
    setPickerOpen(false);
    setColor(nextType === 'income' ? '#10b981' : nextType === 'expense' ? '#f43f5e' : '#2563eb');
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const trimmed = name.trim();
      const body = {
        name: trimmed,
        name_bn: trimmed,
        type: tab,
        parent_id: parentId ? Number(parentId) : null,
        icon: icon.trim() || null,
        color,
      };
      if (editing) {
        return apiRequest(`/accounts/${accountId}/categories/${editing.id}`, {
          method: 'PUT',
          body,
        });
      }
      return apiRequest(`/accounts/${accountId}/categories`, {
        method: 'POST',
        body,
      });
    },
    onSuccess: () => {
      pushToast('success', editing ? 'ক্যাটাগরি আপডেট হয়েছে' : 'নতুন ক্যাটাগরি যোগ হয়েছে');
      resetForm(tab);
      queryClient.invalidateQueries({ queryKey: ['categories', accountId] });
      queryClient.invalidateQueries({ queryKey: ['dashboard', accountId] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'সংরক্ষণ করা যায়নি'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/accounts/${accountId}/categories/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      pushToast('success', 'ক্যাটাগরি মুছে ফেলা হয়েছে');
      queryClient.invalidateQueries({ queryKey: ['categories', accountId] });
      queryClient.invalidateQueries({ queryKey: ['dashboard', accountId] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'মুছে ফেলা যায়নি'),
  });

  const visible = categories.filter((c) => c.type === tab || (tab !== 'both' && c.type === 'both'));
  const parents = visible.filter((c) => !c.parent_id);
  const childrenByParent = new Map<number, Category[]>();
  for (const c of visible) {
    if (c.parent_id) {
      const list = childrenByParent.get(c.parent_id) ?? [];
      list.push(c);
      childrenByParent.set(c.parent_id, list);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'ক্যাটাগরি সম্পাদনা' : 'নতুন ক্যাটাগরি'} maxWidthClass="max-w-md">
      <div className="space-y-4">
        {/* 3-tab segmented switcher: আয় | ব্যয় | উভয় */}
        <div className="grid grid-cols-3 gap-2">
          {([
            { id: 'income', label: 'আয়' },
            { id: 'expense', label: 'ব্যয়' },
            { id: 'both', label: 'উভয়' },
          ] as const).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => { setTab(opt.id); if (!editing) setColor(opt.id === 'income' ? '#10b981' : opt.id === 'expense' ? '#f43f5e' : '#2563eb'); }}
              className={cn(
                'rounded-2xl py-2.5 text-sm font-semibold transition-all cursor-pointer',
                tab === opt.id
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-transparent text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            saveMutation.mutate();
          }}
          className="space-y-3"
        >
          {/* Icon button (?) with blue pencil badge + Blue-bordered name input */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setPickerOpen((v) => !v)}
              className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-2 border-blue-200 dark:border-blue-800 bg-[#f4f5f7] dark:bg-slate-800 text-xl font-bold text-slate-500 hover:border-blue-500 transition-colors cursor-pointer"
              title="আইকন ও রঙ নির্বাচন করুন"
              aria-label="Pick icon and color"
            >
              <span>{icon || '?'}</span>
              <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-white shadow ring-2 ring-white dark:ring-slate-900">
                <Pencil className="h-3 w-3" />
              </span>
            </button>

            <input
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="ক্যাটাগরির নাম লিখুন"
              className="flex-1 h-14 rounded-2xl border-2 border-blue-500 bg-white dark:bg-slate-900 px-4 text-base text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
            />
          </div>

          {/* Expandable Emoji, Color & Sub-category picker */}
          {pickerOpen && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {EMOJI_PRESETS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setIcon(icon === em ? '' : em)}
                    className={cn(
                      'h-8 w-8 rounded-lg text-base flex items-center justify-center border cursor-pointer',
                      icon === em
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/40 ring-1 ring-blue-500'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100'
                    )}
                  >
                    {em}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      className={cn(
                        'h-6 w-6 rounded-full cursor-pointer transition-transform',
                        color === c && 'ring-2 ring-offset-2 ring-slate-400 scale-110'
                      )}
                      style={{ backgroundColor: c }}
                      aria-label={c}
                    />
                  ))}
                </div>
                {icon && (
                  <button type="button" onClick={() => setIcon('')} className="text-xs text-rose-500 hover:underline cursor-pointer">
                    আইকন সরান
                  </button>
                )}
              </div>
              <Select value={parentId} onChange={(e) => setParentId(e.target.value)}>
                <option value="">মূল ক্যাটাগরি (কোনো সাব-ক্যাটাগরি নয়)</option>
                {parents
                  .filter((p) => !editing || p.id !== editing.id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.icon ? `${p.icon} ` : ''}{p.name_bn || p.name}
                    </option>
                  ))}
              </Select>
            </div>
          )}

          {/* Side-by-side Cancel / Add buttons */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                if (editing) resetForm(tab);
                else onClose();
              }}
              className="h-12 rounded-2xl bg-[#f3f4f6] dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-bold text-slate-800 dark:text-slate-100 cursor-pointer transition-colors"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="h-12 rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-sm font-bold text-white shadow-lg shadow-blue-600/25 cursor-pointer transition-colors"
            >
              {editing ? 'আপডেট' : 'অ্যাড'}
            </button>
          </div>
        </form>

        {/* Existing categories tree */}
        <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800">
          {parents.length === 0 ? (
            <p className="p-4 text-center text-sm text-slate-500">কোনো ক্যাটাগরি নেই</p>
          ) : (
            parents.flatMap((c) => {
              const subs = childrenByParent.get(c.id) ?? [];
              const renderRow = (item: Category, isChild = false) => (
                <div
                  key={item.id}
                  className={cn(
                    'flex items-center justify-between px-3.5 py-2.5 text-sm',
                    isChild && 'pl-9 bg-slate-50/60 dark:bg-slate-800/30'
                  )}
                >
                  <div className="flex items-center gap-2">
                    {isChild && <span className="text-slate-400 text-xs">↳</span>}
                    <span
                      className="h-3 w-3 rounded-full shrink-0"
                      style={{ backgroundColor: item.color || '#64748b' }}
                    />
                    {item.icon && <span>{item.icon}</span>}
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {item.name_bn || item.name}
                    </span>
                    {item.type === 'both' && (
                      <Badge tone="brand" className="text-[10px] py-0">উভয়</Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(item);
                        setTab(item.type);
                        setName(item.name_bn || item.name);
                        setParentId(item.parent_id ? String(item.parent_id) : '');
                        setIcon(item.icon || '');
                        setColor(item.color || '#2563eb');
                        setPickerOpen(true);
                      }}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 cursor-pointer"
                      aria-label="Edit category"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteMutation.mutate(item.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30 cursor-pointer"
                      aria-label="Delete category"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
              return [renderRow(c, false), ...subs.map((sub) => renderRow(sub, true))];
            })
          )}
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// 2. Trash Modal (ট্র্যাশ)
// ---------------------------------------------------------------------------
export function TrashModal({
  open,
  onClose,
  accountId,
  currencySymbol,
}: {
  open: boolean;
  onClose: () => void;
  accountId: number;
  currencySymbol: string;
}) {
  const locale = useUiStore((s) => s.locale);
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);

  const trashQuery = useQuery({
    queryKey: ['transactions-trash', accountId, page],
    enabled: open && Boolean(accountId),
    queryFn: () =>
      apiRequest<{ data: Transaction[]; meta?: PaginationMeta }>(
        `/accounts/${accountId}/transactions/trash?page=${page}`
      ),
  });

  const restoreMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/accounts/${accountId}/transactions/${id}/restore`, { method: 'POST' }),
    onSuccess: () => {
      pushToast('success', 'লেনদেন পুনরুদ্ধার করা হয়েছে');
      queryClient.invalidateQueries({ queryKey: ['transactions-trash', accountId] });
      queryClient.invalidateQueries({ queryKey: ['dashboard', accountId] });
      queryClient.invalidateQueries({ queryKey: ['wallets', accountId] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'পুনরুদ্ধার করা যায়নি'),
  });

  const forceDeleteMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/accounts/${accountId}/transactions/${id}/force`, { method: 'DELETE' }),
    onSuccess: () => {
      pushToast('success', 'স্থায়ীভাবে মুছে ফেলা হয়েছে');
      queryClient.invalidateQueries({ queryKey: ['transactions-trash', accountId] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'মুছে ফেলা যায়নি'),
  });

  const items = trashQuery.data?.data ?? [];

  return (
    <Modal open={open} onClose={onClose} title="ট্র্যাশ (মুছে ফেলা লেনদেন)" maxWidthClass="max-w-2xl">
      {trashQuery.isLoading ? (
        <p className="py-6 text-center text-sm text-slate-500">লোড হচ্ছে...</p>
      ) : items.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">ট্র্যাশ খালি আছে।</p>
      ) : (
        <div>
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((tx) => (
              <div key={tx.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                    {tx.description || tx.category?.name_bn || tx.category?.name || '—'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatDateDisplay(tx.occurred_at, locale)}
                    {tx.wallet?.name ? ` • ${tx.wallet.name}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={cn('font-semibold', tx.type === 'income' ? 'text-emerald-600' : 'text-rose-600')}>
                    <MoneyText amount={tx.type === 'income' ? tx.amount : -Number(tx.amount)} symbol={currencySymbol} signed />
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => restoreMutation.mutate(tx.id)}
                    loading={restoreMutation.isPending}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    পুনরুদ্ধার
                  </Button>
                  <button
                    type="button"
                    onClick={() => forceDeleteMutation.mutate(tx.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30 cursor-pointer"
                    title="Permanently delete"
                    aria-label="Permanently delete"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
          <Pagination meta={trashQuery.data?.meta} onPageChange={setPage} />
        </div>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// 3. Graph Modal (গ্রাফ দেখুন)
// ---------------------------------------------------------------------------
export function GraphModal({
  open,
  onClose,
  accountId,
  month,
  currencySymbol,
}: {
  open: boolean;
  onClose: () => void;
  accountId: number;
  month: string;
  currencySymbol: string;
}) {
  const locale = useUiStore((s) => s.locale);
  const numeralStyle = useUiStore((s) => s.numeralStyle);
  const [chartType, setChartType] = useState<'expense' | 'income'>('expense');

  const analyticsQuery = useQuery({
    queryKey: ['transactions-analytics', accountId, month],
    enabled: open && Boolean(accountId),
    queryFn: () =>
      apiRequest<TransactionAnalytics>(
        `/accounts/${accountId}/transactions/analytics?month=${month}`
      ),
  });

  const data = analyticsQuery.data;
  const rows = (data?.category_breakdown ?? []).filter((r) => r.type === chartType);
  const total = rows.reduce((sum, r) => sum + Number(r.total), 0);

  // Build SVG donut segments
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const slices = rows.map((r) => {
    const value = Number(r.total);
    const frac = total > 0 ? value / total : 0;
    const dash = frac * circumference;
    const slice = { ...r, pct: frac * 100, dash, offset };
    offset += dash;
    return slice;
  });

  const daily = data?.daily_totals ?? [];
  const maxDaily = Math.max(1, ...daily.map((d) => Math.max(Number(d.income), Number(d.expense))));

  return (
    <Modal open={open} onClose={onClose} title={`গ্রাফ — ${formatMonthLabel(month, locale)}`} maxWidthClass="max-w-2xl">
      {analyticsQuery.isLoading ? (
        <p className="py-8 text-center text-sm text-slate-500">লোড হচ্ছে...</p>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => setChartType('expense')}
              className={cn(
                'rounded-lg py-1.5 text-sm font-semibold cursor-pointer',
                chartType === 'expense' ? 'bg-rose-600 text-white' : 'text-slate-600 dark:text-slate-300'
              )}
            >
              ব্যয় বিভাজন
            </button>
            <button
              type="button"
              onClick={() => setChartType('income')}
              className={cn(
                'rounded-lg py-1.5 text-sm font-semibold cursor-pointer',
                chartType === 'income' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'
              )}
            >
              আয় বিভাজন
            </button>
          </div>

          {rows.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">এই মাসে কোনো তথ্য নেই।</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-center">
              <div className="flex justify-center">
                <svg viewBox="0 0 160 160" className="h-44 w-44">
                  <circle cx="80" cy="80" r={radius} fill="none" stroke="currentColor" strokeWidth="22" className="text-slate-100 dark:text-slate-800" />
                  {slices.map((s) => (
                    <circle
                      key={`${s.type}-${s.category_id}`}
                      cx="80"
                      cy="80"
                      r={radius}
                      fill="none"
                      stroke={s.color}
                      strokeWidth="22"
                      strokeDasharray={`${s.dash} ${circumference}`}
                      strokeDashoffset={-s.offset}
                      transform="rotate(-90 80 80)"
                    />
                  ))}
                  <text x="80" y="76" textAnchor="middle" className="fill-slate-400 text-[10px]">
                    {chartType === 'income' ? 'মোট আয়' : 'মোট ব্যয়'}
                  </text>
                  <text x="80" y="94" textAnchor="middle" className="fill-slate-900 dark:fill-white text-[13px] font-bold">
                    {currencySymbol}{formatDigits(Math.round(total), numeralStyle)}
                  </text>
                </svg>
              </div>
              <div className="space-y-2.5">
                {slices.map((s) => (
                  <div key={`${s.type}-${s.category_id}`} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-100">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                        {s.category_name}
                      </span>
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        <MoneyText amount={s.total} symbol={currencySymbol} /> ({formatDigits(Math.round(s.pct), numeralStyle)}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${Math.max(2, s.pct)}%`, backgroundColor: s.color }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {daily.length > 0 && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-500 mb-3">দৈনিক আয় ও ব্যয়</p>
              <div className="flex items-end gap-1.5 h-28 overflow-x-auto pb-1">
                {daily.map((d) => {
                  const incH = Math.round((Number(d.income) / maxDaily) * 100);
                  const expH = Math.round((Number(d.expense) / maxDaily) * 100);
                  return (
                    <div key={d.date} className="flex flex-col items-center gap-1 min-w-[20px]" title={`${d.date}: +${d.income} / -${d.expense}`}>
                      <div className="flex items-end gap-0.5 h-20">
                        {incH > 0 && <div className="w-2 rounded-t bg-emerald-500" style={{ height: `${Math.max(4, incH)}%` }} />}
                        {expH > 0 && <div className="w-2 rounded-t bg-rose-500" style={{ height: `${Math.max(4, expH)}%` }} />}
                      </div>
                      <span className="text-[10px] text-slate-400">
                        {formatDigits(Number(d.date.slice(8, 10)), numeralStyle)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// 4. At a Glance Calendar Modal (এক নজরে)
// ---------------------------------------------------------------------------
export function CalendarGlanceModal({
  open,
  onClose,
  accountId,
  month,
  currencySymbol,
}: {
  open: boolean;
  onClose: () => void;
  accountId: number;
  month: string;
  currencySymbol: string;
}) {
  const locale = useUiStore((s) => s.locale);
  const numeralStyle = useUiStore((s) => s.numeralStyle);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const analyticsQuery = useQuery({
    queryKey: ['transactions-analytics', accountId, month],
    enabled: open && Boolean(accountId),
    queryFn: () =>
      apiRequest<TransactionAnalytics>(
        `/accounts/${accountId}/transactions/analytics?month=${month}`
      ),
  });

  const [y, m] = month.split('-').map(Number);
  const firstWeekday = new Date(y, m - 1, 1).getDay(); // 0=Sun
  const daysInMonth = new Date(y, m, 0).getDate();
  const byDate = new Map((analyticsQuery.data?.daily_totals ?? []).map((d) => [d.date, d]));
  const weekdays = locale === 'bn'
    ? ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহ', 'শুক্র', 'শনি']
    : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const selectedData = selectedDay ? byDate.get(selectedDay) : null;

  return (
    <Modal open={open} onClose={onClose} title={`এক নজরে — ${formatMonthLabel(month, locale)}`} maxWidthClass="max-w-2xl">
      {analyticsQuery.isLoading ? (
        <p className="py-8 text-center text-sm text-slate-500">লোড হচ্ছে...</p>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500">
            {weekdays.map((wd) => (
              <div key={wd} className="py-1">{wd}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: firstWeekday }).map((_, i) => (
              <div key={`pad-${i}`} className="h-14 sm:h-16" />
            ))}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const day = idx + 1;
              const iso = `${month}-${String(day).padStart(2, '0')}`;
              const info = byDate.get(iso);
              const isSelected = selectedDay === iso;
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => setSelectedDay(isSelected ? null : iso)}
                  className={cn(
                    'h-14 sm:h-16 rounded-xl border p-1 text-left flex flex-col justify-between transition-colors cursor-pointer',
                    isSelected
                      ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30'
                      : 'border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  )}
                >
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    {formatDigits(day, numeralStyle)}
                  </span>
                  {info && (
                    <div className="text-[9px] leading-tight truncate">
                      {Number(info.income) > 0 && (
                        <div className="text-emerald-600 dark:text-emerald-400 font-semibold truncate">
                          +{formatDigits(Math.round(Number(info.income)), numeralStyle)}
                        </div>
                      )}
                      {Number(info.expense) > 0 && (
                        <div className="text-rose-600 dark:text-rose-400 font-semibold truncate">
                          -{formatDigits(Math.round(Number(info.expense)), numeralStyle)}
                        </div>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
          {selectedDay && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 text-sm flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                {formatDateDisplay(selectedDay, locale)}
              </span>
              {selectedData ? (
                <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
                  <span className="text-emerald-600">
                    আয়: <MoneyText amount={selectedData.income} symbol={currencySymbol} />
                  </span>
                  <span className="text-rose-600">
                    ব্যয়: <MoneyText amount={selectedData.expense} symbol={currencySymbol} />
                  </span>
                  <span className="text-slate-700 dark:text-slate-200">
                    নিট: <MoneyText amount={selectedData.net} symbol={currencySymbol} signed />
                  </span>
                </div>
              ) : (
                <span className="text-xs text-slate-500">কোনো লেনদেন নেই</span>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// 5. Quick Entry Modal (কুইক এন্ট্রি)
// ---------------------------------------------------------------------------
export function QuickEntryModal({
  open,
  onClose,
  accountId,
  categories,
  wallets,
  baseCurrency,
}: {
  open: boolean;
  onClose: () => void;
  accountId: number;
  categories: Category[];
  wallets: Wallet[];
  baseCurrency: string;
}) {
  const pushToast = useUiStore((s) => s.pushToast);
  const numeralStyle = useUiStore((s) => s.numeralStyle);
  const queryClient = useQueryClient();

  const [txType, setTxType] = useState<'expense' | 'income'>('expense');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [walletId, setWalletId] = useState(wallets[0]?.id ? String(wallets[0].id) : '');
  const [exchangeRate, setExchangeRate] = useState('');
  const [savedCount, setSavedCount] = useState(0);

  const selectedWallet = wallets.find((w) => String(w.id) === walletId);
  const currency = (selectedWallet?.currency || baseCurrency || 'BDT').toUpperCase();
  const needsFx = currency !== baseCurrency.toUpperCase();
  const filteredCats = categories.filter((c) => c.type === txType || c.type === 'both');

  const addMutation = useMutation({
    mutationFn: () => {
      const parsedAmount = evaluateAmount(amount);
      if (parsedAmount === null || parsedAmount <= 0) {
        throw new ApiError('সঠিক পরিমাণ বা হিসাব লিখুন (যেমন: 20+20)', 422);
      }
      return apiRequest(`/accounts/${accountId}/transactions`, {
        method: 'POST',
        idempotencyKey: makeIdempotencyKey(),
        body: {
          type: txType,
          amount: parsedAmount,
          currency,
          exchange_rate: needsFx ? Number(exchangeRate) : 1,
          category_id: categoryId ? Number(categoryId) : null,
          wallet_id: walletId ? Number(walletId) : null,
          description: description.trim() || null,
          occurred_at: todayIsoDate(),
        },
      });
    },
    onSuccess: () => {
      setSavedCount((n) => n + 1);
      setAmount('');
      setDescription('');
      pushToast('success', 'কুইক এন্ট্রি যোগ হয়েছে');
      queryClient.invalidateQueries({ queryKey: ['dashboard', accountId] });
      queryClient.invalidateQueries({ queryKey: ['wallets', accountId] });
      queryClient.invalidateQueries({ queryKey: ['transactions-analytics', accountId] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'সংরক্ষণ করা যায়নি'),
  });

  return (
    <Modal open={open} onClose={onClose} title="কুইক এন্ট্রি" maxWidthClass="max-w-md">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          addMutation.mutate();
        }}
        className="space-y-3.5"
      >
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span className="inline-flex items-center gap-1 font-medium text-brand-600">
            <Zap className="h-3.5 w-3.5" /> দ্রুত একাধিক হিসাব যোগ করুন
          </span>
          {savedCount > 0 && <Badge tone="emerald">যোগ হয়েছে: {savedCount}</Badge>}
        </div>
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
          <button
            type="button"
            onClick={() => { setTxType('expense'); setCategoryId(''); }}
            className={cn('rounded-lg py-1.5 text-sm font-semibold cursor-pointer', txType === 'expense' ? 'bg-rose-600 text-white' : 'text-slate-600 dark:text-slate-300')}
          >
            ব্যয়
          </button>
          <button
            type="button"
            onClick={() => { setTxType('income'); setCategoryId(''); }}
            className={cn('rounded-lg py-1.5 text-sm font-semibold cursor-pointer', txType === 'income' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300')}
          >
            আয়
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <Field label="পরিমাণ">
            <Input
              type="text"
              inputMode="decimal"
              required
              autoFocus
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="যেমন: 20+20"
            />
            {isCalculation(amount) && evaluateAmount(amount) !== null && (
              <p className="mt-1 text-[11px] font-bold text-blue-600 dark:text-blue-300 tabular-nums">
                = {formatDigits(evaluateAmount(amount)!, numeralStyle)}
              </p>
            )}
          </Field>
          <Field label="ক্যাটাগরি">
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">নির্বাচন করুন</option>
              {filteredCats.map((c) => (
                <option key={c.id} value={c.id}>{c.name_bn || c.name}</option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="বিবরণ">
          <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="সংক্ষিপ্ত বিবরণ..." />
        </Field>
        <div className={cn('grid gap-2.5', needsFx ? 'grid-cols-2' : 'grid-cols-1')}>
          <Field label="ওয়ালেট">
            <Select value={walletId} onChange={(e) => setWalletId(e.target.value)}>
              <option value="">কোনো ওয়ালেট নয়</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>{w.name} ({w.currency})</option>
              ))}
            </Select>
          </Field>
          {needsFx && (
            <Field label={`বিনিময় হার (${currency} → ${baseCurrency})`}>
              <Input type="number" step="0.000001" min="0.000001" required value={exchangeRate} onChange={(e) => setExchangeRate(e.target.value)} />
            </Field>
          )}
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose}>বন্ধ করুন</Button>
          <Button type="submit" loading={addMutation.isPending}>যোগ করুন ও পরেরটি</Button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// 6. Recurring Transactions Modal (রিপিট)
// ---------------------------------------------------------------------------
export function RecurringModal({
  open,
  onClose,
  accountId,
  categories,
  wallets,
  currencySymbol,
}: {
  open: boolean;
  onClose: () => void;
  accountId: number;
  categories: Category[];
  wallets: Wallet[];
  currencySymbol: string;
}) {
  const locale = useUiStore((s) => s.locale);
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();

  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [walletId, setWalletId] = useState('');
  const [frequency, setFrequency] = useState<RecurringTransaction['frequency']>('monthly');
  const [nextRunDate, setNextRunDate] = useState(todayIsoDate());

  const listQuery = useQuery({
    queryKey: ['recurring', accountId],
    enabled: open && Boolean(accountId),
    queryFn: () => apiRequest<{ data: RecurringTransaction[] }>(`/accounts/${accountId}/recurring`),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/accounts/${accountId}/recurring`, {
        method: 'POST',
        body: {
          type,
          amount: Number(amount),
          category_id: categoryId ? Number(categoryId) : null,
          wallet_id: walletId ? Number(walletId) : null,
          description: description.trim() || null,
          frequency,
          next_run_date: nextRunDate,
        },
      }),
    onSuccess: () => {
      pushToast('success', 'রিপিট নিয়ম তৈরি হয়েছে');
      setAmount('');
      setDescription('');
      queryClient.invalidateQueries({ queryKey: ['recurring', accountId] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'তৈরি করা যায়নি'),
  });

  const toggleMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/accounts/${accountId}/recurring/${id}/toggle`, { method: 'PATCH' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['recurring', accountId] }),
  });

  const runNowMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/accounts/${accountId}/recurring/${id}/run-now`, { method: 'POST' }),
    onSuccess: () => {
      pushToast('success', 'লেনদেন তৈরি হয়েছে');
      queryClient.invalidateQueries({ queryKey: ['recurring', accountId] });
      queryClient.invalidateQueries({ queryKey: ['dashboard', accountId] });
      queryClient.invalidateQueries({ queryKey: ['wallets', accountId] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'চালানো যায়নি'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/accounts/${accountId}/recurring/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      pushToast('success', 'রিপিট নিয়ম মুছে ফেলা হয়েছে');
      queryClient.invalidateQueries({ queryKey: ['recurring', accountId] });
    },
  });

  const rules = listQuery.data?.data ?? [];
  const filteredCats = categories.filter((c) => c.type === type);

  return (
    <Modal open={open} onClose={onClose} title="রিপিট (পুনরাবৃত্ত লেনদেন)" maxWidthClass="max-w-2xl">
      <div className="space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3"
        >
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <Field label="ধরন">
              <Select value={type} onChange={(e) => { setType(e.target.value as 'expense' | 'income'); setCategoryId(''); }}>
                <option value="expense">ব্যয়</option>
                <option value="income">আয়</option>
              </Select>
            </Field>
            <Field label="পরিমাণ">
              <Input type="number" step="0.01" min="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Field label="পুনরাবৃত্তি">
              <Select value={frequency} onChange={(e) => setFrequency(e.target.value as RecurringTransaction['frequency'])}>
                <option value="daily">প্রতিদিন</option>
                <option value="weekly">প্রতি সপ্তাহে</option>
                <option value="monthly">প্রতি মাসে</option>
                <option value="yearly">প্রতি বছরে</option>
              </Select>
            </Field>
            <Field label="পরবর্তী তারিখ">
              <Input type="date" required value={nextRunDate} onChange={(e) => setNextRunDate(e.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <Field label="বিবরণ">
              <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="যেমন: বাড়ি ভাড়া / বেতন" />
            </Field>
            <Field label="ক্যাটাগরি">
              <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">নির্বাচন করুন</option>
                {filteredCats.map((c) => (
                  <option key={c.id} value={c.id}>{c.name_bn || c.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="ওয়ালেট">
              <Select value={walletId} onChange={(e) => setWalletId(e.target.value)}>
                <option value="">কোনো ওয়ালেট নয়</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="flex justify-end">
            <Button size="sm" type="submit" loading={createMutation.isPending}>
              <Plus className="h-3.5 w-3.5" /> নিয়ম যোগ করুন
            </Button>
          </div>
        </form>

        <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
          {rules.length === 0 ? (
            <p className="p-5 text-center text-sm text-slate-500">কোনো রিপিট নিয়ম নেই।</p>
          ) : (
            rules.map((r) => (
              <div key={r.id} className={cn('flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-sm', !r.is_active && 'opacity-60')}>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {r.description || r.category?.name_bn || r.category?.name || (r.type === 'income' ? 'আয়' : 'ব্যয়')}
                    </span>
                    <Badge tone={r.type === 'income' ? 'emerald' : 'rose'}>
                      {FREQ_LABELS[r.frequency]}
                    </Badge>
                    {!r.is_active && <Badge tone="slate">বন্ধ</Badge>}
                  </div>
                  <p className="text-xs text-slate-500">
                    পরবর্তী: {formatDateDisplay(r.next_run_date, locale)}
                    {r.wallet?.name ? ` • ${r.wallet.name}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className={cn('font-semibold mr-1', r.type === 'income' ? 'text-emerald-600' : 'text-rose-600')}>
                    <MoneyText amount={r.type === 'income' ? r.amount : -Number(r.amount)} symbol={currencySymbol} signed />
                  </span>
                  <button
                    type="button"
                    onClick={() => runNowMutation.mutate(r.id)}
                    className="rounded-lg p-1.5 text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-900/30 cursor-pointer"
                    title="Run now"
                    aria-label="Run now"
                  >
                    <Play className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleMutation.mutate(r.id)}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    title={r.is_active ? 'Pause' : 'Resume'}
                    aria-label={r.is_active ? 'Pause' : 'Resume'}
                  >
                    <Pause className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteMutation.mutate(r.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30 cursor-pointer"
                    title="Delete"
                    aria-label="Delete"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
}
