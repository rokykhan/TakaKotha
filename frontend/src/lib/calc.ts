const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

/**
 * Evaluates what a user types in an amount box, such as "50+20" or "১০০×৩".
 * Supports + - * / (also × ÷) and brackets. Returns null if it is not a valid sum.
 */
export function evaluateAmount(input: string): number | null {
  const source = input
    .replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)))
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/[\s,]/g, '');
  let pos = 0;

  const take = (chars: string): string | null =>
    pos < source.length && chars.includes(source[pos]) ? source[pos++] : null;

  const factor = (): number => {
    if (take('-')) return -factor();
    if (take('+')) return factor();
    if (take('(')) {
      const value = sum();
      return take(')') ? value : NaN;
    }
    const match = /^(\d+(\.\d*)?|\.\d+)/.exec(source.slice(pos));
    if (!match) return NaN;
    pos += match[0].length;
    return Number(match[0]);
  };

  const product = (): number => {
    let value = factor();
    let op: string | null;
    while ((op = take('*/'))) {
      const next = factor();
      value = op === '*' ? value * next : value / next;
    }
    return value;
  };

  const sum = (): number => {
    let value = product();
    let op: string | null;
    while ((op = take('+-'))) {
      const next = product();
      value = op === '+' ? value + next : value - next;
    }
    return value;
  };

  const result = sum();
  if (pos !== source.length || !Number.isFinite(result)) return null;
  // The API stores four decimal places.
  return Math.round(result * 10000) / 10000;
}

/** True when the text holds a calculation rather than a plain number. */
export function isCalculation(input: string): boolean {
  return /[+\-*/×÷(]/.test(input.trim().replace(/^-/, ''));
}
