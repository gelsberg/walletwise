import { Decimal, money, MoneyInput, percent, sum } from '../../../common/utils/money';

export interface AllocationForValidation {
  key: string; // allocation id or client key
  label: string;
  kind: 'EXPENSE' | 'SAVINGS' | 'INVESTMENT';
  amount: MoneyInput;
  suggestedAmount?: MoneyInput;
  isMandatory: boolean;
  isSelected: boolean;
  exclusionReason?: string | null;
  source: 'COMMITMENT' | 'ENGINE' | 'USER';
}

export interface ValidationIssue {
  code: string;
  message: string;
  allocationKey?: string;
}

export interface AllocationSummary {
  totalIncome: string;
  totalSelected: string;
  unallocated: string;
  expenses: string;
  savings: string;
  investments: string;
  allocatedPercent: number;
  selectedCount: number;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  canApprove: boolean;
}

const fmt = (d: Decimal) => `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(d.toNumber())}`;

/**
 * Validates a set of allocations against available income. Used for live previews,
 * draft saves (errors reported, not blocking) and approval (errors block).
 */
export function summariseAllocations(totalIncome: MoneyInput, allocations: AllocationForValidation[]): AllocationSummary {
  const income = money(totalIncome);
  const selected = allocations.filter((a) => a.isSelected);
  const total = sum(selected.map((a) => a.amount));
  const byKind = (kind: AllocationForValidation['kind']) => sum(selected.filter((a) => a.kind === kind).map((a) => a.amount));
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  if (income.lessThanOrEqualTo(0)) {
    errors.push({ code: 'NO_INCOME', message: 'No income is recorded for this month.' });
  }
  if (total.greaterThan(income)) {
    errors.push({
      code: 'OVER_ALLOCATED',
      message: `Selected allocations (${fmt(total)}) exceed available income (${fmt(income)}) by ${fmt(total.minus(income))}.`,
    });
  }

  for (const a of allocations) {
    if (a.isMandatory && !a.isSelected && !a.exclusionReason?.trim()) {
      errors.push({
        code: 'MANDATORY_UNRESOLVED',
        allocationKey: a.key,
        message: `"${a.label}" is a mandatory commitment. Keep it selected, or give a reason for excluding it this month.`,
      });
    }
    if (a.isMandatory && a.isSelected && a.source === 'COMMITMENT' && a.suggestedAmount !== undefined && a.suggestedAmount !== null) {
      const suggested = money(a.suggestedAmount);
      if (money(a.amount).lessThan(suggested)) {
        warnings.push({
          code: 'BELOW_COMMITMENT',
          allocationKey: a.key,
          message: `"${a.label}" is set below your committed ${fmt(suggested)}. Make sure this obligation is covered.`,
        });
      }
    }
    if (a.isSelected && money(a.amount).isZero()) {
      warnings.push({ code: 'ZERO_AMOUNT', allocationKey: a.key, message: `"${a.label}" is selected with an amount of ₹0.` });
    }
  }

  const labels = new Map<string, number>();
  for (const a of selected) labels.set(a.label.trim().toLowerCase(), (labels.get(a.label.trim().toLowerCase()) ?? 0) + 1);
  for (const [label, count] of labels) {
    if (count > 1) warnings.push({ code: 'DUPLICATE_LABEL', message: `More than one allocation is named "${label}".` });
  }

  return {
    totalIncome: income.toFixed(2),
    totalSelected: total.toFixed(2),
    unallocated: income.minus(total).toFixed(2),
    expenses: byKind('EXPENSE').toFixed(2),
    savings: byKind('SAVINGS').toFixed(2),
    investments: byKind('INVESTMENT').toFixed(2),
    allocatedPercent: percent(total, income),
    selectedCount: selected.length,
    errors,
    warnings,
    canApprove: errors.length === 0 && selected.length > 0,
  };
}
