import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, ChevronLeft, ChevronRight, Trash2, AlertTriangle, Repeat } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import type { Budget, Category } from '@/types';
import { currentYearMonth, formatDigits, formatMonthLabel, shiftMonth, cn } from '@/lib/format';
import { evaluateAmount } from '@/lib/calc';
import { MoneyText } from '@/components/MoneyText';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState } from '@/components/EmptyState';
import { Badge, Button, Card, ErrorState, PageSkeleton, Select } from '@/components/ui';

const BUDGET_COLORS = [
  '#1d72f2', // blue
  '#ef4444', // red
  '#22c55e', // green
  '#f59e0b', // orange
  '#8b5cf6', // purple
  '#14b8a6', // teal
  '#f97316', // deep orange
  '#ec4899', // pink
];

export function BudgetsPage() {
  const { activeAccount, currencySymbol } = useAuth();
  const locale = useUiStore((s) => s.locale);
  const numeralStyle = useUiStore((s) => s.numeralStyle);
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();
  const accountId = activeAccount?.id;

  const [month, setMonth] = useState(currentYearMonth());
  const [open, setOpen] = useState(false);
  const [limitMode, setLimitMode] = useState<'percent' | 'fixed'>('fixed');
  const [categoryId, setCategoryId] = useState('');
  const [valueInput, setValueInput] = useState('');
  const [isRecurring, setIsRecurring] = useState(true);
  const [color, setColor] = useState(BUDGET_COLORS[0]);
  const [error, setError] = useState<string | null>(null);

  const budgetsQuery = useQuery({
    queryKey: ['budgets', accountId, month],
    enabled: Boolean(accountId),
    queryFn: () => apiRequest<{ data: Budget[] }>(`/accounts/${accountId}/budgets?month=${month}`),
  });

  const categoriesQuery = useQuery({
    queryKey: ['categories', accountId],
    enabled: Boolean(accountId),
    queryFn: () => apiRequest<{ data: Category[] }>(`/accounts/${accountId}/categories`),
  });

  const expenseCats = (categoriesQuery.data?.data ?? []).filter(
    (c) => c.type === 'expense' || c.type === 'both'
  );

  const saveMutation = useMutation({
    mutationFn: () => {
      const num = evaluateAmount(valueInput);
      if (num === null || num <= 0) {
        throw new ApiError(
          limitMode === 'percent' ? 'সঠিক শতাংশ লিখুন (১–১০০)' : 'সঠিক টাকার পরিমাণ লিখুন',
          422
        );
      }
      if (limitMode === 'percent' && num > 100) {
        throw new ApiError('শতাংশ ১০০ এর বেশি হতে পারবে না', 422);
      }

      return apiRequest(`/accounts/${accountId}/budgets`, {
        method: 'POST',
        body: {
          category_id: Number(categoryId),
          year_month: month,
          limit_mode: limitMode,
          limit_amount: limitMode === 'fixed' ? num : null,
          percent_of_income: limitMode === 'percent' ? num : null,
          alert_threshold_pct: 80,
          is_recurring: isRecurring,
          color,
        },
      });
    },
    onSuccess: () => {
      pushToast('success', 'বাজেট সংরক্ষিত হয়েছে');
      setOpen(false);
      setCategoryId('');
      setValueInput('');
      queryClient.invalidateQueries({ queryKey: ['budgets', accountId] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'সংরক্ষণ করা যায়নি'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/accounts/${accountId}/budgets/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      pushToast('success', 'বাজেট মুছে ফেলা হয়েছে');
      queryClient.invalidateQueries({ queryKey: ['budgets', accountId] });
    },
  });

  const budgets = budgetsQuery.data?.data ?? [];

