import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Plus, Search, CheckCircle2, Circle, Trash2 } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import type { PaginationMeta, TaskItem } from '@/types';
import { cn, formatDateDisplay, formatDigits } from '@/lib/format';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState } from '@/components/EmptyState';
import { Modal } from '@/components/Modal';
import { Pagination } from '@/components/Pagination';
import { Badge, Button, Card, ErrorState, Field, Input, PageSkeleton, Select, Textarea } from '@/components/ui';

export function TasksPage() {
  const { t } = useTranslation();
  const { activeAccount } = useAuth();
  const locale = useUiStore((s) => s.locale);
  const numeralStyle = useUiStore((s) => s.numeralStyle);
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();
  const accountId = activeAccount?.id;

  const [tab, setTab] = useState<'ongoing' | 'completed'>('ongoing');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [dueDate, setDueDate] = useState('');

  const tasksQuery = useQuery({
    queryKey: ['tasks', accountId, tab, search, page],
    enabled: Boolean(accountId),
    queryFn: () => {
      const p = new URLSearchParams({ status: tab, page: String(page) });
      if (search.trim()) p.set('q', search.trim());
      return apiRequest<{
        data: TaskItem[];
        meta?: PaginationMeta;
        counts: { ongoing: number; completed: number };
      }>(`/accounts/${accountId}/tasks?${p.toString()}`);
    },
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/accounts/${accountId}/tasks`, {
        method: 'POST',
        body: {
          title: title.trim(),
          description: description.trim() || null,
          priority,
          due_date: dueDate || null,
        },
      }),
    onSuccess: () => {
      pushToast('success', 'নতুন টাস্ক যোগ হয়েছে');
      setOpen(false);
      setTitle('');
      setDescription('');
      setDueDate('');
      queryClient.invalidateQueries({ queryKey: ['tasks', accountId] });
    },
  });

  const toggleMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/accounts/${accountId}/tasks/${id}/toggle`, { method: 'PATCH' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks', accountId] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/accounts/${accountId}/tasks/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      pushToast('success', 'টাস্ক মুছে ফেলা হয়েছে');
      queryClient.invalidateQueries({ queryKey: ['tasks', accountId] });
    },
  });

  const tasks = tasksQuery.data?.data ?? [];
  const counts = tasksQuery.data?.counts ?? { ongoing: 0, completed: 0 };

  return (
    <div>
      <PageHeader
        title={t('tasks.title')}
        subtitle={t('tasks.subtitle')}
        actions={
          <Button onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" />
            {t('tasks.newTask')}
          </Button>
        }
      />

      {/* Stable header row avoids layout shift noted in audit */}
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setTab('ongoing');
              setPage(1);
            }}
            className={cn(
              'rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer',
              tab === 'ongoing'
                ? 'bg-brand-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            )}
          >
            {t('tasks.ongoing')} ({formatDigits(counts.ongoing, numeralStyle)})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('completed');
              setPage(1);
            }}
            className={cn(
              'rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer',
              tab === 'completed'
                ? 'bg-brand-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            )}
          >
            {t('tasks.completed')} ({formatDigits(counts.completed, numeralStyle)})
          </button>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t('tasks.searchPlaceholder')}
            className="pl-9"
          />
        </div>
      </div>

