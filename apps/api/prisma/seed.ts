/**
 * Development seed: a demo account with three months of realistic history.
 *
 * Data is created through the real application services (budget engine, approvals,
 * transactions, goals) so the seed always obeys the same rules as the app.
 *
 *   Email:    demo@salarywise.dev
 *   Password: Demo@12345
 *
 * Never run against production — it refuses unless NODE_ENV is development/test.
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { addMonths, daysInMonth, todayInZone, yearMonthOf, YearMonth } from '../src/common/utils/period';
import { PasswordService } from '../src/modules/auth/password.service';
import { BudgetService } from '../src/modules/budget/budget.service';
import { systemCategoryId } from '../src/modules/categories/system-categories';
import { InvestmentsService } from '../src/modules/investments/investments.service';
import { ProfilesService } from '../src/modules/profiles/profiles.service';
import { SalaryService } from '../src/modules/salary/salary.service';
import { SavingsGoalsService } from '../src/modules/savings-goals/savings-goals.service';
import { TransactionsService } from '../src/modules/transactions/transactions.service';
import { PrismaService } from '../src/prisma/prisma.service';

const DEMO_EMAIL = 'demo@salarywise.dev';
const DEMO_PASSWORD = 'Demo@12345';

const date = (ym: YearMonth, day: number) =>
  `${ym.year}-${String(ym.month).padStart(2, '0')}-${String(Math.min(day, daysInMonth(ym.year, ym.month))).padStart(2, '0')}`;

async function main() {
  if (!['development', 'test', undefined].includes(process.env.NODE_ENV)) {
    throw new Error('Refusing to seed outside development');
  }
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const prisma = app.get(PrismaService);
  const passwords = app.get(PasswordService);
  const profiles = app.get(ProfilesService);
  const salary = app.get(SalaryService);
  const budgets = app.get(BudgetService);
  const transactions = app.get(TransactionsService);
  const goals = app.get(SavingsGoalsService);
  const investments = app.get(InvestmentsService);

  await prisma.user.deleteMany({ where: { email: DEMO_EMAIL } });
  const user = await prisma.user.create({
    data: {
      email: DEMO_EMAIL,
      name: 'Aarav Mehta',
      passwordHash: await passwords.hash(DEMO_PASSWORD),
      emailVerifiedAt: new Date(),
      profile: { create: {} },
      preference: { create: {} },
    },
  });
  const userId = user.id;

  const today = todayInZone('Asia/Kolkata');
  const current = yearMonthOf(today);
  const months = [addMonths(current, -2), addMonths(current, -1), current];

  await profiles.completeOnboarding(userId, {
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
  const goalList = await prisma.savingsGoal.findMany({ where: { userId } });
  const goalId = (type: string) => goalList.find((g) => g.type === type)!.id;

  const takeHome = ['38000', '38000', '42500'];
  for (const [i, ym] of months.entries()) {
    await salary.create(userId, {
      year: ym.year,
      month: ym.month,
      amountBasis: 'GROSS',
      grossAmount: String(Number(takeHome[i]) + 4200),
      deductions: '4200',
      incomeSources: i === 1 ? [{ type: 'FREELANCE', name: 'Website project', amount: '6000' }] : [],
    });
    const plan = await budgets.generate(userId, ym.year, ym.month);
    await budgets.approve(userId, plan.id);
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
      // Make the previous month a little over on shopping to show an alert-worthy month.
      const adjusted = i === 1 && slug === 'shopping' ? '3899' : amount;
      await transactions.create(userId, {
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
      await goals.addContribution(userId, goalId('EMERGENCY_FUND'), { amount: i === 1 ? '6000' : '5000', date: date(ym, Math.min(3, lastDay)) });
    }
    if (!isCurrent) {
      await goals.addContribution(userId, goalId('GADGET'), { amount: '4000', date: date(ym, 10) });
      await investments.create(userId, { instrument: 'MUTUAL_FUND_SIP', name: 'Nifty 50 index fund SIP', amount: '2000', date: date(ym, 5) });
    }
  }

  await app.close();
  console.log(`Seeded demo account: ${DEMO_EMAIL} / ${DEMO_PASSWORD} (${months.length} months of data)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
