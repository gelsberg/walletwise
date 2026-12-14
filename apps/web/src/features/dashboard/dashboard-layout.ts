/**
 * Which dashboard cards show, in what order, and how they sit side by side. The month summary is
 * not in this list: it always comes first, because it's the one number the dashboard is for.
 */
export type WidgetId = 'insights' | 'upcoming' | 'categories' | 'goals' | 'cashflow' | 'netWorth' | 'recent';

/** half = one of two columns; tall = left column with up to two half cards stacked beside it; wide = full width. */
export type WidgetSize = 'half' | 'tall' | 'wide';

export const WIDGETS: { id: WidgetId; label: string; description: string; size: WidgetSize }[] = [
  { id: 'insights', label: 'What stands out', description: 'Changes from last month and goal progress', size: 'half' },
  { id: 'upcoming', label: 'Coming up', description: 'Payments due in the next two weeks', size: 'half' },
  { id: 'categories', label: 'Spending by category', description: 'Planned and spent, most urgent first', size: 'tall' },
  { id: 'goals', label: 'Savings goals', description: 'Progress towards your goals', size: 'half' },
  { id: 'cashflow', label: 'Income vs spending', description: 'The last six months', size: 'half' },
  { id: 'netWorth', label: 'Net worth', description: 'What you own minus what you owe', size: 'half' },
  { id: 'recent', label: 'Recent expenses', description: 'Your latest entries', size: 'wide' },
];

const KNOWN = new Set<string>(WIDGETS.map((w) => w.id));
const SIZE = Object.fromEntries(WIDGETS.map((w) => [w.id, w.size])) as Record<WidgetId, WidgetSize>;

/** The saved order, ignoring unknown ids, with any card it doesn't mention added in its default place. */
export function resolveOrder(saved: string[] | undefined): WidgetId[] {
  const order = [...new Set((saved ?? []).filter((id) => KNOWN.has(id)))] as WidgetId[];
  WIDGETS.forEach((w, defaultIndex) => {
    if (order.includes(w.id)) return;
    // Insert after the nearest card that comes before it by default.
    const before = WIDGETS.slice(0, defaultIndex).map((x) => x.id).reverse().find((id) => order.includes(id));
    order.splice(before ? order.indexOf(before) + 1 : 0, 0, w.id);
  });
  return order;
}

export type LayoutRow = { kind: 'full'; id: WidgetId } | { kind: 'pair'; ids: [WidgetId, WidgetId] } | { kind: 'tall'; id: WidgetId; side: WidgetId[] };

/**
 * Turns the visible cards, in order, into rows with no gaps: two half cards share a row; a tall card
 * takes up to two following half cards stacked beside it; anything left alone spans the full width.
 */
export function layoutRows(visible: WidgetId[]): LayoutRow[] {
  const rows: LayoutRow[] = [];
  for (let i = 0; i < visible.length; ) {
    const id = visible[i];
    const size = SIZE[id];
    if (size === 'tall') {
      const side: WidgetId[] = [];
      while (side.length < 2 && i + 1 + side.length < visible.length && SIZE[visible[i + 1 + side.length]] === 'half') side.push(visible[i + 1 + side.length]);
      rows.push(side.length ? { kind: 'tall', id, side } : { kind: 'full', id });
      i += 1 + side.length;
    } else if (size === 'half' && i + 1 < visible.length && SIZE[visible[i + 1]] === 'half') {
      rows.push({ kind: 'pair', ids: [id, visible[i + 1]] });
      i += 2;
    } else {
      rows.push({ kind: 'full', id });
      i += 1;
    }
  }
  return rows;
}
