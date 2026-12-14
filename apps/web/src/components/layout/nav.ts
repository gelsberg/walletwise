import {
  Bell,
  Bot,
  ChartPie,
  FileText,
  FlaskConical,
  Landmark,
  LayoutDashboard,
  type LucideIcon,
  Receipt,
  Repeat,
  Scale,
  Settings,
  Target,
  TrendingUp,
  Wallet,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

export const NAV_SECTIONS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Overview',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/budget', label: 'Budget planner', icon: Wallet },
      { to: '/portfolio', label: 'My Portfolio', icon: ChartPie },
      { to: '/transactions', label: 'Expenses', icon: Receipt },
    ],
  },
  {
    title: 'Money',
    items: [
      { to: '/salary', label: 'Salary', icon: Landmark },
      { to: '/commitments', label: 'Commitments', icon: Repeat },
      { to: '/goals', label: 'Savings goals', icon: Target },
      { to: '/investments', label: 'Investments', icon: TrendingUp },
      { to: '/net-worth', label: 'Net worth', icon: Scale },
    ],
  },
  {
    title: 'Insights',
    items: [
      { to: '/assistant', label: 'Walletwise AI', icon: Bot },
      { to: '/simulator', label: 'What-if simulator', icon: FlaskConical },
      { to: '/reports', label: 'Reports', icon: FileText },
    ],
  },
];

export const SECONDARY_NAV: NavItem[] = [{ to: '/notifications', label: 'Notifications', icon: Bell }];

/** Settings lives in the top bar (next to notifications), not in the sidebar. */
export const SETTINGS_NAV: NavItem = { to: '/settings', label: 'Settings', icon: Settings };
