import { toEnglishDigits } from './mfsDigits';

/** Reads an amount typed in Bangla or English digits; anything unreadable is 0. */
export function num(text: string): number {
  const value = Number(toEnglishDigits(text).replace(/,/g, '').trim());
  return Number.isFinite(value) && value > 0 ? value : 0;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Monthly instalment. "flat" charges interest on the whole loan for the whole term;
 * "reducing" charges it only on what is still owed.
 */
export function instalment(principal: number, yearlyRate: number, months: number, method: 'flat' | 'reducing') {
  if (principal <= 0 || months < 1) return null;
  const r = yearlyRate / 1200;
  const monthly =
    r === 0 ? principal / months
    : method === 'flat' ? (principal * (1 + r * months)) / months
    : (principal * r) / (1 - (1 + r) ** -months);
  const total = round2(monthly * months);
  return { monthly: round2(monthly), total, interest: round2(total - principal) };
}

export function sellingPrice(cost: number, profitPercent: number) {
  const price = round2(cost * (1 + profitPercent / 100));
  return { price, profit: round2(price - cost) };
}

/** Splits to the paisa; the leftover paisa go to the first shares so the sum is exact. */
export function splitShares(total: number, people: number): number[] {
  if (total <= 0 || people < 1) return [];
  const paisa = Math.round(total * 100);
  const base = Math.floor(paisa / people);
  return Array.from({ length: people }, (_, i) => (base + (i < paisa - base * people ? 1 : 0)) / 100);
}

/** How much to set aside each month to reach the goal by the target date (both YYYY-MM-DD). */
export function monthlySaving(goal: number, saved: number, today: string, target: string) {
  const [y1, m1] = today.split('-').map(Number);
  const [y2, m2] = target.split('-').map(Number);
  const months = Math.max(1, (y2 - y1) * 12 + (m2 - m1));
  return { months, monthly: Math.ceil(Math.max(0, goal - saved) / months) };
}
