/** Response shapes of the Walletwise API. Money is always a decimal string, e.g. "33000.00". */
export type Money = string;
export type Kind = 'EXPENSE' | 'SAVINGS' | 'INVESTMENT';

export interface User {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  onboardingCompleted: boolean;
  /** A "try with sample data" account, deleted at demoExpiresAt (or on sign-out). */
  isDemo?: boolean;
  demoExpiresAt?: string | null;
  /** False for accounts that have only signed in with Google. */
  hasPassword?: boolean;
  googleLinked?: boolean;
  createdAt: string;
  preferences: { currency: string; locale: string; timezone: string; yearBasis: 'CALENDAR' | 'INDIAN_FY' };
}

export type FeedbackArea = 'BUDGET' | 'EXPENSES' | 'GOALS_INVESTMENTS' | 'REPORTS' | 'ASSISTANT' | 'DESIGN' | 'OTHER';

export interface AuthResult {
  user: User;
  csrfToken: string;
}

export interface Category {
  id: string;
  userId: string | null;
  slug: string;
  name: string;
  kind: Kind;
  icon: string;
  color: string;
  isEssential: boolean;
}

export interface CategoryRef {
  id: string;
  name: string;
  icon: string;
  color?: string;
  slug?: string;
}

export interface Profile {
  ageRange: string | null;
  /** YYYY-MM-DD */
  dateOfBirth: string | null;
  employmentStatus: string | null;
  occupation: string | null;
  country: string;
  stateCode: string | null;
  /** Display name of stateCode, set by the server. */
  state: string | null;
  city: string | null;
  /** E.164 */
  phone: string | null;
  incomeType: string | null;
  salaryPayDay: number | null;
  salaryStability: string | null;
  livingSituation: string | null;
  foodSpending: string | null;
  eatsOutOften: boolean | null;
  entertainment: string | null;
  shopping: string | null;
  transportMode: string | null;
}

export interface Preferences {
  currency: string;
  yearBasis: 'CALENDAR' | 'INDIAN_FY';
  aiEnabled: boolean;
  aiIncludeDescriptions: boolean;
  aiStoreConversations: boolean;
  notifyBudgetThreshold: boolean;
  budgetThresholdPercent: number;
  /** Percentages (50–99) that each trigger one category alert per month. */
  budgetAlertLevels: number[];
  notifyOverspending: boolean;
  notifyGoalReminders: boolean;
  notifyRecurringDue: boolean;
  notifyMonthEndReview: boolean;
  notifyMissingBudget: boolean;
  notifyUnusualSpending: boolean;
  emailNotifications: boolean;
  dashboardOrder: string[];
  dashboardHidden: string[];
}

export interface IncomeSource {
  id?: string;
  type: string;
  name: string;
  amount: Money;
  isRecurring: boolean;
}

export interface SalaryRecord {
  id: string;
  year: number;
  month: number;
  label: string;
  currency: string;
  amountBasis: 'GROSS' | 'TAKE_HOME';
  grossAmount: Money | null;
  deductions: Money | null;
  takeHomeAmount: Money;
  additionalIncome: Money;
  totalIncome: Money;
  payDate: string | null;
  notes: string | null;
  incomeSources: IncomeSource[];
  changeFromPreviousMonth: { amount: Money; percent: number; previousTotal: Money } | null;
}

export interface SalarySummary {
  basis: string;
  label: string;
  months: { year: number; month: number; label: string; recorded: boolean; takeHome: Money | null; additional: Money | null; total: Money | null }[];
  monthsRecorded: number;
  annualTotal: Money;
  annualTakeHome: Money;
  annualAdditional: Money;
  averageMonthly: Money;
}

export interface Commitment {
  id: string;
  name: string;
  type: string;
  kind: 'FIXED' | 'ESTIMATED';
  amount: Money;
  monthlyAmount: Money;
  frequency: string;
  dueDay: number | null;
  startDate: string | null;
  endDate: string | null;
  notes: string | null;
  archived: boolean;
  category: CategoryRef;
}

export interface CommitmentList {
  items: Commitment[];
  totals: { monthlyFixed: Money; monthlyEstimated: Money; monthlyTotal: Money };
}

export interface Issue {
  code: string;
  message: string;
  allocationKey?: string;
}

export interface AllocationSummary {
  totalIncome: Money;
  totalSelected: Money;
  unallocated: Money;
  expenses: Money;
  savings: Money;
  investments: Money;
  allocatedPercent: number;
  selectedCount: number;
  errors: Issue[];
  warnings: Issue[];
  canApprove: boolean;
}

export interface Allocation {
  id: string;
  label: string;
  kind: Kind;
  amount: Money;
  suggestedAmount: Money | null;
  isMandatory: boolean;
  isSelected: boolean;
  exclusionReason: string | null;
  source: 'COMMITMENT' | 'ENGINE' | 'USER';
  explanation: string | null;
  savingsGoalId: string | null;
  category: CategoryRef & { kind: Kind; slug: string; color: string };
}

export interface EngineWarning {
  code: string;
  severity: 'info' | 'warning' | 'critical';
  message: string;
}

export interface BudgetVersion {
  id: string;
  versionNumber: number;
  status: 'DRAFT' | 'APPROVED' | 'SUPERSEDED' | 'DISCARDED';
  basedOnVersion: number | null;
  totalIncome: Money;
  totalAllocated: Money;
  unallocated: Money;
  engineVersion: string;
  engineStatus: 'HEALTHY' | 'TIGHT' | 'DEFICIT' | 'NO_INCOME' | null;
  engineMetrics: Record<string, unknown> | null;
  warnings: EngineWarning[];
  note: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  summary: AllocationSummary;
  allocations: Allocation[];
}

export interface BudgetPlan {
  id: string;
  year: number;
  month: number;
  label: string;
  currency: string;
  status: 'DRAFT' | 'APPROVED';
  approvedVersion: BudgetVersion | null;
  draftVersion: BudgetVersion | null;
  versions: {
    id: string;
    versionNumber: number;
    status: BudgetVersion['status'];
    basedOnVersion: number | null;
    totalIncome: Money;
    totalAllocated: Money;
    unallocated: Money;
    note: string | null;
    approvedAt: string | null;
    createdAt: string;
  }[];
}

export interface BudgetListItem {
  id: string;
  year: number;
  month: number;
  label: string;
  status: 'DRAFT' | 'APPROVED';
  hasDraft: boolean;
  versionCount: number;
  approvedVersionNumber: number | null;
  approvedAt: string | null;
  totalIncome: Money | null;
  totalAllocated: Money | null;
  unallocated: Money | null;
}

export interface Transaction {
  id: string;
  type: 'EXPENSE' | 'REFUND';
  source: 'MANUAL' | 'CSV_IMPORT' | 'RECURRING';
  amount: Money;
  date: string;
  description: string;
  merchant: string | null;
  paymentMethod: string;
  isRecurring: boolean;
  category: CategoryRef;
}

export interface TransactionList {
  items: Transaction[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  totals: { expenses: Money; refunds: Money; net: Money };
}

export interface RecurringItem {
  id: string;
  description: string;
  amount: Money;
  paymentMethod: string;
  frequency: string;
  nextDueDate: string;
  active: boolean;
  category: CategoryRef;
}

export interface ImportResult {
  dryRun: boolean;
  totalRows: number;
  importable: number;
  imported: number;
  duplicates: { line: number; description: string }[];
  skipped: { line: number; reason: string }[];
  errors: { line: number; reason: string }[];
  totalAmount: Money;
  preview: { date: string; description: string; amount: Money; category?: string; paymentMethod: string }[];
}

export interface Goal {
  id: string;
  name: string;
  type: string;
  status: 'ACTIVE' | 'COMPLETED' | 'ARCHIVED';
  priority: number;
  targetAmount: Money;
  savedAmount: Money;
  remainingAmount: Money;
  progressPercent: number;
  targetReached: boolean;
  targetDate: string | null;
  monthlyTarget: Money | null;
  requiredMonthly: Money | null;
  monthlyContributionTarget: Money | null;
  recentMonthlyAverage: Money;
  monthsRemainingToTarget: number | null;
  estimatedCompletion: { date: string; basis: 'monthly_target' | 'recent_average'; months: number } | null;
  onTrack: boolean | null;
  contributionCount: number;
  completedAt: string | null;
  notes: string | null;
}

export interface GoalDetail extends Goal {
  contributions: { id: string; type: 'CONTRIBUTION' | 'WITHDRAWAL' | 'OPENING_BALANCE'; amount: Money; date: string; note: string | null }[];
}

export interface Investment {
  id: string;
  instrument: string;
  name: string;
  amount: Money;
  date: string;
  note: string | null;
}

export interface CategoryRow {
  categoryId: string;
  name: string;
  slug: string;
  icon: string;
  color: string;
  planned: Money;
  actual: Money;
  remaining: Money;
  percentUsed: number | null;
  status: 'ok' | 'warning' | 'over' | 'unplanned' | 'unused';
  transactionCount: number;
}

export interface Health {
  status: 'HEALTHY' | 'WATCH' | 'AT_RISK' | 'NO_BUDGET';
  score: number | null;
  label: string;
  reasons: string[];
}

export interface MonthSnapshot {
  year: number;
  month: number;
  label: string;
  currency: string;
  elapsedFraction: number;
  income: { recorded: boolean; salaryRecordId: string | null; takeHome: Money; additional: Money; total: Money };
  budget: {
    status: 'APPROVED' | 'DRAFT' | 'NONE';
    planId: string | null;
    approvedVersionId: string | null;
    approvedVersionNumber: number | null;
    approvedAt: string | null;
    hasDraft: boolean;
    totalIncomeAtApproval: Money | null;
    unallocated: Money | null;
  };
  totals: {
    plannedTotal: Money;
    plannedExpenses: Money;
    actualExpenses: Money;
    remainingExpenseBudget: Money;
    plannedSavings: Money;
    actualSavings: Money;
    plannedInvestments: Money;
    actualInvestments: Money;
    leftInAccount: Money;
    savingsRatePercent: number;
    transactionCount: number;
  };
  categories: CategoryRow[];
  savings: { key: string; label: string; goalId: string | null; planned: Money; actual: Money; remaining: Money }[];
  investments: { id: string; name: string; instrument: string; amount: Money }[];
  health: Health;
}

export interface MonthSeriesRow {
  year: number;
  month: number;
  label: string;
  incomeRecorded: boolean;
  income: Money;
  budgetStatus: 'APPROVED' | 'DRAFT' | 'NONE';
  plannedExpenses: Money;
  actualExpenses: Money;
  plannedSavings: Money;
  actualSavings: Money;
  plannedInvestments: Money;
  actualInvestments: Money;
  leftInAccount: Money;
}

export interface AnnualPortfolio {
  year: number;
  basis: string;
  label: string;
  months: MonthSeriesRow[];
  totals: Record<string, Money> & { savingsRatePercent: number };
  monthsWithBudget: number;
}

export interface CategoryBreakdownItem {
  categoryId: string;
  name: string;
  icon: string;
  color: string;
  actual: Money;
  planned: Money;
  difference: Money;
  sharePercent: number;
  transactionCount: number;
}

export interface Dashboard {
  period: { year: number; month: number; label: string };
  isNewUser: boolean;
  snapshot: MonthSnapshot;
  trend: MonthSeriesRow[];
  categories: CategoryBreakdownItem[];
  goals: Goal[];
  goalTotals: { target: Money; saved: Money; activeCount: number };
  recentTransactions: (Pick<Transaction, 'id' | 'description' | 'amount' | 'type' | 'date' | 'paymentMethod'> & { category: CategoryRef })[];
  /** Plain-language observations from the user's own data (server-generated). */
  insights: { id: string; tone: 'good' | 'warning' | 'info'; text: string; link?: string }[];
  /** Recurring payments and fixed commitments due in the next 14 days (current month only). */
  upcoming: { id: string; name: string; amount: number; amountText: string; dueDate: string; source: 'recurring' | 'commitment' }[];
  /** Net worth from the user's own estimates (Phase 4; optional so an older API still renders). */
  netWorth?: NetWorthSummary;
  /** The user's saved card order and hidden cards. */
  layout?: { order: string[]; hidden: string[] };
  /** A look back at the previous month, during the first week of a month. */
  lastMonth: null | {
    label: string;
    year: number;
    month: number;
    income: Money;
    spent: Money;
    planned: Money;
    saved: Money;
    savingsRatePercent: number;
    healthLabel: string;
    overCategories: string[];
  };
}

export interface PeriodSummary {
  label: string;
  months: number;
  totals: {
    income: Money;
    expenses: Money;
    plannedExpenses: Money;
    savings: Money;
    investments: Money;
    leftInAccount: Money;
    savingsRatePercent: number;
    averageMonthlyExpenses: Money;
    monthsWithData: number;
  };
  comparison: {
    previousLabel: string;
    income: { amount: Money; percent: number } | null;
    expenses: { amount: Money; percent: number } | null;
    savings: { amount: Money; percent: number } | null;
    investments: { amount: Money; percent: number } | null;
  };
}

export interface Notification {
  id: string;
  type: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface AssistantMessage {
  id?: string;
  role: 'USER' | 'ASSISTANT';
  content: string;
  toolsUsed: string[];
  mode?: 'ai' | 'basic';
  createdAt: string;
}

export interface Conversation {
  id: string;
  title: string;
  updatedAt: string;
  _count?: { messages: number };
}

export interface SimulationResult {
  period: { year: number; month: number; label: string };
  baselineSource: 'approved' | 'draft' | 'suggested';
  categories: { categoryId: string; name: string; amount: Money }[];
  baseline: SimFigures;
  scenario: SimFigures;
  delta: { income: Money; expenses: Money; savings: Money; remainingBalance: Money };
  categoryImpacts: { categoryId: string; name: string; before: Money; after: Money; change: Money }[];
  goals: { goalId: string; name: string; remaining: Money; monthlyBefore: Money; monthlyAfter: Money; monthsBefore: number | null; monthsAfter: number | null }[];
  insights: string[];
  note: string;
}

export interface SimFigures {
  income: Money;
  expenses: Money;
  savings: Money;
  investments: Money;
  oneTimePurchase: Money;
  remainingBalance: Money;
  savingsRatePercent: number;
  health: 'HEALTHY' | 'WATCH' | 'AT_RISK';
}

export interface SavingsProjection {
  goalName: string | null;
  targetAmount: Money | null;
  months: number;
  totalContributed: Money;
  finalBalance: Money;
  illustrativeGrowth: Money;
  monthsToTarget: number | null;
  points: { month: number; contributed: Money; balance: Money }[];
  disclaimer: string;
}

export interface MonthlyReport {
  period: { year: number; month: number; label: string };
  income: MonthSnapshot['income'];
  budget: MonthSnapshot['budget'];
  totals: MonthSnapshot['totals'];
  categories: CategoryRow[];
  savings: MonthSnapshot['savings'];
  deviations: { category: string; planned: Money; actual: Money; deviation: Money; status: string }[];
  goals: { name: string; status: string; target: Money; saved: Money; progressPercent: number }[];
  health: Health;
  engineWarnings: string[];
  insights: string[];
}

export interface YearlyReport {
  period: { year: number; basis: string; label: string };
  months: MonthSeriesRow[];
  totals: AnnualPortfolio['totals'];
  monthsWithBudget: number;
  categories: CategoryBreakdownItem[];
  goals: MonthlyReport['goals'];
  insights: string[];
}

export type NetWorthKind = 'ASSET' | 'LIABILITY';
export type NetWorthCategory =
  | 'CASH'
  | 'INVESTMENTS'
  | 'RETIREMENT'
  | 'PROPERTY'
  | 'VEHICLE'
  | 'GOLD'
  | 'OTHER_ASSET'
  | 'HOME_LOAN'
  | 'VEHICLE_LOAN'
  | 'PERSONAL_LOAN'
  | 'EDUCATION_LOAN'
  | 'CREDIT_CARD'
  | 'OTHER_LIABILITY';

export interface NetWorthItem {
  id: string;
  kind: NetWorthKind;
  category: NetWorthCategory;
  name: string;
  value: Money;
  currency: string;
  valuedOn: string;
  /** Value not updated for more than 90 days. */
  stale: boolean;
  note: string | null;
}

export interface NetWorthTotals {
  assets: Money;
  liabilities: Money;
  netWorth: Money;
}

export interface NetWorthChange {
  amount: number;
  since: string;
}

export interface NetWorthOverview {
  currency: string;
  totals: NetWorthTotals;
  change: NetWorthChange | null;
  history: { year: number; month: number; label: string; assets: number; liabilities: number; netWorth: number }[];
  items: NetWorthItem[];
  /** Starting points from the user's records. */
  fromRecords: null | { goalSavings: Money | null; investmentContributions: Money | null; loans: { name: string; monthlyPayment: Money }[] };
}

export interface NetWorthSummary extends NetWorthTotals {
  hasItems: boolean;
  change: NetWorthChange | null;
  staleCount: number;
}
