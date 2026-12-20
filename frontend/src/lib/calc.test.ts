import { describe, expect, it } from 'vitest';
import { evaluateAmount, isCalculation } from './calc';

describe('evaluateAmount', () => {
  it('calculates with the four operators and brackets', () => {
    expect(evaluateAmount('50+20')).toBe(70);
    expect(evaluateAmount('100 - 30')).toBe(70);
    expect(evaluateAmount('7×10')).toBe(70);
    expect(evaluateAmount('140÷2')).toBe(70);
    expect(evaluateAmount('10+20*3')).toBe(70);
    expect(evaluateAmount('(10+25)*2')).toBe(70);
  });

  it('accepts Bangla digits, commas and decimals', () => {
    expect(evaluateAmount('৫০+২০')).toBe(70);
    expect(evaluateAmount('1,000+.5')).toBe(1000.5);
    expect(evaluateAmount('0.1+0.2')).toBe(0.3);
  });

  it('rejects anything that is not a finished sum', () => {
    for (const bad of ['', '50+', '5/0', 'abc', '2(3)', '1.2.3', '(4+1', 'alert(1)']) {
      expect(evaluateAmount(bad)).toBeNull();
    }
  });

  it('knows a calculation from a plain number', () => {
    expect(isCalculation('50+20')).toBe(true);
    expect(isCalculation('-500')).toBe(false);
    expect(isCalculation('70')).toBe(false);
  });
});
