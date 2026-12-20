import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBanglaDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => BN_DIGITS[Number(d)]);
}

export function formatDigits(value: string | number, style: 'bn' | 'en' = 'bn'): string {
  return style === 'bn' ? toBanglaDigits(value) : String(value);
}

export function formatMoney(
  amount: number | string,
  options: {
    symbol?: string;
    numeralStyle?: 'bn' | 'en';
    privacyMode?: boolean;
    decimals?: number;
    signed?: boolean;
  } = {}
): string {
  const {
    symbol = '৳',
    numeralStyle = 'bn',
    privacyMode = false,
    decimals = 2,
    signed = false,
  } = options;

  if (privacyMode) {
    return `${symbol} •••••`;
  }

  const num = Number(amount ?? 0);
  const absFormatted = Math.abs(num).toLocaleString('en-US', {
    minimumFractionDigits: Math.abs(num) % 1 === 0 && decimals === 2 ? 0 : decimals,
    maximumFractionDigits: decimals,
  });

  const sign = num < 0 ? '-' : signed && num > 0 ? '+' : '';
  return `${sign}${symbol}${formatDigits(absFormatted, numeralStyle)}`;
}

export function currentYearMonth(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const BN_MONTHS = [
  'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
];

const EN_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function formatMonthLabel(yearMonth: string, locale: 'bn' | 'en' = 'bn'): string {
  const [y, m] = yearMonth.split('-').map(Number);
  if (!y || !m) return yearMonth;
  const monthName = locale === 'bn' ? BN_MONTHS[m - 1] : EN_MONTHS[m - 1];
  return `${monthName} ${formatDigits(y, locale)}`;
}

export function shiftMonth(yearMonth: string, delta: number): string {
  const [y, m] = yearMonth.split('-').map(Number);
  const date = new Date(y, m - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function formatDateDisplay(iso: string | null | undefined, locale: 'bn' | 'en' = 'bn'): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const day = String(d.getDate()).padStart(2, '0');
  const month = locale === 'bn' ? BN_MONTHS[d.getMonth()] : EN_MONTHS[d.getMonth()].slice(0, 3);
  const year = d.getFullYear();
  return locale === 'bn'
    ? `${toBanglaDigits(day)} ${month} ${toBanglaDigits(year)}`
    : `${day} ${month} ${year}`;
}
