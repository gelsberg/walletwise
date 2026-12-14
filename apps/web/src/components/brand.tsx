import { cn } from '@/lib/utils';

/** The brand slogan, shown under the wordmark on the landing page. */
export const SLOGAN = 'Every rupee planned ahead';

/**
 * The Walletwise wordmark: "Walletwi$e" set in Fraunces (soft, wonky cut), with the "s" drawn as a green dollar sign.
 * Screen readers hear "Walletwise", never "dollar".
 * `tone="light"` is for plum/dark surfaces (white letters, brighter green).
 */
export function Wordmark({ tone = 'dark', className }: { tone?: 'dark' | 'light'; className?: string }) {
  return (
    <span role="img" aria-label="Walletwise" className={cn('wordmark', tone === 'light' ? 'wordmark-light' : 'text-foreground', className)}>
      <span aria-hidden>Walletwi</span>
      <span aria-hidden className="wordmark-dollar">$</span>
      <span aria-hidden>e</span>
    </span>
  );
}

/** The app mark: a ribbon "W" whose last stroke becomes a rising green arrow (coral → peach → green on plum). Same artwork as /favicon.svg and the app icons. */
export function BrandMark({ className }: { className?: string }) {
  return <img src="/favicon.svg" alt="" className={cn('size-8 shrink-0', className)} />;
}
