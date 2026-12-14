import { Car, CreditCard, Gem, GraduationCap, HandCoins, House, Landmark, type LucideIcon, Package, PiggyBank, Receipt, TrendingUp } from 'lucide-react';
import type { NetWorthCategory, NetWorthKind } from './types';

export const NET_WORTH_CATEGORIES: Record<NetWorthCategory, { label: string; icon: LucideIcon; kind: NetWorthKind; example: string }> = {
  CASH: { label: 'Bank & cash', icon: Landmark, kind: 'ASSET', example: 'e.g. HDFC savings account' },
  INVESTMENTS: { label: 'Investments', icon: TrendingUp, kind: 'ASSET', example: 'e.g. Mutual funds and shares' },
  RETIREMENT: { label: 'Retirement (EPF, PPF, NPS)', icon: PiggyBank, kind: 'ASSET', example: 'e.g. EPF balance' },
  PROPERTY: { label: 'Property', icon: House, kind: 'ASSET', example: 'e.g. Flat in Chennai' },
  VEHICLE: { label: 'Vehicle', icon: Car, kind: 'ASSET', example: 'e.g. Honda Activa' },
  GOLD: { label: 'Gold & jewellery', icon: Gem, kind: 'ASSET', example: 'e.g. Gold coins' },
  OTHER_ASSET: { label: 'Something else', icon: Package, kind: 'ASSET', example: 'e.g. Money lent to a friend' },
  HOME_LOAN: { label: 'Home loan', icon: House, kind: 'LIABILITY', example: 'e.g. SBI home loan' },
  VEHICLE_LOAN: { label: 'Vehicle loan', icon: Car, kind: 'LIABILITY', example: 'e.g. Bike loan' },
  PERSONAL_LOAN: { label: 'Personal loan', icon: HandCoins, kind: 'LIABILITY', example: 'e.g. Personal loan' },
  EDUCATION_LOAN: { label: 'Education loan', icon: GraduationCap, kind: 'LIABILITY', example: 'e.g. Student loan' },
  CREDIT_CARD: { label: 'Credit card', icon: CreditCard, kind: 'LIABILITY', example: 'e.g. Unpaid card balance' },
  OTHER_LIABILITY: { label: 'Other debt', icon: Receipt, kind: 'LIABILITY', example: 'e.g. Money borrowed from family' },
};

export const categoriesFor = (kind: NetWorthKind) =>
  (Object.entries(NET_WORTH_CATEGORIES) as [NetWorthCategory, (typeof NET_WORTH_CATEGORIES)[NetWorthCategory]][])
    .filter(([, c]) => c.kind === kind)
    .map(([value, c]) => ({ value, ...c }));

/** Best guess at a loan's category from its EMI commitment name. */
export function loanCategoryFor(name: string): NetWorthCategory {
  const n = name.toLowerCase();
  if (/home|house|flat|housing/.test(n)) return 'HOME_LOAN';
  if (/car|bike|scooter|vehicle|two.?wheeler/.test(n)) return 'VEHICLE_LOAN';
  if (/education|student|study|college/.test(n)) return 'EDUCATION_LOAN';
  if (/card/.test(n)) return 'CREDIT_CARD';
  return 'PERSONAL_LOAN';
}
