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

