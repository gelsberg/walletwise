import { INestApplication } from '@nestjs/common';
import { createApp, dateIn, now, prev, registerClient, today } from './helpers';

const FOOD = '00000000-0000-4000-8000-000000000002';
const SUBS = '00000000-0000-4000-8000-000000000010';
const day = Number(today.slice(8, 10));
const sameDayLastMonth = dateIn(prev, Math.min(day, new Date(Date.UTC(prev.year, prev.month, 0)).getUTCDate()));
const plusDays = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

describe('Phase 3: dashboard insights and assistant answers (e2e)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('compares this month with the same point last month, from real expenses', async () => {
    const c = await registerClient(app);
    await c.post('/transactions', { amount: '2000', categoryId: FOOD, date: sameDayLastMonth, description: 'Groceries' }).expect(201);
    // Spending after "today's" date last month must not count in the comparison.
    if (day < 28) await c.post('/transactions', { amount: '9000', categoryId: FOOD, date: dateIn(prev, 28), description: 'Late groceries' }).expect(201);
    await c.post('/transactions', { amount: '3000', categoryId: FOOD, date: today, description: 'Groceries' }).expect(201);
    const d = (await c.get('/analytics/dashboard').expect(200)).body;
    expect(d.insights[0]).toMatchObject({ id: 'pace', tone: 'warning' });
    expect(d.insights[0].text).toMatch(/^You’ve spent 50% more than at this point in /);
  });

  it('lists payments due in the next two weeks', async () => {
    const c = await registerClient(app);
    await c.post('/recurring', { categoryId: SUBS, description: 'Netflix', amount: '649', frequency: 'MONTHLY', nextDueDate: plusDays(3) }).expect(201);
    await c.post('/recurring', { categoryId: SUBS, description: 'Far away', amount: '100', frequency: 'MONTHLY', nextDueDate: plusDays(40) }).expect(201);
    const d = (await c.get('/analytics/dashboard').expect(200)).body;
    expect(d.upcoming).toEqual([expect.objectContaining({ name: 'Netflix', dueDate: plusDays(3), source: 'recurring', amountText: '₹649' })]);
  });

  it('shows no comparisons or upcoming payments for a new user', async () => {
    const c = await registerClient(app);
    const d = (await c.get('/analytics/dashboard').expect(200)).body;
    expect(d.insights).toEqual([]);
    expect(d.upcoming).toEqual([]);
  });

  it('answers affordability with the working, a savings plan, and the user’s currency', async () => {
    const c = await registerClient(app);
    await c.patch('/preferences', { currency: 'AED' }).expect(200);
    await c.post('/salary', { year: now.year, month: now.month, takeHomeAmount: '10000' }).expect(201);
    const plan = (await c.post('/budgets/generate', now).expect(200)).body;
    await c.post(`/budgets/${plan.id}/approve`).expect(200);
    const res = await c.post('/assistant/chat', { message: 'Can I afford a 20000 phone?' }).expect(200);
    const text: string = res.body.message.content;
    expect(text).toMatch(/^No, it doesn’t fit this month\./);
    expect(text).toContain('How this was worked out:');
    expect(text).toMatch(/save AED\s?6,700 a month for 3 months or AED\s?3,400 a month for 6 months/);
    expect(text).not.toContain('₹');
  });
});
