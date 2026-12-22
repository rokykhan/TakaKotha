import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { PaginationMeta } from '@/types';
import { useUiStore } from '@/stores/uiStore';
import { formatDigits } from '@/lib/format';
import { Button } from './ui';

interface PaginationProps {
  meta?: PaginationMeta;
  onPageChange: (page: number) => void;
}

export function Pagination({ meta, onPageChange }: PaginationProps) {
  const { t } = useTranslation();
  const numeralStyle = useUiStore((s) => s.numeralStyle);

  if (!meta || meta.last_page <= 1) {
    return null;
  }

  return (
    <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 pt-4 text-sm">
      <span className="text-slate-500 dark:text-slate-400">
        {t('pagination.pageOf', {
          page: formatDigits(meta.current_page, numeralStyle),
          total: formatDigits(meta.last_page, numeralStyle),
        })}
      </span>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={meta.current_page <= 1}
          onClick={() => onPageChange(meta.current_page - 1)}
        >
          <ChevronLeft className="h-4 w-4" />
          {t('pagination.prev')}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={meta.current_page >= meta.last_page}
          onClick={() => onPageChange(meta.current_page + 1)}
        >
          {t('pagination.next')}
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
