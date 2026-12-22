import React from 'react';
import { cn, formatMoney } from '@/lib/format';
import { useUiStore } from '@/stores/uiStore';

interface MoneyTextProps {
  amount: number | string;
  symbol?: string;
  signed?: boolean;
  decimals?: number;
  className?: string;
}

export function MoneyText({ amount, symbol = '৳', signed = false, decimals = 2, className }: MoneyTextProps) {
  const privacyMode = useUiStore((s) => s.privacyMode);
  const numeralStyle = useUiStore((s) => s.numeralStyle);

  return (
    <span className={cn('tabular-nums', className)}>
      {formatMoney(amount, { symbol, signed, decimals, privacyMode, numeralStyle })}
    </span>
  );
}
