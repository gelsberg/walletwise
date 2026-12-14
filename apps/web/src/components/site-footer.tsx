import { Link } from 'react-router';
import { cn } from '@/lib/utils';

export const LEGAL_LINKS = [
  { to: '/privacy', label: 'Privacy policy' },
  { to: '/cookies', label: 'Cookie policy' },
  { to: '/contact', label: 'Contact us' },
];

/** Legal links + copyright. Used on the landing page, sign-in pages and the policy pages; inside the app they live in Settings and the command menu. */
export function SiteFooter({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <footer className={cn('text-[13px] text-muted-foreground', className)}>
      <div className={cn('flex flex-col gap-3', !compact && 'sm:flex-row sm:items-center sm:justify-between')}>
        <nav aria-label="Legal" className="flex flex-wrap gap-x-5 gap-y-1.5">
          {LEGAL_LINKS.map((l) => (
            <Link key={l.to} to={l.to} className="rounded-sm underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {l.label}
            </Link>
          ))}
        </nav>
        <p>© {new Date().getFullYear()} Walletwise · Budgeting guidance only, not investment advice.</p>
      </div>
    </footer>
  );
}
