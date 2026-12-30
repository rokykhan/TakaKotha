import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { Card } from '@/components/ui';
import { cn } from '@/lib/format';

/** A tool that is loaded only while it is open, so the page stays short. */
export function ToolSection({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <Card className={cn('p-0 overflow-hidden rounded-2xl sheet-elevated transition-colors', open ? 'border-brand-400 dark:border-brand-700' : 'border-[#e1e4dc] dark:border-[#20302e]')}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-[#f7f8f4] dark:hover:bg-[#14201e] transition-colors cursor-pointer"
      >
        <span className="min-w-0">
          <span className="block font-bold text-[#0f1c19] dark:text-slate-100">{title}</span>
          <span className="block text-xs text-[#52635e] dark:text-slate-400 mt-0.5">{hint}</span>
        </span>
        <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors', open ? 'bg-[#06352e] text-brass-300' : 'bg-[#eef1ec] dark:bg-[#1a2725] text-[#52635e] dark:text-slate-300')}>
          <ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} />
        </span>
      </button>
      {open && (
        <div className="space-y-3 border-t border-[#edf0ea] dark:border-[#1d2b29] bg-[#fafbf8] dark:bg-[#0d1514] px-5 py-4 text-sm text-[#1c2d29] dark:text-slate-200">
          {children}
        </div>
      )}
    </Card>
  );
}
