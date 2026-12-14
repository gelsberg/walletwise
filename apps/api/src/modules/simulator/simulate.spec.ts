import { Decimal } from '../../common/utils/money';
import { projectSavings, simulateBudget } from './simulate';

const d = (v: number) => new Decimal(v);
const base = {
  income: d(33000),
  plannedExpenses: d(20000),
  plannedSavings: d(5000),
  plannedInvestments: d(2000),
  expensesByCategory: new Map([['shop', { name: 'Shopping', amount: d(3000) }], ['rent', { name: 'Rent', amount: d(8000) }]]),
};

describe('simulateBudget', () => {
  it('applies a salary increase without touching the baseline object', () => {
    const before = JSON.stringify([...base.expensesByCategory.entries()]);
    const r = simulateBudget(base, { salaryChange: '5000' }, []);
    expect(r.baseline.remainingBalance).toBe('6000.00');
    expect(r.scenario.remainingBalance).toBe('11000.00');
    expect(base.income.toString()).toBe('33000');
    expect(JSON.stringify([...base.expensesByCategory.entries()])).toBe(before);
  });

  it('reduces a category and reports the change', () => {
    const r = simulateBudget(base, { categoryChanges: [{ categoryId: 'shop', change: '-2000' }] }, []);
    expect(r.scenario.expenses).toBe('18000.00');
    expect(r.categoryImpacts[0]).toMatchObject({ before: '3000.00', after: '1000.00', change: '-2000.00' });
  });

  it('never lets a category go below zero', () => {
    const r = simulateBudget(base, { categoryChanges: [{ categoryId: 'shop', change: '-9000' }] }, []);
    expect(r.categoryImpacts[0].after).toBe('0.00');
  });

  it('shows goal acceleration from extra monthly savings', () => {
    const r = simulateBudget(base, { extraMonthlySavings: '3000' }, [
      { id: 'g', name: 'Laptop', remaining: d(60000), monthlyContribution: d(3000) },
    ]);
    expect(r.goals[0].monthsBefore).toBe(20);
    expect(r.goals[0].monthsAfter).toBe(10);
    expect(r.scenario.savings).toBe('8000.00');
  });

  it('flags a purchase that the month cannot absorb', () => {
    const r = simulateBudget(base, { oneTimePurchase: { amount: '50000' } }, []);
    expect(r.scenario.health).toBe('AT_RISK');
    expect(r.scenario.remainingBalance).toBe('-44000.00');
    expect(r.insights.join(' ')).toContain('short');
  });
});

describe('projectSavings', () => {
  it('accumulates contributions without returns by default', () => {
    const r = projectSavings({ monthlyAmount: '3000', months: 12, targetAmount: '30000' });
    expect(r.totalContributed).toBe('36000.00');
    expect(r.finalBalance).toBe('36000.00');
    expect(r.illustrativeGrowth).toBe('0.00');
    expect(r.monthsToTarget).toBe(10);
  });

  it('labels assumed growth as illustrative', () => {
    const r = projectSavings({ monthlyAmount: '1000', months: 24, annualReturnPercent: 8 });
    expect(Number(r.illustrativeGrowth)).toBeGreaterThan(0);
    expect(r.disclaimer).toMatch(/never guaranteed/);
  });
});
