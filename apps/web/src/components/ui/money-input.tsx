import * as React from 'react';
import { cn } from '@/lib/utils';
import { inputClass } from './input';

/** Rupee amount input: numeric keypad on mobile, prefix symbol, no float coercion (value stays a string). */
export const MoneyInput = React.forwardRef<HTMLInputElement, Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> & { symbol?: string }>(
  ({ className, symbol = '₹', style, ...props }, ref) => (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-[13.5px] text-muted-foreground">{symbol}</span>
      {/* Room for the symbol: one-character symbols (₹, $) keep the usual inset; codes like AED get more. */}
      <input
        ref={ref}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        className={cn(inputClass, 'tabular', className)}
        style={{ paddingLeft: `calc(0.875rem + ${Math.max(1, symbol.length) * 0.62}em + 0.5rem)`, ...style }}
        {...props}
      />
    </div>
  ),
);
MoneyInput.displayName = 'MoneyInput';
