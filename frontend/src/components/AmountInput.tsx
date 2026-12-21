import React, { useEffect, useRef } from 'react';
import { Input } from '@/components/ui';
import { evaluateAmount, isCalculation } from '@/lib/calc';

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'min' | 'max'> & {
  value: string;
  onValueChange: (value: string) => void;
  min?: number;
  max?: number;
};

/** Amount box that also calculates: "50+20" becomes 70. Read it with evaluateAmount(). */
export function AmountInput({ value, onValueChange, min, max, onBlur, ...props }: Props) {
  const ref = useRef<HTMLInputElement>(null);
  const result = evaluateAmount(value);

  // A text box has no built-in min/max checks, so report them to the form here.
  useEffect(() => {
    let message = '';
    if (value.trim() !== '') {
      if (result === null) message = 'সঠিক সংখ্যা বা হিসাব লিখুন (যেমন 50+20)';
      else if (min !== undefined && result < min) message = `কমপক্ষে ${min} হতে হবে`;
      else if (max !== undefined && result > max) message = `সর্বোচ্চ ${max} হতে পারবে`;
    }
    ref.current?.setCustomValidity(message);
  }, [value, result, min, max]);

  return (
    <>
      <Input
        {...props}
        ref={ref}
        type="text"
        inputMode="text"
        autoComplete="off"
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        onBlur={(e) => {
          if (result !== null && isCalculation(value)) onValueChange(String(result));
          onBlur?.(e);
        }}
      />
      {isCalculation(value) && result !== null && (
        <p className="mt-1 text-xs font-medium text-brand-600 dark:text-brand-400">= {result}</p>
      )}
    </>
  );
}
