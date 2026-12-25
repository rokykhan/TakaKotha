import React, { useRef, useState } from 'react';
import { Clock, Delete } from 'lucide-react';
import { evaluateAmount } from '@/lib/calc';
import { cn } from '@/lib/format';

export interface RecurringConfig {
  frequency: 'daily' | 'weekly' | 'monthly' | 'yearly';
  day_of_week: number; // 0=Sun..6=Sat
  day_of_month: number; // 1..31
  run_time: string; // HH:MM (24h)
}

export function computeNextRunDate(baseDateIso: string, cfg: RecurringConfig): string {
  const base = new Date(`${baseDateIso}T00:00:00`);
  if (Number.isNaN(base.getTime())) return baseDateIso;

  if (cfg.frequency === 'daily') {
    const next = new Date(base);
    next.setDate(next.getDate() + 1);
    return toIso(next);
  }
  if (cfg.frequency === 'weekly') {
    const next = new Date(base);
    let diff = (cfg.day_of_week - next.getDay() + 7) % 7;
    if (diff === 0) diff = 7;
    next.setDate(next.getDate() + diff);
    return toIso(next);
  }
  if (cfg.frequency === 'monthly') {
    const year = base.getFullYear();
    const month = base.getMonth() + 1;
    const maxDay = new Date(year, month + 1, 0).getDate();
    const targetDay = Math.min(cfg.day_of_month, maxDay);
    return toIso(new Date(year, month, targetDay));
  }
  const next = new Date(base);
  next.setFullYear(next.getFullYear() + 1);
  return toIso(next);
}

function toIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${suffix}`;
}

// ---------------------------------------------------------------------------
// Floating Calculator Keypad (matched to uploaded screenshot)
// ---------------------------------------------------------------------------
export function CalculatorPad({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const append = (token: string) => {
    onChange(value === '0' && /^\d$/.test(token) ? token : value + token);
  };

  const applyPercent = () => {
    const evaluated = evaluateAmount(value);
    if (evaluated !== null) {
      onChange(String(Math.round((evaluated / 100) * 10000) / 10000));
    }
  };

  const evaluateNow = () => {
    const evaluated = evaluateAmount(value);
    if (evaluated !== null) {
      onChange(String(evaluated));
    }
  };

  const backspace = () => {
    onChange(value.slice(0, -1));
  };

  const keyBase =
    'flex items-center justify-center rounded-2xl text-xl font-semibold transition-all active:scale-95 cursor-pointer select-none h-13';
  const digitKey = `${keyBase} bg-[#f5f6f8] dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-slate-700`;
  const opKey = `${keyBase} bg-[#edf5ff] dark:bg-blue-950/50 text-blue-600 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50`;

  return (
    <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xl p-3.5 w-[264px] shrink-0">
      <div className="grid grid-cols-4 gap-2">
        <button type="button" onClick={() => onChange('')} className={`${keyBase} bg-[#f5f6f8] dark:bg-slate-800 text-base font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-200/80`}>
          AC
        </button>
        <button type="button" onClick={applyPercent} className={`${keyBase} bg-[#f5f6f8] dark:bg-slate-800 text-lg text-slate-800 dark:text-slate-100 hover:bg-slate-200/80`}>
          %
        </button>
        <button type="button" onClick={() => append('÷')} className={opKey}>
          ÷
        </button>
        <button type="button" onClick={() => append('×')} className={opKey}>
          ×
        </button>

        <button type="button" onClick={() => append('1')} className={digitKey}>1</button>
        <button type="button" onClick={() => append('2')} className={digitKey}>2</button>
        <button type="button" onClick={() => append('3')} className={digitKey}>3</button>
        <button type="button" onClick={() => append('-')} className={opKey}>−</button>

        <button type="button" onClick={() => append('4')} className={digitKey}>4</button>
        <button type="button" onClick={() => append('5')} className={digitKey}>5</button>
        <button type="button" onClick={() => append('6')} className={digitKey}>6</button>
        <button
          type="button"
          onClick={() => append('+')}
          className="row-span-2 flex items-center justify-center rounded-2xl bg-[#dbeafe] dark:bg-blue-900/60 text-2xl font-semibold text-blue-600 dark:text-blue-200 hover:bg-blue-200 dark:hover:bg-blue-800/70 transition-all active:scale-95 cursor-pointer select-none"
        >
          +
        </button>

        <button type="button" onClick={() => append('7')} className={digitKey}>7</button>
        <button type="button" onClick={() => append('8')} className={digitKey}>8</button>
        <button type="button" onClick={() => append('9')} className={digitKey}>9</button>

        <button type="button" onClick={() => append('.')} className={digitKey}>.</button>
        <button type="button" onClick={() => append('0')} className={digitKey}>0</button>
        <button type="button" onClick={backspace} className={digitKey} aria-label="Backspace">
          <Delete className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={evaluateNow}
          className={opKey}
          aria-label="Equals"
        >
          =
        </button>
      </div>
    </div>
  );
}

