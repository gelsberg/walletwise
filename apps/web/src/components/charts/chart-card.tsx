import { ChartColumn, type LucideIcon, Table as TableIcon } from 'lucide-react';
import * as React from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, Td, Th } from '@/components/ui/misc';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface TableColumn {
  key: string;
  label: string;
  money?: boolean;
}

/** Every chart ships with an accessible table view of the same data. */
export function ChartCard({
  title,
  description,
  children,
  rows,
  columns,
  className,
  action,
  icon: Icon,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  children: React.ReactNode;
  rows: object[];
  columns: TableColumn[];
  className?: string;
  action?: React.ReactNode;
}) {
  const [view, setView] = React.useState<'chart' | 'table'>('chart');
  return (
    <Card className={className}>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div className="min-w-0">
          <CardTitle>
            {Icon && <Icon aria-hidden />}
            {title}
          </CardTitle>
          {description && <CardDescription className="mt-1">{description}</CardDescription>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {action}
          <div className="inline-flex rounded-full bg-canvas-deep p-[3px]" role="group" aria-label="View">
            {(['chart', 'table'] as const).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                aria-pressed={view === v}
                className={cn(
                  'flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  view === v && 'bg-card text-iris-strong shadow-[0_1px_2px_rgba(61,18,54,0.1)]',
                )}
                aria-label={v === 'chart' ? 'Chart view' : 'Table view'}
              >
                {v === 'chart' ? <ChartColumn className="size-3.5" /> : <TableIcon className="size-3.5" />}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col justify-end">
        {view === 'chart' ? (
          children
        ) : (
          <Table>
            <thead>
              <tr>
                {columns.map((c) => (
                  <Th key={c.key} className={c.money ? 'text-right' : undefined}>
                    {c.label}
                  </Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(rows as Record<string, unknown>[]).map((r, i) => (
                <tr key={i}>
                  {columns.map((c) => (
                    <Td key={c.key} className={cn(c.money && 'tabular text-right')}>
                      {c.money ? formatMoney(r[c.key] as string) : String(r[c.key] ?? '')}
                    </Td>
                  ))}
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
