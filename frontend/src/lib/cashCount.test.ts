import { describe, expect, it } from 'vitest';
import { cashGap, cashTotal, cleanCount } from './cashCount';

describe('cash count', () => {
  it('adds up notes typed in Bangla or English digits', () => {
    expect(cashTotal({ 1000: '২', 500: '3', 20: '১০', 1: '7' })).toEqual({ total: 3707, pieces: 22 });
  });

  it('treats empty and non-numeric input as zero', () => {
    expect(cashTotal({ 100: '', 50: 'abc' })).toEqual({ total: 0, pieces: 0 });
    expect(cleanCount('-1.5')).toBe('15');
  });
});

describe('cash gap', () => {
  it('is positive for extra cash and negative for missing cash', () => {
    expect(cashGap(1200, '1000.0000')).toBe(200);
    expect(cashGap(999, '1000.5000')).toBe(-1.5);
    expect(cashGap(500, '500.0000')).toBe(0);
  });
});
