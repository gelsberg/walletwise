import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { Client, createApp, dateIn, now, prev, registerClient, today } from './helpers';

const HOUSING = '00000000-0000-4000-8000-000000000001';
const FOOD = '00000000-0000-4000-8000-000000000002';
const SHOPPING = '00000000-0000-4000-8000-000000000013';
const ENTERTAINMENT = '00000000-0000-4000-8000-000000000012';
const OTHER = '00000000-0000-4000-8000-000000000016';

const n = (v: string) => Number(v);

async function onboard(c: Client, takeHome: string, commitments: { name: string; type: string; amount: string }[]) {
  const res = await c
    .post('/onboarding', {
      name: 'Asha Rao',
      currency: 'INR',
      profile: {
        employmentStatus: 'SALARIED',
        livingSituation: 'INDEPENDENT',
        salaryStability: 'STABLE',
        transportMode: 'PUBLIC_TRANSPORT',
        entertainment: 'MODERATE',
        shopping: 'MODERATE',
        city: 'Pune',
      },
      salary: { year: now.year, month: now.month, amountBasis: 'TAKE_HOME', takeHomeAmount: takeHome },
      commitments,
      goals: [{ name: 'Emergency fund', type: 'EMERGENCY_FUND', targetAmount: '50000' }],
    })
    .expect(200);
  return res.body;
}

async function generate(c: Client, ym = now) {
  return (await c.post('/budgets/generate', { year: ym.year, month: ym.month }).expect(200)).body;
}

function editable(version: { allocations: Array<Record<string, any>> }) {
  return version.allocations.map((a) => ({
    id: a.id,
    categoryId: a.category.id,
    label: a.label,
    kind: a.kind,
    amount: a.amount,
    isSelected: a.isSelected,
    exclusionReason: a.exclusionReason,
    savingsGoalId: a.savingsGoalId,
  }));
}

describe('Walletwise financial flows (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
  });
  afterAll(() => app.close());

  describe('Onboarding and Test case 1 — ₹33,000 salary, ₹15,000 commitments', () => {
    let c: Client;
    let plan: any;

    beforeAll(async () => {
      c = await registerClient(app);
      const status = await onboard(c, '33000', [
        { name: 'Room rent', type: 'RENT', amount: '9000' },
        { name: 'Family support', type: 'FAMILY_SUPPORT', amount: '3000' },
        { name: 'Phone EMI', type: 'EMI', amount: '2500' },
        { name: 'Netflix', type: 'SUBSCRIPTION', amount: '500' },
      ]);
      expect(status).toMatchObject({ completed: true, hasSalary: true, commitmentCount: 4, goalCount: 1 });
      plan = await generate(c);
    });

    it('stores onboarding answers atomically', async () => {
      const me = await c.get('/auth/me').expect(200);
      expect(me.body.user.onboardingCompleted).toBe(true);
      const profile = await c.get('/profile').expect(200);
      expect(profile.body.city).toBe('Pune');
      const commitments = await c.get('/commitments').expect(200);
      expect(commitments.body.totals.monthlyFixed).toBe('15000.00');
    });

    it('generates a draft whose commitments are mandatory and exact', () => {
      const draft = plan.draftVersion;
      expect(plan.status).toBe('DRAFT');
      expect(draft.totalIncome).toBe('33000.00');
      const mandatory = draft.allocations.filter((a: any) => a.source === 'COMMITMENT');
      expect(mandatory.reduce((s: number, a: any) => s + n(a.amount), 0)).toBe(15000);
      expect(mandatory.every((a: any) => a.isMandatory)).toBe(true);
    });

    it('reconciles: allocated + unallocated = income, and fits within income', () => {
      const draft = plan.draftVersion;
      expect(n(draft.totalAllocated) + n(draft.unallocated)).toBe(33000);
      expect(n(draft.totalAllocated)).toBeLessThanOrEqual(33000);
      expect(draft.summary.canApprove).toBe(true);
      expect(draft.allocations.find((a: any) => a.kind === 'SAVINGS')?.savingsGoalId).toBeTruthy();
    });

    it('Test case 5 — deselecting an optional allocation lowers the total', async () => {
      const allocations = editable(plan.draftVersion);
      const optional = allocations.find((a) => a.categoryId === ENTERTAINMENT)!;
      optional.isSelected = false;
      const preview = await c.post(`/budgets/${plan.id}/preview`, { allocations }).expect(200);
      expect(n(preview.body.totalSelected)).toBe(n(plan.draftVersion.totalAllocated) - n(optional.amount));
      const saved = await c.patch(`/budgets/${plan.id}`, { allocations }).expect(200);
      expect(saved.body.draftVersion.allocations.find((a: any) => a.id === optional.id).isSelected).toBe(false);
      plan = saved.body;
    });

    it('Test case 6 — over-allocating blocks approval', async () => {
      const allocations = editable(plan.draftVersion);
      allocations.push({ id: undefined, categoryId: OTHER, label: 'Big splurge', kind: 'EXPENSE', amount: '30000', isSelected: true, exclusionReason: null, savingsGoalId: null });
      const saved = await c.patch(`/budgets/${plan.id}`, { allocations }).expect(200);
      expect(saved.body.draftVersion.summary.canApprove).toBe(false);
      const res = await c.post(`/budgets/${plan.id}/approve`).expect(422);
      expect(res.body.details.errors[0].code).toBe('OVER_ALLOCATED');
      // Remove the custom line (allowed: it is optional) and approve.
      const fixed = editable(saved.body.draftVersion).filter((a) => a.label !== 'Big splurge');
      plan = (await c.patch(`/budgets/${plan.id}`, { allocations: fixed }).expect(200)).body;
    });

    it('mandatory commitments cannot be silently removed', async () => {
      const allocations = editable(plan.draftVersion).filter((a) => a.categoryId !== HOUSING);
      await c.patch(`/budgets/${plan.id}`, { allocations }).expect(400);
    });

    it('approves the budget and preserves it as history', async () => {
      const approved = await c.post(`/budgets/${plan.id}/approve`).expect(200);
      expect(approved.body.status).toBe('APPROVED');
      expect(approved.body.approvedVersion.versionNumber).toBe(1);
      expect(approved.body.draftVersion).toBeNull();
      plan = approved.body;
    });

    it('Test case 4 — an approved budget is edited only through a new revision', async () => {
      await c.patch(`/budgets/${plan.id}`, { allocations: editable(plan.approvedVersion) }).expect(409);
      const original = await prisma.budgetAllocation.findMany({ where: { versionId: plan.approvedVersion.id }, orderBy: { sortOrder: 'asc' } });

      const revision = await c.post(`/budgets/${plan.id}/revisions`).expect(201);
      expect(revision.body.draftVersion.versionNumber).toBe(2);
      expect(revision.body.draftVersion.basedOnVersion).toBe(1);
      const allocations = editable(revision.body.draftVersion);
      const food = allocations.find((a) => a.categoryId === FOOD)!;
      food.amount = String(n(food.amount) + 500);
      await c.patch(`/budgets/${plan.id}`, { allocations }).expect(200);
      const v2 = await c.post(`/budgets/${plan.id}/approve`).expect(200);
      expect(v2.body.approvedVersion.versionNumber).toBe(2);

      const versions = v2.body.versions.map((v: any) => [v.versionNumber, v.status]);
      expect(versions).toEqual([[2, 'APPROVED'], [1, 'SUPERSEDED']]);
      const after = await prisma.budgetAllocation.findMany({ where: { versionId: plan.approvedVersion.id }, orderBy: { sortOrder: 'asc' } });
      expect(after.map((a) => a.amount.toString())).toEqual(original.map((a) => a.amount.toString()));
      plan = v2.body;
    });

    it('Test cases 7–10 — planned vs actual, savings and investments are kept separate', async () => {
      const shoppingPlanned = n(plan.approvedVersion.allocations.find((a: any) => a.category.id === SHOPPING).amount);
      // 7: overspend shopping
      await c.post('/transactions', { amount: String(shoppingPlanned + 700), categoryId: SHOPPING, date: today, description: 'New shoes', paymentMethod: 'UPI' }).expect(201);
      await c.post('/transactions', { amount: '1200', categoryId: FOOD, date: today, description: 'Groceries', paymentMethod: 'CASH' }).expect(201);
      // 8: savings contribution to the emergency goal
      const goals = await c.get('/goals').expect(200);
      const emergency = goals.body.items.find((g: any) => g.type === 'EMERGENCY_FUND');
      await c.post(`/goals/${emergency.id}/contributions`, { amount: '2000', date: today }).expect(201);
      // 9: investment contribution
      await c.post('/investments', { instrument: 'MUTUAL_FUND_SIP', name: 'Index fund SIP', amount: '1500', date: today }).expect(201);

      const p = (await c.get(`/portfolio/${now.year}/${now.month}`).expect(200)).body;
      const shopping = p.categories.find((r: any) => r.categoryId === SHOPPING);
      expect(shopping.status).toBe('over');
      expect(n(shopping.remaining)).toBe(-700);
      expect(p.totals.actualExpenses).toBe(String((shoppingPlanned + 700 + 1200).toFixed(2)));
      expect(p.totals.actualSavings).toBe('2000.00'); // 8: not an expense
      expect(p.totals.actualInvestments).toBe('1500.00'); // 9: not consumption
      expect(n(p.totals.actualExpenses)).toBe(shoppingPlanned + 1900); // investments/savings excluded
      // 10: unspent budget is not savings
      expect(n(p.totals.remainingExpenseBudget)).toBeGreaterThan(0);
      expect(p.totals.actualSavings).toBe('2000.00');
      // Reconciliation: income = expenses + savings + investments + left in account
      expect(n(p.totals.actualExpenses) + n(p.totals.actualSavings) + n(p.totals.actualInvestments) + n(p.totals.leftInAccount)).toBe(33000);

      // Overspending notification (evaluated asynchronously after the write).
      await new Promise((r) => setTimeout(r, 300));
      const notes = await prisma.notification.findMany({ where: { userId: c.userId, type: 'OVERSPENDING' } });
      expect(notes.length).toBeGreaterThan(0);
    });

    it('dashboard and analytics use the same real totals', async () => {
      const dash = (await c.get('/analytics/dashboard').expect(200)).body;
      const portfolio = (await c.get(`/portfolio/${now.year}/${now.month}`).expect(200)).body;
      expect(dash.snapshot.totals).toEqual(portfolio.totals);
      expect(dash.isNewUser).toBe(false);
      const summary = (await c.get('/analytics/monthly?period=this_month').expect(200)).body;
      expect(summary.totals.expenses).toBe(portfolio.totals.actualExpenses);
      expect(summary.totals.savings).toBe('2000.00');
      const cats = (await c.get('/analytics/categories?period=this_month').expect(200)).body;
      expect(n(cats.total)).toBe(n(portfolio.totals.actualExpenses));
      await c.get('/analytics/trends?period=last_6_months').expect(200);
      await c.get(`/analytics/yearly?year=${now.year}&basis=INDIAN_FY`).expect(200);
    });

    it('the simulator never changes real records', async () => {
      const before = await prisma.budgetAllocation.findMany({ where: { versionId: plan.approvedVersion.id } });
      const txBefore = await prisma.transaction.count({ where: { userId: c.userId } });
      const sim = await c
        .post('/simulator/budget', { salaryChange: '5000', extraMonthlySavings: '3000', categoryChanges: [{ categoryId: SHOPPING, change: '-2000' }], oneTimePurchase: { amount: '50000' } })
        .expect(200);
      expect(sim.body.baselineSource).toBe('approved');
      expect(n(sim.body.scenario.income)).toBe(38000);
      const after = await prisma.budgetAllocation.findMany({ where: { versionId: plan.approvedVersion.id } });
      expect(after.map((a) => a.amount.toString()).sort()).toEqual(before.map((a) => a.amount.toString()).sort());
      expect(await prisma.transaction.count({ where: { userId: c.userId } })).toBe(txBefore);
      const savings = await c.post('/simulator/savings', { monthlyAmount: '3000', months: 12 }).expect(200);
      expect(savings.body.totalContributed).toBe('36000.00');
    });

    it('reports export as CSV and PDF', async () => {
      const report = await c.get(`/reports/monthly?year=${now.year}&month=${now.month}`).expect(200);
      expect(report.body.totals.actualSavings).toBe('2000.00');
      const csv = await c.get(`/reports/export?type=monthly&format=csv&year=${now.year}&month=${now.month}`).expect(200);
      expect(csv.headers['content-type']).toContain('text/csv');
      expect(csv.text).toContain('Actual savings contributions');
      const pdf = await c.get(`/reports/export?type=yearly&format=pdf&year=${now.year}&basis=INDIAN_FY`).buffer(true).parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (d: Buffer) => chunks.push(d));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      }).expect(200);
      expect(pdf.headers['content-type']).toBe('application/pdf');
      expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    });

    it('Walletwise AI (basic mode) answers from real records', async () => {
      const status = await c.get('/assistant/status').expect(200);
      expect(status.body.mode).toBe('basic');
      const left = await c.post('/assistant/chat', { message: 'How much money do I have left?' }).expect(200);
      expect(left.body.message.toolsUsed).toContain('get_remaining_budget');
      expect(left.body.message.mode).toBe('basic');
      const over = await c.post('/assistant/chat', { message: 'Which category am I overspending on?', conversationId: left.body.conversationId }).expect(200);
      expect(over.body.message.content).toContain('Shopping');
      const afford = await c.post('/assistant/chat', { message: 'Can I afford to spend ₹3,000 on shopping this month?' }).expect(200);
      expect(afford.body.message.toolsUsed).toContain('calculate_purchase_affordability');
      const convo = await c.get(`/assistant/conversations/${left.body.conversationId}`).expect(200);
      expect(convo.body.messages).toHaveLength(4);
    });
  });

  describe('Test case 2 — ₹20,000 salary with ₹22,000 commitments', () => {
    it('flags the deficit and requires explicit resolution before approval', async () => {
      const c = await registerClient(app);
      await onboard(c, '20000', [
        { name: 'Flat rent', type: 'RENT', amount: '12000' },
        { name: 'Bike loan', type: 'EMI', amount: '8000' },
        { name: 'Gym', type: 'SUBSCRIPTION', amount: '2000' },
      ]);
      const plan = await generate(c);
      const draft = plan.draftVersion;
      expect(draft.engineStatus).toBe('DEFICIT');
      expect(draft.warnings.map((w: any) => w.code)).toContain('COMMITMENTS_EXCEED_INCOME');
      expect(n(draft.unallocated)).toBeLessThan(0);
      expect(draft.allocations.some((a: any) => a.kind !== 'EXPENSE')).toBe(false);
      await c.post(`/budgets/${plan.id}/approve`).expect(422);

      // Unticking a mandatory commitment without a reason is still blocked.
      const allocations = editable(draft);
      const gym = allocations.find((a) => a.label === 'Subscriptions')!;
      gym.isSelected = false;
      const noReason = await c.patch(`/budgets/${plan.id}`, { allocations }).expect(200);
      expect(noReason.body.draftVersion.summary.errors.map((e: any) => e.code)).toContain('MANDATORY_UNRESOLVED');

      // Resolve explicitly: exclude the gym with a reason and trim food/transport estimates.
      gym.exclusionReason = 'Paused membership this month';
      for (const a of allocations) {
        if (!a.isSelected || ['Rent / Hostel', 'Loans & EMI'].includes(a.label)) continue;
        a.amount = '0';
        a.isSelected = false;
        a.exclusionReason = 'Covered by family this month';
      }
      const resolved = await c.patch(`/budgets/${plan.id}`, { allocations }).expect(200);
      expect(resolved.body.draftVersion.summary.canApprove).toBe(true);
      await c.post(`/budgets/${plan.id}/approve`).expect(200);
    });
  });

  describe('Test cases 3 & 13 — salary history and month isolation', () => {
    it('keeps each month separate and never rewrites earlier months', async () => {
      const c = await registerClient(app);
      await c.post('/salary', { year: prev.year, month: prev.month, takeHomeAmount: '30000' }).expect(201);
      const prevPlan = await generate(c, prev);
      await c.post(`/budgets/${prevPlan.id}/approve`).expect(200);
      await c.post('/transactions', { amount: '800', categoryId: FOOD, date: dateIn(prev, 10), description: 'Old groceries' }).expect(201);
      const prevSnapshot = (await c.get(`/portfolio/${prev.year}/${prev.month}`).expect(200)).body;

      // 3: salary increase in the next month
      const cur = await c
        .post('/salary', { year: now.year, month: now.month, amountBasis: 'GROSS', grossAmount: '42000', deductions: '4500', incomeSources: [{ type: 'FREELANCE', name: 'Logo design', amount: '2500' }] })
        .expect(201);
      expect(cur.body.takeHomeAmount).toBe('37500.00');
      expect(cur.body.totalIncome).toBe('40000.00');
      expect(cur.body.changeFromPreviousMonth).toMatchObject({ amount: '10000.00', previousTotal: '30000.00' });
      await c.post('/salary', { year: now.year, month: now.month, takeHomeAmount: '1' }).expect(409);

      // 13: generating and approving this month's budget leaves last month untouched
      const curPlan = await generate(c);
      await c.post(`/budgets/${curPlan.id}/approve`).expect(200);
      await c.patch(`/salary/${cur.body.id}`, { notes: 'Promotion!' }).expect(200);
      const prevAfter = (await c.get(`/portfolio/${prev.year}/${prev.month}`).expect(200)).body;
      expect(prevAfter.totals).toEqual(prevSnapshot.totals);
      expect(prevAfter.income.total).toBe('30000.00');
      const history = (await c.get('/salary').expect(200)).body;
      expect(history.map((r: any) => r.totalIncome)).toEqual(['40000.00', '30000.00']);
      const summary = (await c.get(`/salary/summary?year=${now.year}`).expect(200)).body;
      expect(summary.monthsRecorded).toBeGreaterThanOrEqual(1);
    });

    it('a changed salary must be reviewed before a draft can be approved', async () => {
      const c = await registerClient(app);
      const salary = await c.post('/salary', { year: now.year, month: now.month, takeHomeAmount: '25000' }).expect(201);
      const plan = await generate(c);
      await c.patch(`/salary/${salary.body.id}`, { takeHomeAmount: '27000' }).expect(200);
      await c.post(`/budgets/${plan.id}/approve`).expect(409);
      const refreshed = await c.get(`/budgets/${plan.id}`).expect(200);
      expect(refreshed.body.draftVersion.totalIncome).toBe('27000.00');
      await c.post(`/budgets/${plan.id}/approve`).expect(200);
    });
  });

  describe('Test case 12 — duplicate CSV imports', () => {
    it('imports once and skips duplicates on re-import', async () => {
      const c = await registerClient(app);
      const csv = [
        'date,description,amount,category,payment_method',
        `${dateIn(prev, 5)},Swiggy order,450,Dining Out,UPI`,
        `${dateIn(prev, 5)},Swiggy order,450,Dining Out,UPI`,
        `${String(6).padStart(2, '0')}/${String(prev.month).padStart(2, '0')}/${prev.year},Metro recharge,"1,000.00",Transportation,debit card`,
        `${dateIn(prev, 7)},Salary credit,,Other,`,
        `not-a-date,Broken row,100,,`,
      ].join('\n');
      const upload = (dryRun = false) =>
        c.agent
          .post(`/transactions/import${dryRun ? '?dryRun=true' : ''}`)
          .set('X-CSRF-Token', c.csrf)
          .attach('file', Buffer.from(csv), { filename: 'bank.csv', contentType: 'text/csv' });

      const dry = await upload(true).expect(200);
      expect(dry.body).toMatchObject({ dryRun: true, importable: 3, imported: 0 });
      expect(await prisma.transaction.count({ where: { userId: c.userId } })).toBe(0);

      const first = await upload().expect(200);
      expect(first.body.imported).toBe(3); // two genuine identical Swiggy orders are both kept
      expect(first.body.errors).toHaveLength(1);
      expect(first.body.skipped).toHaveLength(1);
      const second = await upload().expect(200);
      expect(second.body.imported).toBe(0);
      expect(second.body.duplicates).toHaveLength(3);
      expect(await prisma.transaction.count({ where: { userId: c.userId } })).toBe(3);

      const list = (await c.get(`/transactions?year=${prev.year}&month=${prev.month}&search=metro`).expect(200)).body;
      expect(list.items).toHaveLength(1);
      expect(list.items[0]).toMatchObject({ amount: '1000.00', paymentMethod: 'DEBIT_CARD', source: 'CSV_IMPORT' });
    });

    it('rejects non-CSV uploads', async () => {
      const c = await registerClient(app);
      await c.agent
        .post('/transactions/import')
        .set('X-CSRF-Token', c.csrf)
        .attach('file', Buffer.from('MZ\u0000binary'), { filename: 'evil.exe', contentType: 'application/octet-stream' })
        .expect(400);
    });
  });

  describe('Expense CRUD, recurring expenses and goals', () => {
    it('adds, edits, filters and soft-deletes expenses', async () => {
      const c = await registerClient(app);
      const created = await c.post('/transactions', { amount: '250.50', categoryId: FOOD, date: today, description: 'Chai & snacks', paymentMethod: 'CASH' }).expect(201);
      await c.post('/transactions', { amount: '100', categoryId: FOOD, date: '2999-01-01', description: 'Future' }).expect(400);
      await c.post('/transactions', { amount: '-5', categoryId: FOOD, date: today, description: 'Negative' }).expect(400);
      const updated = await c.patch(`/transactions/${created.body.id}`, { amount: '300', categoryId: SHOPPING }).expect(200);
      expect(updated.body).toMatchObject({ amount: '300.00', category: { id: SHOPPING } });
      const filtered = (await c.get(`/transactions?categoryId=${SHOPPING}&paymentMethod=CASH`).expect(200)).body;
      expect(filtered.total).toBe(1);
      expect(filtered.totals.net).toBe('300.00');
      await c.delete(`/transactions/${created.body.id}`).expect(200);
      expect((await c.get('/transactions').expect(200)).body.total).toBe(0);
      expect(await prisma.transaction.count({ where: { id: created.body.id, deletedAt: { not: null } } })).toBe(1);
    });

    it('creates a recurring template from a recurring expense and logs it on demand', async () => {
      const c = await registerClient(app);
      await c.post('/transactions', { amount: '199', categoryId: '00000000-0000-4000-8000-000000000010', date: dateIn(prev, 1), description: 'Music subscription', isRecurring: true }).expect(201);
      const recurring = (await c.get('/recurring').expect(200)).body;
      expect(recurring).toHaveLength(1);
      expect(recurring[0].nextDueDate).toBe(dateIn(now, 1));
      const logged = await c.post(`/recurring/${recurring[0].id}/log`).expect(201);
      expect(logged.body).toMatchObject({ source: 'RECURRING', amount: '199.00', date: dateIn(now, 1) });
    });

    it('tracks goal progress, withdrawals and completion', async () => {
      const c = await registerClient(app);
      const goal = (await c.post('/goals', { name: 'New laptop', type: 'GADGET', targetAmount: '60000', monthlyTarget: '5000', initialSaved: '10000' }).expect(201)).body;
      expect(goal).toMatchObject({ savedAmount: '10000.00', remainingAmount: '50000.00', progressPercent: 16.7 });
      expect(goal.estimatedCompletion.months).toBe(10);
      // An opening balance is progress toward the goal, not this month's savings.
      const before = (await c.get(`/portfolio/${now.year}/${now.month}`).expect(200)).body;
      expect(before.totals.actualSavings).toBe('0.00');
      expect(goal.recentMonthlyAverage).toBe('0.00');
      await c.post(`/goals/${goal.id}/contributions`, { amount: '100', date: today, type: 'OPENING_BALANCE' }).expect(400);
      await c.post(`/goals/${goal.id}/contributions`, { amount: '99999', date: today, type: 'WITHDRAWAL' }).expect(400);
      const after = (await c.post(`/goals/${goal.id}/contributions`, { amount: '50000', date: today }).expect(201)).body;
      expect(after.targetReached).toBe(true);
      const done = (await c.post(`/goals/${goal.id}/complete`).expect(201)).body;
      expect(done.status).toBe('COMPLETED');
    });

    it('archives a goal with DELETE and permanently deletes it (with contributions) with DELETE /permanent', async () => {
      const c = await registerClient(app);
      const intruder = await registerClient(app);
      const goal = (await c.post('/goals', { name: 'Old trip', type: 'TRAVEL', targetAmount: '20000' }).expect(201)).body;
      await c.post(`/goals/${goal.id}/contributions`, { amount: '3000', date: today }).expect(201);
      const savedBefore = (await c.get(`/portfolio/${now.year}/${now.month}`).expect(200)).body.totals.actualSavings;
      expect(savedBefore).toBe('3000.00');

      // Plain DELETE archives and keeps history.
      expect((await c.delete(`/goals/${goal.id}`).expect(200)).body.status).toBe('ARCHIVED');
      expect((await c.get(`/goals/${goal.id}`).expect(200)).body.contributions).toHaveLength(1);

      // Other users cannot delete it.
      await intruder.delete(`/goals/${goal.id}/permanent`).expect(404);

      await c.delete(`/goals/${goal.id}/permanent`).expect(200, { id: goal.id, deleted: true, budgetUpdates: [] });
      await c.get(`/goals/${goal.id}`).expect(404);
      await c.delete(`/goals/${goal.id}/permanent`).expect(404);
      const archived = (await c.get('/goals').query({ status: 'ARCHIVED' }).expect(200)).body.items;
      expect(archived).toHaveLength(0);
      expect((await c.get(`/portfolio/${now.year}/${now.month}`).expect(200)).body.totals.actualSavings).toBe('0.00');
    });
  });

  describe('Test case 11 — users can only access their own records', () => {
    it('returns 404 for every cross-user access and never leaks data', async () => {
      const owner = await registerClient(app);
      const intruder = await registerClient(app);
      const salary = (await owner.post('/salary', { year: now.year, month: now.month, takeHomeAmount: '45000' }).expect(201)).body;
      const plan = await generate(owner);
      const tx = (await owner.post('/transactions', { amount: '999', categoryId: FOOD, date: today, description: 'Secret dinner' }).expect(201)).body;
      const goal = (await owner.post('/goals', { name: 'Private goal', type: 'TRAVEL', targetAmount: '10000' }).expect(201)).body;
      const commitment = (await owner.post('/commitments', { name: 'Rent', type: 'RENT', amount: '10000' }).expect(201)).body;
      const inv = (await owner.post('/investments', { instrument: 'PPF', name: 'PPF', amount: '1000', date: today }).expect(201)).body;
      const chat = (await owner.post('/assistant/chat', { message: 'What is my income?' }).expect(200)).body;

      await intruder.get(`/salary/${salary.id}`).expect(404);
      await intruder.patch(`/salary/${salary.id}`, { takeHomeAmount: '1' }).expect(404);
      await intruder.get(`/budgets/${plan.id}`).expect(404);
      await intruder.patch(`/budgets/${plan.id}`, { allocations: editable(plan.draftVersion) }).expect(404);
      await intruder.post(`/budgets/${plan.id}/approve`).expect(404);
      await intruder.get(`/transactions/${tx.id}`).expect(404);
      await intruder.patch(`/transactions/${tx.id}`, { amount: '1' }).expect(404);
      await intruder.delete(`/transactions/${tx.id}`).expect(404);
      await intruder.get(`/goals/${goal.id}`).expect(404);
      await intruder.post(`/goals/${goal.id}/contributions`, { amount: '1', date: today }).expect(404);
      await intruder.patch(`/commitments/${commitment.id}`, { amount: '1' }).expect(404);
      await intruder.delete(`/investments/${inv.id}`).expect(404);
      await intruder.get(`/assistant/conversations/${chat.conversationId}`).expect(404);
      await intruder.post('/assistant/chat', { message: 'hi', conversationId: chat.conversationId }).expect(404);

      const lists = await Promise.all(['/salary', '/budgets', '/goals', '/assistant/conversations'].map((u) => intruder.get(u).expect(200)));
      expect(lists.every((l) => (Array.isArray(l.body) ? l.body : l.body.items).length === 0)).toBe(true);
      const txs = (await intruder.get('/transactions').expect(200)).body;
      expect(txs.total).toBe(0);
      // A userId smuggled into a body is rejected by validation, never trusted.
      await intruder.post('/salary', { year: now.year, month: now.month, takeHomeAmount: '1', userId: owner.userId }).expect(400);
      // Nothing of the owner's changed.
      expect((await owner.get(`/salary/${salary.id}`).expect(200)).body.takeHomeAmount).toBe('45000.00');
    });
  });
});
