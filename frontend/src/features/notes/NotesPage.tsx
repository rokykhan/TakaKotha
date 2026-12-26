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
            <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1">
              <button
                type="button"
                onClick={() => setView('grid')}
                className={cn('rounded-lg p-1.5 cursor-pointer', view === 'grid' && 'bg-brand-50 text-brand-700 dark:bg-brand-900/40')}
                aria-label="Grid view"
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setView('list')}
                className={cn('rounded-lg p-1.5 cursor-pointer', view === 'list' && 'bg-brand-50 text-brand-700 dark:bg-brand-900/40')}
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

