/**
 * Development seed: a demo account with three months of realistic history (see src/modules/demo/sample-data.ts).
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
import { todayInZone } from '../src/common/utils/period';
import { seedSampleData } from '../src/modules/demo/sample-data';
import { PasswordService } from '../src/modules/auth/password.service';
import { BudgetService } from '../src/modules/budget/budget.service';
import { InvestmentsService } from '../src/modules/investments/investments.service';
import { NetWorthService } from '../src/modules/net-worth/net-worth.service';
import { ProfilesService } from '../src/modules/profiles/profiles.service';
import { SalaryService } from '../src/modules/salary/salary.service';
import { SavingsGoalsService } from '../src/modules/savings-goals/savings-goals.service';
import { TransactionsService } from '../src/modules/transactions/transactions.service';
import { PrismaService } from '../src/prisma/prisma.service';

const DEMO_EMAIL = 'demo@salarywise.dev';
const DEMO_PASSWORD = 'Demo@12345';

async function main() {
  if (!['development', 'test', undefined].includes(process.env.NODE_ENV)) {
    throw new Error('Refusing to seed outside development');
  }
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const prisma = app.get(PrismaService);
  const passwords = app.get(PasswordService);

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

  await seedSampleData(
    {
      prisma,
      profiles: app.get(ProfilesService),
      salary: app.get(SalaryService),
      budgets: app.get(BudgetService),
      transactions: app.get(TransactionsService),
      goals: app.get(SavingsGoalsService),
      investments: app.get(InvestmentsService),
      netWorth: app.get(NetWorthService),
    },
    user.id,
    todayInZone('Asia/Kolkata'),
  );

  await app.close();
  console.log(`Seeded demo account: ${DEMO_EMAIL} / ${DEMO_PASSWORD} (3 months of data)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
