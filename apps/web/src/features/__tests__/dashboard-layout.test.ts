import { describe, expect, it } from 'vitest';
import { layoutRows, resolveOrder, WIDGETS } from '../dashboard/dashboard-layout';

describe('dashboard layout', () => {
  it('uses the default order when nothing is saved', () => {
    expect(resolveOrder([])).toEqual(WIDGETS.map((w) => w.id));
  });

  it('keeps the saved order, drops unknown ids and slots in cards it does not mention', () => {
    // Saved before "netWorth" existed: it goes back after its default neighbour, cashflow.
    expect(resolveOrder(['recent', 'cashflow', 'bogus', 'insights', 'upcoming', 'categories', 'goals'])).toEqual([
      'recent',
      'cashflow',
      'netWorth',
      'insights',
      'upcoming',
      'categories',
      'goals',
    ]);
  });

  it('builds the default rows: pair, tall with two beside it, then the rest full width', () => {
    expect(layoutRows(resolveOrder([]))).toEqual([
      { kind: 'pair', ids: ['insights', 'upcoming'] },
      { kind: 'tall', id: 'categories', side: ['goals', 'cashflow'] },
      { kind: 'full', id: 'netWorth' },
      { kind: 'full', id: 'recent' },
    ]);
  });

  it('never leaves a gap: a lone half card or a tall card with nothing beside it spans the row', () => {
    expect(layoutRows(['goals', 'recent', 'categories'])).toEqual([
      { kind: 'full', id: 'goals' },
      { kind: 'full', id: 'recent' },
      { kind: 'full', id: 'categories' },
    ]);
    expect(layoutRows(['categories', 'netWorth', 'recent', 'insights'])).toEqual([
      { kind: 'tall', id: 'categories', side: ['netWorth'] },
      { kind: 'full', id: 'recent' },
      { kind: 'full', id: 'insights' },
    ]);
  });
});
