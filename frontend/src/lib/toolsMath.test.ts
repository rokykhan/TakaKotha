import { describe, expect, it } from 'vitest';
import { instalment, monthlySaving, num, sellingPrice, splitShares } from './toolsMath';

describe('tool sums', () => {
  it('reads Bangla digits and rejects junk', () => {
    expect(num('১,২০০.৫০')).toBe(1200.5);
    expect(num('-5')).toBe(0);
    expect(num('abc')).toBe(0);
  });

  it('works out flat and reducing instalments', () => {
    expect(instalment(12000, 12, 12, 'flat')).toEqual({ monthly: 1120, total: 13440, interest: 1440 });
    expect(instalment(100000, 12, 12, 'reducing')?.monthly).toBe(8884.88);
    expect(instalment(1200, 0, 12, 'reducing')).toEqual({ monthly: 100, total: 1200, interest: 0 });
    expect(instalment(0, 10, 12, 'flat')).toBeNull();
  });

  it('prices goods from cost and profit', () => {
    expect(sellingPrice(80, 25)).toEqual({ price: 100, profit: 20 });
  });

  it('splits a bill without losing a paisa', () => {
    expect(splitShares(100, 3)).toEqual([33.34, 33.33, 33.33]);
    expect(splitShares(0, 3)).toEqual([]);
  });

  it('spreads a goal over the months left', () => {
    expect(monthlySaving(10000, 1000, '2026-12-30', '2027-03-20')).toEqual({ months: 3, monthly: 3000 });
    expect(monthlySaving(500, 0, '2026-12-30', '2026-12-31')).toEqual({ months: 1, monthly: 500 });
  });
});
