import { describe, expect, it } from 'vitest';
import { parseSpokenEntries, parseSpokenEntry } from './spoken';

describe('parseSpokenEntry', () => {
  it('reads number words', () => {
    expect(parseSpokenEntry('বাজার পাঁচশো টাকা')).toEqual({ type: 'expense', amount: 500, description: 'বাজার' });
    expect(parseSpokenEntry('দুই হাজার পাঁচশ পঞ্চাশ টাকা বিল')?.amount).toBe(2550);
    expect(parseSpokenEntry('সাড়ে তিনশো টাকা রিকশা')?.amount).toBe(350);
    expect(parseSpokenEntry('দেড় লাখ টাকা')?.amount).toBe(150000);
    expect(parseSpokenEntry('আড়াই হাজার')?.amount).toBe(2500);
  });

  it('reads digits and picks the money amount over a quantity', () => {
    expect(parseSpokenEntry('এক কেজি চাল ১০০ টাকা')?.amount).toBe(100);
    expect(parseSpokenEntry('রিকশা 1,200টাকা')?.amount).toBe(1200);
  });

  it('marks salary and sales as income', () => {
    expect(parseSpokenEntry('বেতন পেলাম বিশ হাজার টাকা')).toMatchObject({ type: 'income', amount: 20000 });
  });

  it('returns null without an amount', () => {
    expect(parseSpokenEntry('আজ বাজারে গেলাম')).toBeNull();
  });
});

describe('parseSpokenEntries', () => {
  const brief = (text: string) => parseSpokenEntries(text).map((e) => [e.type, e.amount, e.description]);

  it('splits one recording into several entries', () => {
    expect(brief('বাজার পাঁচশো টাকা, রিকশা পঞ্চাশ টাকা আর বেতন পেলাম বিশ হাজার টাকা')).toEqual([
      ['expense', 500, 'বাজার'],
      ['expense', 50, 'রিকশা'],
      ['income', 20000, 'বেতন পেলাম'],
    ]);
  });

  it('splits without any pause, in either word order', () => {
    expect(brief('বাজার ৫০০ টাকা রিকশা ৫০ টাকা')).toEqual([['expense', 500, 'বাজার'], ['expense', 50, 'রিকশা']]);
    expect(brief('৫০০ টাকা বাজার ৫০ টাকা রিকশা')).toEqual([['expense', 500, 'বাজার'], ['expense', 50, 'রিকশা']]);
  });

  it('keeps words without an amount with their entry', () => {
    expect(brief('চাল আর ডাল একশো টাকা')).toEqual([['expense', 100, 'চাল ডাল']]);
    expect(brief('১,২০০ টাকা ভাড়া')).toEqual([['expense', 1200, 'ভাড়া'.normalize('NFC')]]);
  });

  it('returns nothing without an amount', () => {
    expect(parseSpokenEntries('আজ বাজারে গেলাম')).toEqual([]);
  });
});
