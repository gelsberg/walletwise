import { Decimal, sum } from '../../../common/utils/money';
import { summariseAllocations } from './allocation-validator';
import { EngineCommitment, EngineInput, generateBudget } from './budget-engine';

const d = (v: number | string) => new Decimal(v);

let seq = 0;
function commitment(
  name: string,
  categorySlug: string,
  amount: number,
  type = 'OTHER',
  kind: 'FIXED' | 'ESTIMATED' = 'FIXED',
): EngineCommitment {
  seq += 1;
  return {
    id: `c${seq}`,
    name,
    type,
    kind,
    categorySlug,
    categoryId: `cat-${categorySlug}`,
    categoryName: categorySlug,
    monthlyAmount: d(amount),
  };
}

function input(overrides: Partial<EngineInput> = {}): EngineInput {
  return {
    totalIncome: d(33000),
    commitments: [],
    profile: {},
    goals: [],
    emergencyFund: { goalId: null, saved: d(0), goalRemaining: null },
    ...overrides,
  };
}

const total = (r: ReturnType<typeof generateBudget>) => sum(r.allocations.map((a) => a.amount));

describe('Budget engine', () => {
  describe('Test case 1 — salary ₹33,000 with commitments of ₹15,000', () => {
    const result = generateBudget(
      input({
        totalIncome: d(33000),
        commitments: [
          commitment('Hostel rent', 'housing', 5000, 'RENT'),
          commitment('Family support', 'family', 2000, 'FAMILY_SUPPORT'),
          commitment('Bike EMI', 'emi', 6000, 'EMI'),
          commitment('Electricity', 'utilities', 1000, 'UTILITIES'),
          commitment('Mobile + broadband', 'mobile_internet', 1000, 'MOBILE_INTERNET'),
        ],
        profile: {
          livingSituation: 'INDEPENDENT',
          salaryStability: 'STABLE',
          transportMode: 'PUBLIC_TRANSPORT',
          entertainment: 'MODERATE',
          shopping: 'MODERATE',
        },
      }),
    );

    it('reserves every fixed commitment exactly and marks it mandatory', () => {
      const commitments = result.allocations.filter((a) => a.tier === 'commitment');
      expect(sum(commitments.map((a) => a.amount)).toString()).toBe('15000');
      expect(commitments.every((a) => a.isMandatory && a.source === 'COMMITMENT')).toBe(true);
    });

    it('never allocates more than income and reconciles exactly', () => {
      expect(total(result).lessThanOrEqualTo(33000)).toBe(true);
      expect(result.totalAllocated.plus(result.unallocated).toString()).toBe('33000');
      expect(result.status).not.toBe('DEFICIT');
    });

    it('adds essential living costs that are not already covered', () => {
      const slugs = result.allocations.filter((a) => a.tier === 'essential').map((a) => a.categorySlug);
      expect(slugs).toEqual(expect.arrayContaining(['food', 'transport']));
      // utilities and mobile are covered by fixed commitments already
      expect(slugs).not.toContain('utilities');
      expect(slugs).not.toContain('mobile_internet');
    });

    it('suggests emergency savings before investments and keeps a flexible balance', () => {
      const keys = result.allocations.map((a) => a.key);
      expect(keys).toContain('savings:emergency');
      const emergencyIndex = keys.indexOf('savings:emergency');
      const investIndex = keys.indexOf('investment:monthly');
      if (investIndex >= 0) expect(emergencyIndex).toBeLessThan(investIndex);
      expect(result.unallocated.greaterThanOrEqualTo(0)).toBe(true);
    });

    it('rounds engine suggestions down to whole hundreds', () => {
      for (const a of result.allocations.filter((x) => x.source === 'ENGINE')) {
        expect(a.amount.mod(100).isZero()).toBe(true);
      }
    });

    it('is deterministic', () => {
      const again = generateBudget(
        input({
          totalIncome: d(33000),
          commitments: [
            commitment('Hostel rent', 'housing', 5000, 'RENT'),
            commitment('Family support', 'family', 2000, 'FAMILY_SUPPORT'),
            commitment('Bike EMI', 'emi', 6000, 'EMI'),
            commitment('Electricity', 'utilities', 1000, 'UTILITIES'),
            commitment('Mobile + broadband', 'mobile_internet', 1000, 'MOBILE_INTERNET'),
          ],
          profile: result.allocations.length ? {
            livingSituation: 'INDEPENDENT',
            salaryStability: 'STABLE',
            transportMode: 'PUBLIC_TRANSPORT',
            entertainment: 'MODERATE',
            shopping: 'MODERATE',
          } : {},
        }),
      );
      expect(again.allocations.map((a) => [a.key, a.amount.toString()])).toEqual(
        result.allocations.map((a) => [a.key, a.amount.toString()]),
      );
    });
  });

  describe('Test case 2 — salary ₹20,000 with commitments of ₹22,000', () => {
    const result = generateBudget(
      input({
        totalIncome: d(20000),
        commitments: [
          commitment('Flat rent', 'housing', 12000, 'RENT'),
          commitment('Personal loan EMI', 'emi', 8000, 'EMI'),
          commitment('OTT bundle', 'subscriptions', 2000, 'SUBSCRIPTION'),
        ],
      }),
    );

    it('flags a deficit with a critical warning', () => {
      expect(result.status).toBe('DEFICIT');
      const critical = result.warnings.find((w) => w.code === 'COMMITMENTS_EXCEED_INCOME');
      expect(critical?.severity).toBe('critical');
      expect(critical?.message).toContain('₹2,000');
    });

    it('suggests no savings, investments or discretionary spending', () => {
      expect(result.allocations.every((a) => a.isMandatory)).toBe(true);
      expect(result.metrics.savings.isZero()).toBe(true);
      expect(result.metrics.investments.isZero()).toBe(true);
    });

    it('reports a negative unallocated balance (the shortfall) instead of hiding it', () => {
      expect(result.unallocated.isNegative()).toBe(true);
    });

    it('points out commitments that are easier to cut', () => {
      expect(result.warnings.find((w) => w.code === 'REDUCIBLE_COMMITMENTS')?.message).toContain('OTT bundle');
    });

    it('cannot be approved as generated', () => {
      const summary = summariseAllocations(
        20000,
        result.allocations.map((a) => ({ ...a, isSelected: true, suggestedAmount: a.amount })),
      );
      expect(summary.canApprove).toBe(false);
      expect(summary.errors.map((e) => e.code)).toContain('OVER_ALLOCATED');
    });
  });

  it('does not suggest investments while EMIs exceed 40% of income', () => {
    const result = generateBudget(
      input({ totalIncome: d(50000), commitments: [commitment('Car EMI', 'emi', 21000, 'EMI')] }),
    );
    expect(result.allocations.find((a) => a.kind === 'INVESTMENT')).toBeUndefined();
    expect(result.warnings.map((w) => w.code)).toEqual(expect.arrayContaining(['HIGH_EMI_BURDEN', 'INVESTMENT_SKIPPED']));
  });

  it('uses user estimates for essentials instead of defaults', () => {
    const result = generateBudget(
      input({ commitments: [commitment('Groceries', 'food', 4200, 'FOOD', 'ESTIMATED')] }),
    );
    const food = result.allocations.find((a) => a.categorySlug === 'food');
    expect(food?.amount.toString()).toBe('4200');
    expect(food?.source).toBe('COMMITMENT');
  });

  it('funds affordable goals at their full planned pace, by priority', () => {
    const result = generateBudget(
      input({
        totalIncome: d(60000),
        goals: [
          { id: 'g1', name: 'Laptop', type: 'GADGET', priority: 1, remaining: d(60000), monthlyTarget: d(5000), requiredMonthly: null },
          { id: 'g2', name: 'Goa trip', type: 'TRAVEL', priority: 2, remaining: d(90000), monthlyTarget: null, requiredMonthly: d(15000) },
        ],
      }),
    );
    expect(result.allocations.find((a) => a.savingsGoalId === 'g1')?.amount.toString()).toBe('5000');
    expect(result.allocations.find((a) => a.savingsGoalId === 'g2')?.amount.toString()).toBe('15000');
    expect(result.warnings.map((w) => w.code)).not.toContain('GOALS_UNDERFUNDED');
  });

  it('warns when goals need more than the month can give, funding the top priority first', () => {
    const result = generateBudget(
      input({
        totalIncome: d(40000),
        goals: [
          { id: 'g1', name: 'Laptop', type: 'GADGET', priority: 1, remaining: d(60000), monthlyTarget: d(8000), requiredMonthly: null },
          { id: 'g2', name: 'Home', type: 'HOME', priority: 2, remaining: d(2000000), monthlyTarget: null, requiredMonthly: d(50000) },
        ],
      }),
    );
    expect(result.allocations.find((a) => a.savingsGoalId === 'g1')?.amount.toString()).toBe('8000');
    expect(result.warnings.map((w) => w.code)).toContain('GOALS_UNDERFUNDED');
    expect(total(result).lessThanOrEqualTo(40000)).toBe(true);
  });

  it('gives every rupee a job: only rounding is left unallocated', () => {
    for (const income of [18000, 33000, 47500, 120000]) {
      const result = generateBudget(input({ totalIncome: d(income), commitments: [commitment('Rent', 'housing', Math.round(income * 0.25), 'RENT')] }));
      expect(result.unallocated.greaterThanOrEqualTo(0)).toBe(true);
      expect(result.unallocated.lessThan(100 * 3)).toBe(true);
      expect(result.allocations.some((a) => a.label === 'Flexible spending')).toBe(true);
    }
  });

  it('puts spare money into savings once the emergency fund is complete and investing is not possible', () => {
    const result = generateBudget(
      input({
        totalIncome: d(30000),
        commitments: [commitment('Car EMI', 'emi', 13000, 'EMI')],
        emergencyFund: { goalId: 'e1', saved: d(500000), goalRemaining: d(0) },
      }),
    );
    expect(result.allocations.find((a) => a.key === 'investment:monthly')).toBeUndefined();
    expect(result.allocations.find((a) => a.key === 'savings:extra')?.amount.greaterThan(0)).toBe(true);
  });

  it('sizes essentials from recent actual spending when there is history', () => {
    const result = generateBudget(
      input({ history: { food: { average: d(5240), months: 3 }, transport: { average: d(1180), months: 2 } } }),
    );
    const food = result.allocations.find((a) => a.categorySlug === 'food')!;
    expect(food.amount.toString()).toBe('5200');
    expect(food.explanation).toContain('last 3 months');
    expect(result.allocations.find((a) => a.categorySlug === 'transport')!.amount.toString()).toBe('1100');
  });

  it('writes amounts in the user’s currency', () => {
    const result = generateBudget(input({ currency: 'AED', commitments: [commitment('Rent', 'housing', 5000, 'RENT')] }));
    expect(result.allocations[0].explanation).toContain('AED');
    expect(result.allocations[0].explanation).not.toContain('₹');
  });

  it('skips emergency savings once the emergency goal is complete', () => {
    const result = generateBudget(
      input({ emergencyFund: { goalId: 'e1', saved: d(200000), goalRemaining: d(0) } }),
    );
    expect(result.allocations.find((a) => a.key === 'savings:emergency')).toBeUndefined();
    expect(result.warnings.map((w) => w.code)).toContain('EMERGENCY_FUND_COMPLETE');
  });

  it('allocates a larger emergency share for irregular income', () => {
    const stable = generateBudget(input({ profile: { salaryStability: 'STABLE' } }));
    const irregular = generateBudget(input({ profile: { salaryStability: 'IRREGULAR' } }));
    const amount = (r: typeof stable) => r.allocations.find((a) => a.key === 'savings:emergency')!.amount;
    expect(amount(irregular).greaterThan(amount(stable))).toBe(true);
  });

  it('handles zero income without inventing allocations', () => {
    const result = generateBudget(input({ totalIncome: d(0), commitments: [commitment('Rent', 'housing', 5000, 'RENT')] }));
    expect(result.status).toBe('NO_INCOME');
    expect(result.allocations).toHaveLength(1);
  });

  it('never over-allocates across a wide range of incomes', () => {
    for (const income of [5000, 12000, 18000, 25000, 33000, 47500, 80000, 150000, 1000000]) {
      const result = generateBudget(
        input({
          totalIncome: d(income),
          commitments: [commitment('Rent', 'housing', Math.round(income * 0.3), 'RENT')],
          profile: { entertainment: 'HIGH', shopping: 'HIGH', eatsOutOften: true, salaryStability: 'VARIABLE' },
          goals: [{ id: 'g', name: 'Big goal', type: 'HOME', priority: 1, remaining: d(5000000), monthlyTarget: null, requiredMonthly: d(income) }],
        }),
      );
      expect(total(result).lessThanOrEqualTo(income)).toBe(true);
      expect(result.unallocated.greaterThanOrEqualTo(0)).toBe(true);
    }
  });
});

describe('Allocation validator', () => {
  const base = [
    { key: 'rent', label: 'Rent', kind: 'EXPENSE' as const, amount: '5000', suggestedAmount: '5000', isMandatory: true, isSelected: true, source: 'COMMITMENT' as const },
    { key: 'fun', label: 'Entertainment', kind: 'EXPENSE' as const, amount: '1500', isMandatory: false, isSelected: true, source: 'ENGINE' as const },
    { key: 'sip', label: 'Investment', kind: 'INVESTMENT' as const, amount: '3000', isMandatory: false, isSelected: true, source: 'ENGINE' as const },
  ];

  it('Test case 5 — deselecting an optional allocation removes it from totals', () => {
    const summary = summariseAllocations(10000, base.map((a) => (a.key === 'fun' ? { ...a, isSelected: false } : a)));
    expect(summary.totalSelected).toBe('8000.00');
    expect(summary.unallocated).toBe('2000.00');
    expect(summary.canApprove).toBe(true);
  });

  it('Test case 6 — exceeding available income blocks approval', () => {
    const summary = summariseAllocations(9000, base);
    expect(summary.canApprove).toBe(false);
    expect(summary.errors[0].code).toBe('OVER_ALLOCATED');
    expect(summary.unallocated).toBe('-500.00');
  });

  it('requires an explicit reason before a mandatory commitment can be excluded', () => {
    const unchecked = base.map((a) => (a.key === 'rent' ? { ...a, isSelected: false } : a));
    expect(summariseAllocations(10000, unchecked).errors.map((e) => e.code)).toContain('MANDATORY_UNRESOLVED');
    const resolved = unchecked.map((a) => (a.key === 'rent' ? { ...a, exclusionReason: 'Paid in advance last month' } : a));
    expect(summariseAllocations(10000, resolved).canApprove).toBe(true);
  });

  it('warns when a commitment is budgeted below its committed amount', () => {
    const lowered = base.map((a) => (a.key === 'rent' ? { ...a, amount: '4000' } : a));
    expect(summariseAllocations(10000, lowered).warnings.map((w) => w.code)).toContain('BELOW_COMMITMENT');
  });

  it('separates expenses, savings and investments in totals', () => {
    const summary = summariseAllocations(20000, [
      ...base,
      { key: 'em', label: 'Emergency', kind: 'SAVINGS', amount: '2000', isMandatory: false, isSelected: true, source: 'ENGINE' },
    ]);
    expect(summary.expenses).toBe('6500.00');
    expect(summary.savings).toBe('2000.00');
    expect(summary.investments).toBe('3000.00');
  });
});
