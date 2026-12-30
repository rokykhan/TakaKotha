import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/format';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  backTo?: string;
  actions?: React.ReactNode;
  className?: string;
}

export function PageHeader({ title, subtitle, backTo, actions, className }: PageHeaderProps) {
  const { t } = useTranslation();
  return (
    <div className={cn('flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-4 mb-6 border-b border-[#e2e6e0] dark:border-[#24303a]', className)}>
      <div>
        {backTo && (
          <Link
            to={backTo}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand-700 dark:text-slate-400 dark:hover:text-brand-300 mb-1.5 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{t('common.back')}</span>
          </Link>
        )}
        <h1 className="text-xl sm:text-2xl font-bold text-[#101820] dark:text-slate-50 tracking-[-0.015em]">
          {title}
        </h1>
        {subtitle && (
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
