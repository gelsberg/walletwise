import { CircleAlert } from 'lucide-react';
import * as React from 'react';
import { Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, LabelList, Line, Pie, PieChart, Rectangle, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCompact, formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

/**
 * Chart conventions (see docs/DESIGN.md → Charts):
 *  - Categorical slots in fixed order; colour follows the entity on every screen:
 *    income/planned = slot 1, expenses/actual = slot 2, savings = slot 3, investments = slot 4.
 *    Where the plan is context rather than a subject (bullet charts), it is drawn as the neutral track.
 *  - One y-axis, clean round ticks, solid hairline grid, ≤24px bars with a 4px rounded data end
 *    and a square baseline, 2px surface gap between neighbours — never an outline around a mark.
 *  - Legend for ≥2 series (none for one), selective direct labels, hover tooltip that leads with the value,
 *    and a table twin via ChartCard.
 *  - Leading periods with no data are trimmed (and captioned) so empty months don't take half the plot.
 */
export const SERIES = {
  income: 'var(--series-1)',
  planned: 'var(--series-1)',
  expenses: 'var(--series-2)',
  actual: 'var(--series-2)',
  savings: 'var(--series-3)',
  investments: 'var(--series-4)',
  track: 'var(--chart-track)',
} as const;

const TICK = { fill: 'var(--chart-ink)', fontSize: 12 } as const;
const BAR_MAX = 24;
const RADIUS_UP: [number, number, number, number] = [4, 4, 0, 0];

interface SeriesDef {
  key: string;
  label: string;
  color: string;
}

type Row = Record<string, unknown>;

/* ───────────────────────────── helpers ───────────────────────────── */

/** Round axis ticks (0 / 10K / 20K / 30K) instead of whatever the max happens to divide into. */
export function niceTicks(max: number, target = 5): number[] {
  if (!(max > 0)) return [0];
  const raw = max / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v));
  return ticks;
}

/** Coerce the series columns to numbers and drop leading rows where every series is zero. */
function prepare(data: object[], keys: string[], trimLeadingEmpty: boolean) {
  const rows = data.map((d) => ({ ...(d as Row), ...Object.fromEntries(keys.map((k) => [k, Number((d as Row)[k] ?? 0)])) })) as Row[];
  let start = 0;
  if (trimLeadingEmpty) {
    while (start < rows.length - 1 && keys.every((k) => !(rows[start][k] as number))) start++;
  }
  const max = Math.max(0, ...rows.slice(start).flatMap((r) => keys.map((k) => r[k] as number)));
  return { rows: rows.slice(start), trimmed: start, max };
}

/* ───────────────────────────── chrome ───────────────────────────── */

function LegendRow({ items, className }: { items: { label: string; color: string; shape?: 'bar' | 'line' }[]; className?: string }) {
  return (
    <ul className={cn('flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground', className)}>
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          {i.shape === 'line' ? <span className="h-0.5 w-3 rounded-full" style={{ background: i.color }} /> : <span className="size-2.5 rounded-[3px]" style={{ background: i.color }} />}
          {i.label}
        </li>
      ))}
    </ul>
  );
}

function TrimNote({ label }: { label?: string }) {
  if (!label) return null;
  return <p className="mt-2 text-xs text-muted-foreground">No records before {label}.</p>;
}

/** Height reserved above every cartesian plot for the pinned tooltip, so it never covers a mark. */
const TOOLTIP_BAND = 52;

/** Props that pin the tooltip into the reserved band at the top of the plot. */
const PINNED_TOOLTIP = { position: { y: 0 }, isAnimationActive: false, wrapperStyle: { zIndex: 5, pointerEvents: 'none' as const }, allowEscapeViewBox: { x: false, y: true } };

/**
 * Tooltip: a compact pill pinned above the plot — period, then each series value-first keyed by a
 * short line; plan charts add a second line with "₹X under / over plan".
 */
function MoneyTooltip({
  active,
  payload,
  label,
  footer,
}: {
  active?: boolean;
  payload?: { name: string; value: number; color?: string; fill?: string; stroke?: string; dataKey?: string; payload?: Row }[];
  label?: string;
  footer?: (row: Row) => React.ReactNode;
}) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload ?? {};
  return (
    <div className="whitespace-nowrap rounded-xl border bg-popover px-3 py-1.5 text-xs text-popover-foreground shadow-[var(--shadow-pop)]">
      <div className="flex items-center gap-3">
        <span className="text-muted-foreground">{label}</span>
        {payload.map((p) => (
          <span key={String(p.dataKey ?? p.name)} className="flex items-center gap-1.5">
            <span className="h-0.5 w-3 shrink-0 rounded-full" style={{ background: p.color ?? p.fill ?? p.stroke }} />
            <span className="tabular text-[13px] font-semibold text-foreground">{formatMoney(p.value)}</span>
            <span className="text-muted-foreground">{p.name}</span>
          </span>
        ))}
      </div>
      {footer && <div className="mt-0.5">{footer(row)}</div>}
    </div>
  );
}

function PlanDelta({ planned, actual }: { planned: number; actual: number }) {
  if (!planned) return <span className="text-muted-foreground">No approved plan</span>;
  const diff = planned - actual;
  return diff >= 0 ? (
    <span className="text-good-text">
      <span className="tabular font-semibold">{formatMoney(diff)}</span> under plan
    </span>
  ) : (
    <span className="text-red-600">
      <span className="tabular font-semibold">{formatMoney(-diff)}</span> over plan
    </span>
  );
}

/** Fixed-height wrapper, or grow-to-fill when the card is stretched by its grid row. */
function Frame({ height, fill, ariaLabel, children }: { height: number; fill?: boolean; ariaLabel: string; children: React.ReactNode }) {
  const h = height + TOOLTIP_BAND;
  return (
    <div role="img" aria-label={ariaLabel} className={fill ? 'relative flex-1' : 'relative'} style={fill ? { minHeight: h } : { height: h }}>
      <div className="absolute inset-0">{children}</div>
    </div>
  );
}

function axes(xKey: string, ticks: number[]) {
  return [
    <CartesianGrid key="g" vertical={false} stroke="var(--chart-grid)" />,
    <XAxis key="x" dataKey={xKey} tick={TICK} tickLine={false} axisLine={{ stroke: 'var(--chart-axis)' }} tickMargin={8} interval="preserveStartEnd" minTickGap={12} />,
    <YAxis key="y" tick={TICK} tickLine={false} axisLine={false} width={48} ticks={ticks} domain={[0, ticks[ticks.length - 1] || 1]} tickFormatter={(v: number) => formatCompact(v)} />,
  ];
}

/* ───────────────────────────── charts ───────────────────────────── */

/** Vertical grouped columns by period (e.g. income vs expenses per month). */
export function GroupedBarChart({
  data,
  xKey,
  series,
  height = 260,
  ariaLabel,
  fill,
  trimLeadingEmpty = true,
}: {
  data: object[];
  xKey: string;
  series: SeriesDef[];
  height?: number;
  ariaLabel: string;
  /** Grow to fill the card (height becomes the minimum). */
  fill?: boolean;
  trimLeadingEmpty?: boolean;
}) {
  const { rows, trimmed, max } = React.useMemo(() => prepare(data, series.map((s) => s.key), trimLeadingEmpty), [data, series, trimLeadingEmpty]);
  const ticks = niceTicks(max);
  return (
    <div className={cn('flex flex-col', fill && 'flex-1')}>
      {series.length > 1 && <LegendRow className="mb-3" items={series} />}
      <Frame height={height} fill={fill} ariaLabel={ariaLabel}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} barGap={2} barCategoryGap="32%" margin={{ top: TOOLTIP_BAND, right: 0, bottom: 0, left: -4 }}>
            {axes(xKey, ticks)}
            <Tooltip {...PINNED_TOOLTIP} content={<MoneyTooltip />} cursor={{ fill: 'var(--chart-hover)', stroke: 'none' }} />
            {series.map((s) => (
              <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} radius={RADIUS_UP} maxBarSize={BAR_MAX} activeBar={{ fillOpacity: 0.82 }} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </Frame>
      <TrimNote label={trimmed ? (rows[0]?.[xKey] as string) : undefined} />
    </div>
  );
}

/**
 * Bullet columns: the plan is a neutral track, actual is a slim bar inside it.
 * Overspending pokes out of the top of its track, so "within plan?" reads without hovering.
 */
export function PlanActualColumnChart({
  data,
  xKey,
  plannedKey,
  actualKey,
  height = 260,
  ariaLabel,
  actualLabel = 'Actual',
}: {
  data: object[];
  xKey: string;
  plannedKey: string;
  actualKey: string;
  height?: number;
  ariaLabel: string;
  actualLabel?: string;
}) {
  const { rows, trimmed, max } = React.useMemo(() => prepare(data, [plannedKey, actualKey], true), [data, plannedKey, actualKey]);
  const ticks = niceTicks(max);
  return (
    <div className="flex flex-col">
      <LegendRow
        className="mb-3"
        items={[
          { label: 'Planned', color: SERIES.track },
          { label: actualLabel, color: SERIES.actual },
        ]}
      />
      <Frame height={height} ariaLabel={ariaLabel}>
        <ResponsiveContainer width="100%" height="100%">
          {/* Both bars share one slot (barGap = -barSize); the actual bar then draws itself narrower and centred. */}
          <BarChart data={rows} barGap={-BAR_MAX} barCategoryGap="32%" margin={{ top: TOOLTIP_BAND, right: 0, bottom: 0, left: -4 }}>
            {axes(xKey, ticks)}
            <Tooltip
              {...PINNED_TOOLTIP}
              content={<MoneyTooltip footer={(r) => <PlanDelta planned={r[plannedKey] as number} actual={r[actualKey] as number} />} />}
              cursor={{ fill: 'var(--chart-hover)', stroke: 'none' }}
            />
            <Bar dataKey={plannedKey} name="Planned" fill={SERIES.track} radius={RADIUS_UP} barSize={BAR_MAX} isAnimationActive={false} />
            <Bar dataKey={actualKey} name={actualLabel} fill={SERIES.actual} barSize={BAR_MAX} isAnimationActive={false} shape={InnerBar} activeBar={InnerBar} />
          </BarChart>
        </ResponsiveContainer>
      </Frame>
      <TrimNote label={trimmed ? (rows[0]?.[xKey] as string) : undefined} />
    </div>
  );
}

/** Draws a bar 10px wide, centred in the slot it was given (used for "actual" inside its plan track). */
function InnerBar(props: unknown) {
  const { x = 0, y = 0, width = 0, height = 0, fill } = props as { x?: number; y?: number; width?: number; height?: number; fill?: string };
  const w = Math.min(10, width);
  if (!height) return <g />;
  return <Rectangle x={x + (width - w) / 2} y={y} width={w} height={height} radius={[3, 3, 0, 0]} fill={fill} />;
}

/**
 * Trend over time: the main series as a line with a 10% wash, optional comparison lines,
 * crosshair hover and the latest value labelled at the end of the main line.
 */
export function TrendAreaChart({
  data,
  xKey,
  series,
  height = 260,
  ariaLabel,
}: {
  data: object[];
  xKey: string;
  /** First series is the subject (area + end label); the rest are context lines. */
  series: SeriesDef[];
  height?: number;
  ariaLabel: string;
}) {
  const { rows, max } = React.useMemo(() => prepare(data, series.map((s) => s.key), false), [data, series]);
  const ticks = niceTicks(max);
  const [main, ...rest] = series;
  const last = rows.length - 1;
  return (
    <div className="flex flex-col">
      {series.length > 1 && <LegendRow className="mb-3" items={series.map((s) => ({ ...s, shape: 'line' as const }))} />}
      <Frame height={height} ariaLabel={ariaLabel}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: TOOLTIP_BAND, right: 56, bottom: 0, left: -4 }}>
            {axes(xKey, ticks)}
            <Tooltip {...PINNED_TOOLTIP} content={<MoneyTooltip />} cursor={{ stroke: 'var(--chart-axis)', strokeWidth: 1 }} />
            <Area
              dataKey={main.key}
              name={main.label}
              type="monotone"
              stroke={main.color}
              strokeWidth={2}
              fill={main.color}
              fillOpacity={0.1}
              dot={false}
              activeDot={{ r: 4, fill: main.color, stroke: 'var(--card)', strokeWidth: 2 }}
              isAnimationActive={false}
            >
              <LabelList
                dataKey={main.key}
                content={(p: { index?: number; x?: unknown; y?: unknown; value?: unknown }) =>
                  p.index === last ? (
                    <text x={Number(p.x) + 8} y={Number(p.y)} dy={4} fontSize={12} fontWeight={600} fill="var(--foreground)">
                      {formatCompact(Number(p.value))}
                    </text>
                  ) : null
                }
              />
            </Area>
            {rest.map((s) => (
              <Line key={s.key} dataKey={s.key} name={s.label} type="monotone" stroke={s.color} strokeWidth={2} dot={false} activeDot={{ r: 4, fill: s.color, stroke: 'var(--card)', strokeWidth: 2 }} isAnimationActive={false} />
            ))}
          </ComposedChart>
        </ResponsiveContainer>
      </Frame>
    </div>
  );
}

/* ─────────────── HTML lists (crisper than SVG for named rows) ─────────────── */

/**
 * Ranked horizontal bars, one hue, largest first, the amount printed at each row —
 * names never wrap or get squeezed by an axis, and nothing needs a hover to be read.
 */
export function RankedBarList({ items, color = SERIES.expenses, ariaLabel, limit = 8 }: { items: { name: string; value: number | string }[]; color?: string; ariaLabel: string; limit?: number }) {
  const sorted = items
    .map((i) => ({ name: i.name, value: Number(i.value) }))
    .filter((i) => i.value > 0)
    .sort((a, b) => b.value - a.value);
  const shown = sorted.slice(0, limit);
  const rest = sorted.slice(limit).reduce((s, i) => s + i.value, 0);
  if (rest > 0) shown.push({ name: `Other (${sorted.length - limit})`, value: rest });
  const max = Math.max(...shown.map((i) => i.value), 1);
  const total = sorted.reduce((s, i) => s + i.value, 0);
  return (
    <ul aria-label={ariaLabel} className="grid gap-0.5">
      {shown.map((i) => (
        <li key={i.name} className="grid grid-cols-[minmax(0,8.5rem)_1fr_4.5rem] items-center gap-3 rounded-md py-1.5 transition-colors hover:bg-[var(--chart-hover)]" title={`${i.name}: ${formatMoney(i.value)} · ${Math.round((i.value / total) * 100)}% of spending`}>
          <span className="truncate text-[13px]">{i.name}</span>
          <span className="h-2.5">
            <span className="block h-full rounded-r-[4px]" style={{ width: `${Math.max(1.5, (i.value / max) * 100)}%`, background: color }} />
          </span>
          <span className="tabular text-right text-[13px] font-medium">{formatCompact(i.value)}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Plan vs actual per category on one shared scale: the grey track is the plan, the bar is what was spent.
 * Track length compares plans across categories; fill against track shows how much of each plan is used.
 */
export function PlanActualList({ items, ariaLabel }: { items: { name: string; planned: number | string; actual: number | string }[]; ariaLabel: string }) {
  const rows = items
    .map((i) => ({ name: i.name, planned: Number(i.planned), actual: Number(i.actual) }))
    .filter((i) => i.planned > 0 || i.actual > 0)
    .sort((a, b) => b.planned - a.planned || b.actual - a.actual);
  const max = Math.max(1, ...rows.flatMap((r) => [r.planned, r.actual]));
  return (
    <div>
      <LegendRow
        className="mb-3"
        items={[
          { label: 'Planned', color: SERIES.track },
          { label: 'Spent', color: SERIES.actual },
        ]}
      />
      <ul aria-label={ariaLabel} className="grid gap-0.5">
        {rows.map((r) => {
          const over = r.planned > 0 && r.actual > r.planned;
          return (
            <li key={r.name} className="grid grid-cols-[minmax(0,8.5rem)_1fr_7.5rem] items-center gap-3 rounded-md py-1.5 transition-colors hover:bg-[var(--chart-hover)]">
              <span className="truncate text-[13px]" title={r.name}>
                {r.name}
              </span>
              <span className="relative h-3" aria-hidden>
                <span className="absolute inset-y-0 left-0 rounded-r-[4px]" style={{ width: `${(r.planned / max) * 100}%`, background: SERIES.track }} />
                {r.actual > 0 && <span className="absolute left-0 top-1/2 h-1.5 -translate-y-1/2 rounded-r-[3px]" style={{ width: `${Math.max(1, (r.actual / max) * 100)}%`, background: SERIES.actual }} />}
              </span>
              <span className="flex items-center justify-end gap-1 text-right text-[13px]">
                {over && <CircleAlert className="size-3.5 text-red-600" aria-label="Over plan" />}
                <span className={cn('tabular font-medium', over && 'text-red-600')}>{formatCompact(r.actual)}</span>
                <span className="tabular text-muted-foreground">/ {r.planned ? formatCompact(r.planned) : '—'}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ───────────────────────────── donut ───────────────────────────── */

export interface DonutSlice {
  key: string;
  label: string;
  value: number;
  color: string;
}

/**
 * Part-to-whole donut for a handful (≤ 5) of slices whose colours follow their entity.
 * 2px surface gap between slices. No floating tooltip (it would cover the hole): hovering or
 * focusing a slice — or its legend row, via `activeKey` — shows that slice in the centre
 * readout and dims the others.
 */
export function DonutChart({
  slices,
  centerValue,
  centerLabel,
  ariaLabel,
  size = 184,
  activeKey,
  onActiveChange,
}: {
  slices: DonutSlice[];
  centerValue: React.ReactNode;
  centerLabel: string;
  ariaLabel: string;
  size?: number;
  activeKey?: string | null;
  onActiveChange?: (key: string | null) => void;
}) {
  const data = slices.filter((s) => s.value > 0);
  const total = data.reduce((sum, s) => sum + s.value, 0);
  const [hovered, setHovered] = React.useState<string | null>(null);
  const activeId = activeKey !== undefined ? activeKey : hovered;
  const setActive = (key: string | null) => (onActiveChange ? onActiveChange(key) : setHovered(key));
  const active = data.find((s) => s.key === activeId);
  return (
    <div role="img" aria-label={ariaLabel} className="relative shrink-0" style={{ width: size, height: size }} onMouseLeave={() => setActive(null)}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="label"
            innerRadius="64%"
            outerRadius="100%"
            startAngle={90}
            endAngle={-270}
            stroke="var(--card)"
            strokeWidth={3}
            cornerRadius={4}
            isAnimationActive={false}
            onMouseEnter={(_: unknown, i: number) => setActive(data[i]?.key ?? null)}
          >
            {data.map((s) => (
              <Cell key={s.key} fill={s.color} fillOpacity={active && active.key !== s.key ? 0.3 : 1} style={{ transition: 'fill-opacity 150ms', cursor: 'pointer', outline: 'none' }} />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center" aria-live="polite">
        {active ? (
          <>
            <span className="figure text-[20px] leading-6">{formatMoney(active.value)}</span>
            <span className="max-w-full truncate text-xs text-muted-foreground">
              {active.label}
              {total > 0 && ` · ${Math.round((active.value / total) * 100)}%`}
            </span>
          </>
        ) : (
          <>
            <span className="figure text-[20px] leading-6">{centerValue}</span>
            <span className="text-xs text-muted-foreground">{centerLabel}</span>
          </>
        )}
      </div>
    </div>
  );
}
