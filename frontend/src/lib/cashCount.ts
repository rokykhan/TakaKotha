import { toEnglishDigits } from './mfsDigits';

export const TAKA_NOTES = [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1] as const;

/** Keeps only digits, so "১২", "12" and "12টি" all mean twelve pieces. */
export const cleanCount = (text: string) => toEnglishDigits(text).replace(/\D/g, '').slice(0, 5);

/** Counts are keyed by note value, e.g. { 500: '3' }. */
export function cashTotal(counts: Record<number, string>): { total: number; pieces: number } {
  let total = 0;
  let pieces = 0;
  for (const note of TAKA_NOTES) {
    const count = Number(cleanCount(counts[note] ?? ''));
    total += note * count;
    pieces += count;
  }
  return { total, pieces };
}

/** Counted cash minus what the books say: positive is extra money, negative is missing. */
export const cashGap = (counted: number, balance: number | string) =>
  Math.round((counted - Number(balance)) * 100) / 100;
