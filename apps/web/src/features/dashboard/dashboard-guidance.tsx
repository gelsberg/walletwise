import { ArrowRight, CalendarClock, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDate, formatMoney, todayIso } from '@/lib/format';
import type { Dashboard } from '@/lib/types';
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
