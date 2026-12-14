import { INestApplication } from '@nestjs/common';
import { Client, createApp, dateIn, now, prev, registerClient, today } from './helpers';

const FOOD = '00000000-0000-4000-8000-000000000002';
const DINING = '00000000-0000-4000-8000-000000000011';
const TRANSPORT = '00000000-0000-4000-8000-000000000003';

async function approvedBudget(c: Client, ym: { year: number; month: number }, takeHome = '40000') {
  await c.post('/salary', { year: ym.year, month: ym.month, takeHomeAmount: takeHome }).expect(201);
  const plan = (await c.post('/budgets/generate', ym).expect(200)).body;
  return (await c.post(`/budgets/${plan.id}/approve`).expect(200)).body;
}

async function waitFor<T>(fn: () => Promise<T>, ok: (v: T) => boolean, tries = 20): Promise<T> {
  let v = await fn();
  for (let i = 0; i < tries && !ok(v); i += 1) {
    await new Promise((r) => setTimeout(r, 100));
    v = await fn();
  }
  return v;
}

describe('Phase 2: suggestions, copying budgets and alert levels (e2e)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createApp();
  });
  afterAll(async () => {
    await app.close();
  });

  describe('category suggestions', () => {
    it('suggests from known merchants for a first-time description', async () => {
      const c = await registerClient(app);
      const res = (await c.get('/categories/suggest').query({ q: 'Zomato dinner' }).expect(200)).body;
      expect(res.suggestion).toEqual({ categoryId: DINING, source: 'keyword', basedOn: 'zomato' });
    });

    it('prefers how the user filed the same thing before', async () => {
      const c = await registerClient(app);
      for (const d of [1, 2]) {
        await c.post('/transactions', { amount: '300', categoryId: FOOD, date: dateIn(now, d), description: 'Zomato dinner' }).expect(201);
      }
      const res = (await c.get('/categories/suggest').query({ q: 'zomato dinner' }).expect(200)).body;
      expect(res.suggestion).toMatchObject({ categoryId: FOOD, source: 'history' });
    });

    it('returns nothing for unknown or very short text, and never another user’s categories', async () => {
      const a = await registerClient(app);
      const b = await registerClient(app);
      await a.post('/transactions', { amount: '300', categoryId: TRANSPORT, date: today, description: 'Qwerty thing' }).expect(201);
      await a.post('/transactions', { amount: '300', categoryId: TRANSPORT, date: today, description: 'Qwerty thing' }).expect(201);
      expect((await b.get('/categories/suggest').query({ q: 'Qwerty thing' }).expect(200)).body.suggestion).toBeNull();
      expect((await b.get('/categories/suggest').query({ q: 'a' }).expect(200)).body.suggestion).toBeNull();
    });
  });

  describe('copy last month’s budget', () => {
    it('starts this month’s draft from last month’s approved budget, at this month’s income', async () => {
      const c = await registerClient(app);
      const previous = await approvedBudget(c, prev, '40000');
      await c.post('/salary', { year: now.year, month: now.month, takeHomeAmount: '45000' }).expect(201);
      const plan = (await c.post('/budgets/copy-previous', now).expect(200)).body;
      const draft = plan.draftVersion;
      expect(draft.note).toContain('Copied from');
      expect(draft.totalIncome).toBe('45000.00');
      expect(draft.allocations.map((a: { label: string }) => a.label)).toEqual(previous.approvedVersion.allocations.filter((a: { isSelected: boolean }) => a.isSelected).map((a: { label: string }) => a.label));
      expect(draft.warnings.map((w: { code: string }) => w.code)).toContain('UNALLOCATED_BALANCE');
    });

    it('flags a copy that plans more than this month’s income', async () => {
      const c = await registerClient(app);
      await approvedBudget(c, prev, '40000');
      await c.post('/salary', { year: now.year, month: now.month, takeHomeAmount: '30000' }).expect(201);
      const plan = (await c.post('/budgets/copy-previous', now).expect(200)).body;
      expect(plan.draftVersion.warnings[0]).toMatchObject({ code: 'COPIED_OVER_INCOME', severity: 'critical' });
      expect(plan.draftVersion.summary.canApprove).toBe(false);
    });

    it('explains when there is nothing to copy', async () => {
      const c = await registerClient(app);
      await c.post('/salary', { year: now.year, month: now.month, takeHomeAmount: '30000' }).expect(201);
      const res = await c.post('/budgets/copy-previous', now).expect(422);
      expect(res.body.message).toContain('no approved budget');
    });
  });

  describe('alert levels', () => {
    it('saves levels sorted, mirrors the lowest as the warning threshold, and validates them', async () => {
      const c = await registerClient(app);
      const prefs = (await c.patch('/preferences', { budgetAlertLevels: [90, 60, 90] }).expect(200)).body;
      expect(prefs.budgetAlertLevels).toEqual([60, 90]);
      expect(prefs.budgetThresholdPercent).toBe(60);
      await c.patch('/preferences', { budgetAlertLevels: [] }).expect(400);
      await c.patch('/preferences', { budgetAlertLevels: [100] }).expect(400);
    });

    it('sends one alert per level reached as spending grows', async () => {
      const c = await registerClient(app);
      const plan = await approvedBudget(c, now, '40000');
      const food = plan.approvedVersion.allocations.find((a: { category: { slug: string } }) => a.category.slug === 'food');
      const planned = Number(food.amount);
      const alerts = () => c.get('/notifications').then((r) => (r.body.items ?? r.body).filter((n: { type: string }) => n.type === 'BUDGET_THRESHOLD'));

      await c.post('/transactions', { amount: String(Math.ceil(planned * 0.72)), categoryId: FOOD, date: today, description: 'Groceries' }).expect(201);
      let list = await waitFor(alerts, (l) => l.length >= 1);
      expect(list.map((n: { title: string }) => n.title)).toEqual([expect.stringMatching(/^70% of your Food/)]);

      await c.post('/transactions', { amount: String(Math.ceil(planned * 0.2)), categoryId: FOOD, date: today, description: 'More groceries' }).expect(201);
      list = await waitFor(alerts, (l) => l.length >= 2);
      expect(list.map((n: { title: string }) => n.title).sort()).toEqual([expect.stringMatching(/^70%/), expect.stringMatching(/^90%/)]);
      expect(list.find((n: { title: string }) => n.title.startsWith('90%')).body).toMatch(/left of/);
    });

    it('sends only the highest level when one expense jumps past several', async () => {
      const c = await registerClient(app);
      const plan = await approvedBudget(c, now, '40000');
      const food = plan.approvedVersion.allocations.find((a: { category: { slug: string } }) => a.category.slug === 'food');
      await c.post('/transactions', { amount: String(Math.ceil(Number(food.amount) * 0.95)), categoryId: FOOD, date: today, description: 'Big shop' }).expect(201);
      const alerts = () => c.get('/notifications').then((r) => (r.body.items ?? r.body).filter((n: { type: string }) => n.type === 'BUDGET_THRESHOLD'));
      const list = await waitFor(alerts, (l) => l.length >= 1);
      await new Promise((r) => setTimeout(r, 300));
      expect((await alerts()).map((n: { title: string }) => n.title)).toEqual([expect.stringMatching(/^90%/)]);
      expect(list).toHaveLength(1);
    });
  });
});
