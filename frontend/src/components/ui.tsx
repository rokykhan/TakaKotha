import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/format';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'income' | 'expense';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className,
  children,
  disabled,
  type = 'button',
  ...props
}: ButtonProps) {
  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary: 'bg-brand-700 text-white hover:bg-brand-800 focus-visible:ring-brand-600',
    secondary:
      'bg-white dark:bg-[#162029] text-slate-800 dark:text-slate-100 border border-[#d6dbd4] dark:border-[#2c3a46] hover:bg-[#f2f4f0] dark:hover:bg-[#1d2a35]',
    danger: 'bg-rose-700 text-white hover:bg-rose-800 focus-visible:ring-rose-600',
    ghost:
      'bg-transparent text-slate-700 dark:text-slate-300 hover:bg-[#edf0eb] dark:hover:bg-[#1b2731]',
    income: 'bg-emerald-700 text-white hover:bg-emerald-800 focus-visible:ring-emerald-600',
    expense: 'bg-rose-700 text-white hover:bg-rose-800 focus-visible:ring-rose-600',
  };

  const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'px-3 py-1.5 text-xs rounded-lg gap-1.5',
    md: 'px-4 py-2 text-sm rounded-lg gap-2',
    lg: 'px-5 py-2.5 text-[15px] rounded-lg gap-2',
  };

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-[#e1e4dc] dark:border-[#20302e] bg-white dark:bg-[#101918] sheet-elevated',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function Badge({
  children,
  tone = 'slate',
  className,
}: {
  children: React.ReactNode;
  tone?: 'slate' | 'brand' | 'emerald' | 'rose' | 'amber' | 'indigo';
  className?: string;
}) {
  const tones = {
    slate: 'bg-[#eef1ec] text-slate-700 dark:bg-[#1f2b35] dark:text-slate-300',
    brand: 'bg-brand-50 text-brand-800 dark:bg-brand-900/35 dark:text-brand-200',
    emerald: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
    rose: 'bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300',
    amber: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
    indigo: 'bg-indigo-50 text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300',
  };
  return (
    <span className={cn('inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium', tones[tone], className)}>
      {children}
    </span>
  );
}

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      'w-full rounded-lg border border-[#d6dbd4] dark:border-[#2c3a46] bg-white dark:bg-[#0d141a] px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20 disabled:opacity-60',
      className
    )}
    {...props}
  />
));
Input.displayName = 'Input';

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      'w-full rounded-lg border border-[#d6dbd4] dark:border-[#2c3a46] bg-white dark:bg-[#0d141a] px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20 disabled:opacity-60',
      className
    )}
    {...props}
  >
    {children}
  </select>
));
Select.displayName = 'Select';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'w-full rounded-lg border border-[#d6dbd4] dark:border-[#2c3a46] bg-white dark:bg-[#0d141a] px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20 disabled:opacity-60',
      className
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">{label}</label>
      {children}
      {hint && !error && <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
      {error && <p className="text-xs text-rose-700 dark:text-rose-400">{error}</p>}
    </div>
  );
}

export function PageSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {Array.from({ length: cards }).map((_, i) => (
          <div key={i} className="h-24 rounded-xl bg-[#e6eae4] dark:bg-[#1a242d]" />
        ))}
      </div>
      <div className="h-64 rounded-xl bg-[#e6eae4] dark:bg-[#1a242d]" />
    </div>
  );
}

export function ErrorState({
  message = 'তথ্য লোড করা যায়নি',
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 p-6 text-center">
      <p className="text-sm font-medium text-rose-800 dark:text-rose-300">{message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" className="mt-3" onClick={onRetry}>
          আবার চেষ্টা করুন
        </Button>
      )}
    </div>
  );
}
