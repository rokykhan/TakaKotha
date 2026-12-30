import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Plus, LayoutGrid, List, Pin, Trash2, Pencil, StickyNote } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import type { NoteItem, PaginationMeta } from '@/types';
import { cn, formatDateDisplay } from '@/lib/format';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState } from '@/components/EmptyState';
import { Modal } from '@/components/Modal';
import { Pagination } from '@/components/Pagination';
import { Button, Card, ErrorState, Field, Input, PageSkeleton, Textarea } from '@/components/ui';

export function NotesPage() {
  const { t } = useTranslation();
  const { activeAccount } = useAuth();
  const locale = useUiStore((s) => s.locale);
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();
  const accountId = activeAccount?.id;

  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<NoteItem | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [isPinned, setIsPinned] = useState(false);

  const notesQuery = useQuery({
    queryKey: ['notes', accountId, page],
    enabled: Boolean(accountId),
    queryFn: () =>
      apiRequest<{ data: NoteItem[]; meta?: PaginationMeta }>(
        `/accounts/${accountId}/notes?page=${page}`
      ),
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = { title: title.trim(), body: body.trim() || null, is_pinned: isPinned };
      if (editing) {
        return apiRequest(`/accounts/${accountId}/notes/${editing.id}`, {
          method: 'PUT',
          body: payload,
        });
      }
      return apiRequest(`/accounts/${accountId}/notes`, { method: 'POST', body: payload });
    },
    onSuccess: () => {
      pushToast('success', editing ? 'নোট আপডেট হয়েছে' : 'নতুন নোট সংরক্ষিত হয়েছে');
      setOpen(false);
      setEditing(null);
      setTitle('');
      setBody('');
      setIsPinned(false);
      queryClient.invalidateQueries({ queryKey: ['notes', accountId] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/accounts/${accountId}/notes/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      pushToast('success', 'নোট মুছে ফেলা হয়েছে');
      queryClient.invalidateQueries({ queryKey: ['notes', accountId] });
    },
  });

  const notes = notesQuery.data?.data ?? [];

  const openEdit = (n: NoteItem) => {
    setEditing(n);
    setTitle(n.title);
    setBody(n.body || '');
    setIsPinned(n.is_pinned);
    setOpen(true);
  };

  return (
    <div>
      <PageHeader
        title={t('notes.title')}
        subtitle={t('notes.subtitle')}
        actions={
          <>
            <div className="flex items-center rounded-lg border border-[#d6dbd4] dark:border-[#2c3a46] bg-white dark:bg-[#121a21] p-1">
              <button
                type="button"
                onClick={() => setView('grid')}
                className={cn('rounded-md p-1.5 cursor-pointer', view === 'grid' && 'bg-brand-50 text-brand-700 dark:bg-brand-900/40')}
                aria-label="Grid view"
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setView('list')}
                className={cn('rounded-md p-1.5 cursor-pointer', view === 'list' && 'bg-brand-50 text-brand-700 dark:bg-brand-900/40')}
                aria-label="List view"
              >
                <List className="h-4 w-4" />
              </button>
            </div>
            <Button
              onClick={() => {
                setEditing(null);
                setTitle('');
                setBody('');
                setIsPinned(false);
                setOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              নতুন নোট
            </Button>
          </>
        }
      />

      {notesQuery.isLoading ? (
        <PageSkeleton cards={2} />
      ) : notesQuery.isError ? (
        <ErrorState onRetry={() => void notesQuery.refetch()} />
      ) : notes.length === 0 ? (
        <EmptyState
          icon={<StickyNote className="h-7 w-7" />}
          title="এখনো কোনো নোট নেই"
          description="আপনার প্রয়োজনীয় যেকোনো তথ্য নোট করে রাখুন।"
          action={
            <Button onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" /> নতুন নোট যোগ করুন
            </Button>
          }
        />
      ) : (
        <div className={cn(view === 'grid' ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4' : 'space-y-3')}>
          {notes.map((n) => (
            <Card
              key={n.id}
              className={cn(
                'p-5 flex flex-col gap-3 rounded-2xl sheet-elevated transition-transform',
                n.is_pinned
                  ? 'bg-[#fffdf4] dark:bg-brass-500/10 border-brass-300/70 dark:border-brass-400/35'
                  : 'border-[#e1e4dc] dark:border-[#20302e]'
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-bold text-[#0f1c19] dark:text-slate-100 flex items-center gap-2">
                  {n.is_pinned && (
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-brass-400/25 text-brass-600 dark:text-brass-300">
                      <Pin className="h-3.5 w-3.5 fill-current" />
                    </span>
                  )}
                  <span className="truncate">{n.title}</span>
                </h3>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(n)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteMutation.mutate(n.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              {n.body && (
                <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line line-clamp-4">
                  {n.body}
                </p>
              )}
              <p className="mt-auto pt-2 text-xs text-slate-400">
                আপডেট: {formatDateDisplay(n.updated_at, locale)}
              </p>
            </Card>
          ))}
        </div>
      )}
      <Pagination meta={notesQuery.data?.meta} onPageChange={setPage} />

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? 'নোট সম্পাদনা' : 'নতুন নোট'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-4"
        >
          <Field label="শিরোনাম">
            <Input required value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="বিস্তারিত">
            <Textarea rows={5} value={body} onChange={(e) => setBody(e.target.value)} />
          </Field>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
            <input type="checkbox" checked={isPinned} onChange={(e) => setIsPinned(e.target.checked)} className="rounded" />
            উপরে পিন করে রাখুন
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>বাতিল</Button>
            <Button type="submit" loading={saveMutation.isPending}>সেইভ</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
