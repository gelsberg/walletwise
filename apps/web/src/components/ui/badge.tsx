import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';
import { cn } from '@/lib/utils';

const badgeVariants = cva('inline-flex h-6 items-center gap-1 rounded-full border px-2.5 text-[11.5px] font-semibold leading-none whitespace-nowrap [&_svg]:size-3', {
  variants: {
    variant: {
      default: 'border-transparent bg-muted text-foreground',
      accent: 'border-transparent bg-iris-soft text-iris-strong',
      secondary: 'border-transparent bg-muted text-muted-foreground',
      outline: 'text-foreground',
      good: 'border-transparent bg-good-soft text-good-text',
      warning: 'border-transparent bg-warning-soft text-warning-text',
      critical: 'border-transparent bg-red-50 text-red-700',
      coral: 'border-transparent bg-coral-soft text-coral-text',
      sage: 'border-transparent bg-sage-soft text-sage-text',
      lilac: 'border-transparent bg-lilac-soft text-lilac-text',
    },
  },
  defaultVariants: { variant: 'default' },
});

export function Badge({ className, variant, ...props }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
