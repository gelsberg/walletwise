import { cva, type VariantProps } from 'class-variance-authority';
import { LoaderCircle } from 'lucide-react';
import { Slot } from 'radix-ui';
import * as React from 'react';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full text-[13.5px] font-semibold leading-none transition-[background-color,border-color,color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground shadow-[0_6px_16px_-8px_color-mix(in_srgb,var(--primary)_70%,transparent)] hover:bg-primary/90',
        /** For ink / statement surfaces: a white button that stays white in both themes. */
        accent: 'bg-white text-[#3d1236] hover:bg-white/90',
        destructive: 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
        outline: 'border border-input bg-card text-foreground shadow-[0_1px_1px_rgba(61,18,54,0.04)] hover:bg-muted',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-canvas-deep',
        ghost: 'text-foreground hover:bg-muted',
        link: 'h-auto px-0 text-iris-strong underline-offset-4 hover:underline',
        /** Inline "View all →" style link used in card headers: no padding, so it aligns with the card edge. */
        inline: 'h-auto rounded-sm px-0 text-[13px] font-medium text-muted-foreground hover:text-foreground [&_svg]:transition-transform hover:[&_svg]:translate-x-0.5',
      },
      size: {
        default: 'h-10 px-4',
        sm: 'h-8 px-3 text-[13px]',
        lg: 'h-11 px-6 text-sm',
        icon: 'size-10',
        'icon-sm': 'size-8',
      },
    },
    // Inline links must stay flush with the card edge whatever size is passed.
    compoundVariants: [{ variant: 'inline', className: 'h-auto px-0' }],
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, disabled, children, ...props }, ref) => {
    if (asChild) {
      return <Slot.Root className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props}>{children}</Slot.Root>;
    }
    return (
      <button className={cn(buttonVariants({ variant, size, className }))} ref={ref} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
        {loading && <LoaderCircle className="animate-spin" aria-hidden />}
        {children}
      </button>
    );
  },
);
Button.displayName = 'Button';
