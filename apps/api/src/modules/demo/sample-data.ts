import { addMonths, daysInMonth, yearMonthOf, YearMonth } from '../../common/utils/period';
import { PrismaService } from '../../prisma/prisma.service';
import { BudgetService } from '../budget/budget.service';
import { systemCategoryId } from '../categories/system-categories';
import { InvestmentsService } from '../investments/investments.service';
import { NetWorthService } from '../net-worth/net-worth.service';
import { ProfilesService } from '../profiles/profiles.service';
import { SalaryService } from '../salary/salary.service';
import { SavingsGoalsService } from '../savings-goals/savings-goals.service';
import { TransactionsService } from '../transactions/transactions.service';

export interface SampleDataServices {
  prisma: PrismaService;
  profiles: ProfilesService;
  salary: SalaryService;
  budgets: BudgetService;
  transactions: TransactionsService;
  goals: SavingsGoalsService;
  investments: InvestmentsService;
  netWorth: NetWorthService;
}

const date = (ym: YearMonth, day: number) =>
  `${ym.year}-${String(ym.month).padStart(2, '0')}-${String(Math.min(day, daysInMonth(ym.year, ym.month))).padStart(2, '0')}`;

/**
 * Three months of realistic history for a salaried 20-something in Pune: onboarding answers,
 * salary, approved budgets, expenses, goal contributions, investments and a few net worth items.
 * Everything goes through the real services, so the sample obeys the same rules as real data.
 * Used by the development seed and by "try with sample data" accounts.
 */
export async function seedSampleData(s: SampleDataServices, userId: string, today: Date): Promise<void> {
  const current = yearMonthOf(today);
  const months = [addMonths(current, -2), addMonths(current, -1), current];

  await s.profiles.completeOnboarding(userId, {
    currency: 'INR',
    profile: {
      ageRange: 'AGE_22_25',
      employmentStatus: 'SALARIED',
      occupation: 'Software engineer',
      city: 'Pune',
      incomeType: 'SALARY',
      salaryPayDay: 1,
      salaryStability: 'STABLE',
      livingSituation: 'SHARED',
      foodSpending: 'MODERATE',
      eatsOutOften: true,
      entertainment: 'MODERATE',
      shopping: 'MODERATE',
      transportMode: 'PUBLIC_TRANSPORT',
    },
    commitments: [
      { name: 'Shared flat rent', type: 'RENT', amount: '9000' },
      { name: 'Family support', type: 'FAMILY_SUPPORT', amount: '3000' },
      { name: 'Phone EMI', type: 'EMI', amount: '2200', endDate: date(addMonths(current, 8), 5) },
      { name: 'Mobile & broadband', type: 'MOBILE_INTERNET', amount: '800' },
      { name: 'Groceries', type: 'FOOD', kind: 'ESTIMATED', amount: '4500' },
    ],
    goals: [
      { name: 'Emergency fund', type: 'EMERGENCY_FUND', targetAmount: '120000', priority: 1, initialSaved: '18000' },
      { name: 'New laptop', type: 'GADGET', targetAmount: '75000', monthlyTarget: '4000', priority: 2 },
      { name: 'Goa trip', type: 'TRAVEL', targetAmount: '30000', targetDate: date(addMonths(current, 6), 15), priority: 3 },
    ],
  });
  const goalList = await s.prisma.savingsGoal.findMany({ where: { userId } });
  const goalId = (type: string) => goalList.find((g) => g.type === type)!.id;

  const takeHome = ['38000', '38000', '42500'];
  for (const [i, ym] of months.entries()) {
    await s.salary.create(userId, {
      year: ym.year,
      month: ym.month,
      amountBasis: 'GROSS',
      grossAmount: String(Number(takeHome[i]) + 4200),
      deductions: '4200',
      incomeSources: i === 1 ? [{ type: 'FREELANCE', name: 'Website project', amount: '6000' }] : [],
    });
    const plan = await s.budgets.generate(userId, ym.year, ym.month);
    await s.budgets.approve(userId, plan.id);
  }

  const spend: [string, string, number, string, string, 'UPI' | 'CASH' | 'DEBIT_CARD' | 'CREDIT_CARD'][] = [
    ['housing', '9000', 2, 'Rent transfer', 'Landlord', 'UPI'],
    ['family', '3000', 2, 'Sent home', 'Family', 'UPI'],
    ['emi', '2200', 5, 'Phone EMI', 'Bajaj Finserv', 'DEBIT_CARD'],
    ['mobile_internet', '800', 6, 'Airtel broadband + mobile', 'Airtel', 'UPI'],
    ['food', '1850', 4, 'Monthly groceries', 'DMart', 'UPI'],
    ['food', '640', 11, 'Vegetables & fruits', 'Local market', 'CASH'],
    ['food', '1120', 18, 'Groceries top-up', 'BigBasket', 'UPI'],
    ['transport', '600', 3, 'Metro card recharge', 'Pune Metro', 'UPI'],
    ['transport', '420', 15, 'Auto rides', 'Rapido', 'UPI'],
    ['dining', '780', 8, 'Dinner with friends', 'Barbeque Nation', 'CREDIT_CARD'],
    ['dining', '410', 21, 'Food delivery', 'Swiggy', 'UPI'],
    ['entertainment', '700', 13, 'Movie night', 'PVR', 'UPI'],
    ['shopping', '1499', 9, 'Running shoes', 'Decathlon', 'DEBIT_CARD'],
    ['utilities', '650', 12, 'Electricity share', 'MSEDCL', 'UPI'],
    ['subscriptions', '199', 7, 'Music subscription', 'Spotify', 'CREDIT_CARD'],
    ['health', '360', 19, 'Pharmacy', 'Apollo Pharmacy', 'UPI'],
  ];

  for (const [i, ym] of months.entries()) {
    const isCurrent = i === months.length - 1;
    const lastDay = isCurrent ? today.getUTCDate() : daysInMonth(ym.year, ym.month);
    for (const [slug, amount, day, description, merchant, method] of spend) {
      if (day > lastDay) continue;
      // The previous month runs a little over on shopping, to show what an alert looks like.
      const adjusted = i === 1 && slug === 'shopping' ? '3899' : amount;
      await s.transactions.create(userId, {
        amount: adjusted,
        categoryId: systemCategoryId(slug),
        date: date(ym, day),
        description,
        merchant,
        paymentMethod: method,
        isRecurring: slug === 'subscriptions' && i === 0,
      });
    }
    if (!isCurrent || lastDay >= 3) {
      await s.goals.addContribution(userId, goalId('EMERGENCY_FUND'), { amount: i === 1 ? '6000' : '5000', date: date(ym, Math.min(3, lastDay)) });
    }
    if (!isCurrent) {
      await s.goals.addContribution(userId, goalId('GADGET'), { amount: '4000', date: date(ym, 10) });
      await s.investments.create(userId, { instrument: 'MUTUAL_FUND_SIP', name: 'Nifty 50 index fund SIP', amount: '2000', date: date(ym, 5) });
    }
  }

  await s.netWorth.create(userId, { kind: 'ASSET', category: 'CASH', name: 'HDFC savings account', value: '64000' });
  await s.netWorth.create(userId, { kind: 'ASSET', category: 'RETIREMENT', name: 'EPF balance', value: '118000' });
  await s.netWorth.create(userId, { kind: 'ASSET', category: 'INVESTMENTS', name: 'Index fund', value: '4300' });
  await s.netWorth.create(userId, { kind: 'LIABILITY', category: 'PERSONAL_LOAN', name: 'Phone EMI', value: '17600' });
}
