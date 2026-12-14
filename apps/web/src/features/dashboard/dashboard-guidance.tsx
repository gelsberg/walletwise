import { ArrowRight, CalendarClock, CircleCheck, Info, Scale, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDate, formatMoney, todayIso } from '@/lib/format';
import type { Dashboard, NetWorthSummary } from '@/lib/types';
import { ChangeLine } from '@/features/net-worth/change-line';
import { cn } from '@/lib/utils';

const TONE = {
  good: { icon: CircleCheck, cls: 'text-good', label: 'Good news' },
  warning: { icon: TriangleAlert, cls: 'text-warning', label: 'Worth a look' },
  info: { icon: Info, cls: 'text-iris-strong', label: 'Note' },
} as const;

/** What changed this month, in plain sentences worked out from the user's own records. */
export function InsightsCard({ insights }: { insights: Dashboard['insights'] }) {
  if (!insights.length) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>What stands out</CardTitle>
        <CardDescription>From your own expenses, budget and goals.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-3">
          {insights.map((i) => {
            const { icon: Icon, cls, label } = TONE[i.tone];
            return (
              <li key={i.id} className="flex items-start gap-2.5 text-sm">
                <Icon className={cn('mt-0.5 size-4 shrink-0', cls)} aria-label={label} />
                <span className="flex-1">{i.text}</span>
                {i.link && (
                  <Link to={i.link} aria-label="Details" className="mt-0.5 shrink-0 text-muted-foreground hover:text-foreground">
                    <ArrowRight className="size-4" />
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

function dueLabel(date: string): string {
  const days = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${todayIso()}T00:00:00Z`)) / 86400000);
  if (days < 0) return `Overdue since ${formatDate(date, { day: 'numeric', month: 'short' })}`;
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `Due in ${days} days · ${formatDate(date, { day: 'numeric', month: 'short' })}`;
}

/** Recurring payments and fixed bills due in the next two weeks. */
export function UpcomingCard({ upcoming, currency }: { upcoming: Dashboard['upcoming']; currency: string }) {
  if (!upcoming.length) return null;
  const total = upcoming.reduce((s, u) => s + u.amount, 0);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Coming up</CardTitle>
        <CardDescription>{formatMoney(total, { currency })} due in the next two weeks.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {upcoming.map((u) => (
            <li key={`${u.source}-${u.id}`} className="flex items-center gap-3 py-2.5">
              <CalendarClock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{u.name}</p>
                <p className={cn('text-xs', u.dueDate < todayIso() ? 'font-medium text-critical' : 'text-muted-foreground')}>{dueLabel(u.dueDate)}</p>
              </div>
              <span className="tabular text-sm font-semibold">{u.amountText}</span>
            </li>
          ))}
        </ul>
        <Button asChild variant="ghost" size="sm" className="-ml-2 mt-1">
          <Link to="/commitments">Manage recurring payments</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

/** First week of a month: how the month that just ended went. */
export function LastMonthCard({ review, currency }: { review: NonNullable<Dashboard['lastMonth']>; currency: string }) {
  const money = (v: string | number) => formatMoney(v, { currency });
  const spent = Number(review.spent);
  const planned = Number(review.planned);
  return (
    <Card>
      <CardHeader className="gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <CardTitle>{review.label} in review</CardTitle>
          <CardDescription>{review.healthLabel}</CardDescription>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to={`/reports?year=${review.year}&month=${review.month}`}>
            Full report <ArrowRight />
          </Link>
        </Button>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <dt className="text-xs text-muted-foreground">Income</dt>
            <dd className="tabular font-semibold">{money(review.income)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Spent</dt>
            <dd className="tabular font-semibold">{money(spent)}</dd>
            {planned > 0 && (
              <dd className={cn('text-xs', spent > planned ? 'text-critical' : 'text-muted-foreground')}>
                {spent > planned ? `${money(spent - planned)} over plan` : `${money(planned - spent)} under plan`}
              </dd>
            )}
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Saved & invested</dt>
            <dd className="tabular font-semibold">{money(review.saved)}</dd>
            <dd className="text-xs text-muted-foreground">{review.savingsRatePercent}% of income</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Over budget in</dt>
            <dd className="text-sm font-medium">{review.overCategories.length ? review.overCategories.join(', ') : 'No categories'}</dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}

/**
 * Net worth at a glance. Lays its figures out in a row when it has the full width (container query),
 * and stacked when it shares a row.
 */
export function NetWorthCard({ summary }: { summary: NetWorthSummary | undefined }) {
  const has = Boolean(summary?.hasItems);
  return (
    <Card className="@container">
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div>
          <CardTitle>Net worth</CardTitle>
          <CardDescription>{has ? 'From values you entered · an estimate' : 'What you own minus what you owe'}</CardDescription>
        </div>
        <Button asChild variant="inline" size="sm" className="mt-1 shrink-0">
          <Link to="/net-worth">
            {has ? 'Details' : 'Get started'} <ArrowRight />
          </Link>
        </Button>
      </CardHeader>
      <CardContent className="pt-0">
        {summary && has ? (
          <div className="grid gap-4 @lg:grid-cols-[1.2fr_1fr] @lg:items-center">
            <div>
              <p className={cn('figure text-[30px] leading-none', Number(summary.netWorth) < 0 && 'text-red-600')}>{formatMoney(summary.netWorth)}</p>
              <ChangeLine change={summary.change} className="mt-2 text-[13px] text-muted-foreground" />
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">You own</dt>
                <dd className="tabular font-semibold">{formatMoney(summary.assets)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">You owe</dt>
                <dd className="tabular font-semibold">{formatMoney(summary.liabilities)}</dd>
              </div>
            </dl>
            {summary.staleCount > 0 && (
              <p className="text-xs text-warning-text @lg:col-span-2">
                {summary.staleCount} {summary.staleCount === 1 ? 'value is' : 'values are'} over 3 months old. Update {summary.staleCount === 1 ? 'it' : 'them'} for a truer figure.
              </p>
            )}
          </div>
        ) : (
          <div className="flex items-start gap-3 py-2">
            <Scale className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
            <p className="text-sm text-muted-foreground">Add your bank balances, investments and any loans to see your net worth and how it changes month by month.</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
