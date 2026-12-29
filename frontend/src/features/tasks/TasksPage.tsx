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

      {tasksQuery.isLoading ? (
        <PageSkeleton cards={1} />
      ) : tasksQuery.isError ? (
        <ErrorState onRetry={() => void tasksQuery.refetch()} />
      ) : tasks.length === 0 ? (
        <EmptyState
          title={tab === 'ongoing' ? 'কোনো চলমান টাস্ক নেই' : 'কোনো সম্পন্ন টাস্ক নেই'}
          description="নতুন টাস্ক যোগ করে আপনার কাজগুলো গুছিয়ে রাখুন।"
          action={
            tab === 'ongoing' ? (
              <Button onClick={() => setOpen(true)}>
                <Plus className="h-4 w-4" /> নতুন টাস্ক যোগ করুন
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-2.5">
          {tasks.map((task) => (
            <Card key={task.id} className="p-4 flex items-start gap-3">
              <button
                type="button"
                onClick={() => toggleMutation.mutate(task.id)}
                className="mt-0.5 text-slate-400 hover:text-brand-600 cursor-pointer"
                aria-label="Toggle task"
              >
                {task.status === 'completed' ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                ) : (
                  <Circle className="h-5 w-5" />
                )}
              </button>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p
                    className={cn(
                      'font-medium text-slate-900 dark:text-slate-100',
                      task.status === 'completed' && 'line-through text-slate-400'
                    )}
                  >
                    {task.title}
                  </p>
                  <Badge
                    tone={task.priority === 'high' ? 'rose' : task.priority === 'medium' ? 'amber' : 'slate'}
                  >
                    {task.priority === 'high' ? 'জরুরি' : task.priority === 'medium' ? 'মাঝারি' : 'সাধারণ'}
                  </Badge>
                </div>
                {task.description && (
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{task.description}</p>
                )}
                {task.due_date && (
                  <p className="mt-1 text-xs text-slate-400">
                    তারিখ: {formatDateDisplay(task.due_date, locale)}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => deleteMutation.mutate(task.id)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                aria-label="Delete task"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </Card>
          ))}
        </div>
      )}
      <Pagination meta={tasksQuery.data?.meta} onPageChange={setPage} />

      <Modal open={open} onClose={() => setOpen(false)} title="নতুন টাস্ক" maxWidthClass="max-w-md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <Field label="টাস্কের নাম">
            <Input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="যেমন: বাড়ি ভাড়া পরিশোধ করা" />
          </Field>
          <Field label="বিস্তারিত (ঐচ্ছিক)">
            <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="অগ্রাধিকার">
              <Select value={priority} onChange={(e) => setPriority(e.target.value as 'low' | 'medium' | 'high')}>
                <option value="low">সাধারণ</option>
                <option value="medium">মাঝারি</option>
                <option value="high">জরুরি</option>
              </Select>
            </Field>
            <Field label="তারিখ">
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>বাতিল</Button>
            <Button type="submit" loading={createMutation.isPending}>সেইভ</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
