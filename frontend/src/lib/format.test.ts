import { describe, expect, it } from 'vitest';
import { formatMoney, shiftMonth, toBanglaDigits } from './format';

describe('format helpers', () => {
  it('converts ASCII digits to Bangla digits', () => {
    expect(toBanglaDigits('12345.60')).toBe('১২৩৪৫.৬০');
    expect(toBanglaDigits(2026)).toBe('২০২৬');
  });

  it('masks money in privacy mode', () => {
    expect(formatMoney(15000, { privacyMode: true, symbol: '৳' })).toBe('৳ •••••');
  });

  it('formats signed Bangla money accurately', () => {
    expect(formatMoney(1250, { numeralStyle: 'bn', symbol: '৳', signed: true })).toBe('+৳১,২৫০');
    expect(formatMoney(-350.5, { numeralStyle: 'en', symbol: '৳' })).toBe('-৳350.50');
  });

  it('shifts months across year boundaries', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });
});
