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

