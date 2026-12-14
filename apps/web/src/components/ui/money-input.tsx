import * as React from 'react';
import { cn } from '@/lib/utils';
import { inputClass } from './input';

/** Rupee amount input: numeric keypad on mobile, prefix symbol, no float coercion (value stays a string). */
export const MoneyInput = React.forwardRef<HTMLInputElement, Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> & { symbol?: string }>(
  ({ className, symbol = '₹', ...props }, ref) => (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-[13.5px] text-muted-foreground">{symbol}</span>
      <input ref={ref} type="text" inputMode="decimal" autoComplete="off" className={cn(inputClass, 'tabular pl-8', className)} {...props} />
    </div>
  ),
);
MoneyInput.displayName = 'MoneyInput';
