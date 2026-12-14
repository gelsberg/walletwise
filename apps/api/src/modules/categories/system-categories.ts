import { CategoryKind, CommitmentType } from '@prisma/client';

export interface SystemCategoryDef {
  id: string; // fixed ids keep references stable across environments
  slug: string;
  name: string;
  kind: CategoryKind;
  icon: string; // lucide-react icon name (kebab-case)
  color: string;
  isEssential: boolean;
  sortOrder: number;
}

const def = (
  n: number,
  slug: string,
  name: string,
  kind: CategoryKind,
  icon: string,
  color: string,
  isEssential = false,
): SystemCategoryDef => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  slug,
  name,
  kind,
  icon,
  color,
  isEssential,
  sortOrder: n * 10,
});

export const SYSTEM_CATEGORIES: SystemCategoryDef[] = [
  def(1, 'housing', 'Rent / Hostel', 'EXPENSE', 'home', '#0f766e', true),
  def(2, 'food', 'Food & Groceries', 'EXPENSE', 'shopping-basket', '#15803d', true),
  def(3, 'transport', 'Transportation', 'EXPENSE', 'bus', '#1d4ed8', true),
  def(4, 'utilities', 'Bills & Utilities', 'EXPENSE', 'zap', '#a16207', true),
  def(5, 'mobile_internet', 'Mobile & Internet', 'EXPENSE', 'smartphone', '#4338ca', true),
  def(6, 'emi', 'Loans & EMI', 'EXPENSE', 'landmark', '#b91c1c', true),
  def(7, 'family', 'Family Support', 'EXPENSE', 'heart-handshake', '#be185d', true),
  def(8, 'health', 'Health & Insurance', 'EXPENSE', 'heart-pulse', '#dc2626', true),
  def(9, 'education', 'Education', 'EXPENSE', 'graduation-cap', '#7c3aed'),
  def(10, 'subscriptions', 'Subscriptions', 'EXPENSE', 'repeat', '#6d28d9'),
  def(11, 'dining', 'Dining Out', 'EXPENSE', 'utensils', '#ea580c'),
  def(12, 'entertainment', 'Entertainment', 'EXPENSE', 'clapperboard', '#c026d3'),
  def(13, 'shopping', 'Shopping & Personal', 'EXPENSE', 'shopping-bag', '#db2777'),
  def(14, 'travel', 'Travel', 'EXPENSE', 'plane', '#0891b2'),
  def(15, 'gifts', 'Gifts & Donations', 'EXPENSE', 'gift', '#e11d48'),
  def(16, 'other', 'Other Expenses', 'EXPENSE', 'ellipsis', '#64748b'),
  def(17, 'emergency_fund', 'Emergency Savings', 'SAVINGS', 'shield-check', '#047857'),
  def(18, 'goal_savings', 'Goal Savings', 'SAVINGS', 'target', '#0d9488'),
  def(19, 'investments', 'Investments', 'INVESTMENT', 'trending-up', '#2563eb'),
];

export const SYSTEM_CATEGORY_BY_SLUG = new Map(SYSTEM_CATEGORIES.map((c) => [c.slug, c]));

export function systemCategoryId(slug: string): string {
  const found = SYSTEM_CATEGORY_BY_SLUG.get(slug);
  if (!found) throw new Error(`Unknown system category "${slug}"`);
  return found.id;
}

export const COMMITMENT_TYPE_CATEGORY: Record<CommitmentType, string> = {
  RENT: 'housing',
  HOSTEL_FEES: 'housing',
  FOOD: 'food',
  TRANSPORT: 'transport',
  UTILITIES: 'utilities',
  MOBILE_INTERNET: 'mobile_internet',
  EMI: 'emi',
  FAMILY_SUPPORT: 'family',
  SUBSCRIPTION: 'subscriptions',
  INSURANCE: 'health',
  EDUCATION: 'education',
  OTHER: 'other',
};
