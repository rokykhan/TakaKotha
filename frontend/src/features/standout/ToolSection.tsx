import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { Card } from '@/components/ui';
import { cn } from '@/lib/format';

/** A tool that is loaded only while it is open, so the page stays short. */
export function ToolSection({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <Card className="p-0 overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 p-5 text-left cursor-pointer"
      >
        <span>
          <span className="block font-semibold text-slate-900 dark:text-slate-100">{title}</span>
          <span className="block text-xs text-slate-500">{hint}</span>
        </span>
        <ChevronDown className={cn('h-5 w-5 shrink-0 text-slate-400 transition-transform', open && 'rotate-180')} />
      </button>
      {open && <div className="space-y-3 px-5 pb-5 text-sm text-slate-700 dark:text-slate-200">{children}</div>}
    </Card>
  );
}
