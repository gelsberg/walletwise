import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp, now, registerClient, today } from './helpers';

const FOOD = '00000000-0000-4000-8000-000000000002';
const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

describe('Phase 4: net worth, unusual spending, security notices, dashboard layout (e2e)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createApp();
  });
  afterAll(async () => {
    await app.close();
  });

  const notifications = async (c: Awaited<ReturnType<typeof registerClient>>) => (await c.get('/notifications').expect(200)).body.items as { type: string; title: string; body: string }[];
  const settle = () => new Promise((r) => setTimeout(r, 300));

  describe('net worth', () => {
    it('adds up what you own and owe and keeps this month as a snapshot', async () => {
      const c = await registerClient(app);
      const empty = (await c.get('/net-worth').expect(200)).body;
      expect(empty).toMatchObject({ items: [], history: [], change: null, totals: { netWorth: '0.00' } });
      expect(empty.fromRecords).toEqual({ goalSavings: null, investmentContributions: null, loans: [] });

      const bank = (await c.post('/net-worth/items', { kind: 'ASSET', category: 'CASH', name: 'Savings account', value: '150000' }).expect(201)).body;
      expect(bank).toMatchObject({ valuedOn: today, stale: false, currency: 'INR' });
      await c.post('/net-worth/items', { kind: 'LIABILITY', category: 'VEHICLE_LOAN', name: 'Bike loan', value: '40000.50' }).expect(201);

      const o = (await c.get('/net-worth').expect(200)).body;
      expect(o.totals).toEqual({ assets: '150000.00', liabilities: '40000.50', netWorth: '109999.50' });
      expect(o.history).toEqual([expect.objectContaining({ year: now.year, month: now.month, netWorth: 109999.5 })]);

      await c.patch(`/net-worth/items/${bank.id}`, { value: '160000' }).expect(200);
      expect((await c.get('/net-worth').expect(200)).body.totals.netWorth).toBe('119999.50');

      await c.delete(`/net-worth/items/${bank.id}`).expect(200);
      const after = (await c.get('/net-worth').expect(200)).body;
      expect(after.totals).toEqual({ assets: '0.00', liabilities: '40000.50', netWorth: '-40000.50' });

      const d = (await c.get('/analytics/dashboard').expect(200)).body;
      expect(d.netWorth).toMatchObject({ hasItems: true, netWorth: '-40000.50', staleCount: 0 });
    });

    it('rejects a category that does not match, a future date and another user’s item', async () => {
      const c = await registerClient(app);
      await c.post('/net-worth/items', { kind: 'ASSET', category: 'HOME_LOAN', name: 'Wrong', value: '1' }).expect(400);
      await c.post('/net-worth/items', { kind: 'ASSET', category: 'GOLD', name: 'Gold', value: '1', valuedOn: '2999-01-01' }).expect(400);
      const item = (await c.post('/net-worth/items', { kind: 'ASSET', category: 'GOLD', name: 'Gold coins', value: '50000', valuedOn: '2026-01-01' }).expect(201)).body;
      expect(item.stale).toBe(true);
      await c.patch(`/net-worth/items/${item.id}`, { category: 'CREDIT_CARD' }).expect(400);

      const other = await registerClient(app);
      await other.patch(`/net-worth/items/${item.id}`, { value: '1' }).expect(404);
      await other.delete(`/net-worth/items/${item.id}`).expect(404);
      expect((await other.get('/net-worth').expect(200)).body.items).toEqual([]);
    });

    it('suggests starting points from goals, investments and loan EMIs', async () => {
      const c = await registerClient(app);
      const goal = (await c.post('/goals', { name: 'Trip', type: 'TRAVEL', targetAmount: '50000' }).expect(201)).body;
      await c.post(`/goals/${goal.id ?? goal.goal?.id}/contributions`, { amount: '5000', date: today }).expect(201);
      await c.post('/investments', { instrument: 'PPF', name: 'PPF', amount: '2000', date: today }).expect(201);
      await c.post('/commitments', { name: 'Bike EMI', type: 'EMI', amount: '3500', frequency: 'MONTHLY' }).expect(201);
      const o = (await c.get('/net-worth').expect(200)).body;
      expect(o.fromRecords).toEqual({ goalSavings: '5000.00', investmentContributions: '2000.00', loans: [{ name: 'Bike EMI', monthlyPayment: '3500.00' }] });
    });

    it('lets the assistant report net worth as the user’s own estimate', async () => {
      const c = await registerClient(app);
      await c.post('/net-worth/items', { kind: 'ASSET', category: 'CASH', name: 'Bank', value: '80000' }).expect(201);
      const res = await c.post('/assistant/chat', { message: 'What is my net worth?' }).expect(200);
      expect(res.body.message.content).toMatch(/Your net worth is ₹80,000: ₹80,000 owned − ₹0 owed = ₹80,000\./);
      expect(res.body.message.content).toContain('not figures checked with a bank');
    });
  });

  describe('unusual spending', () => {
    it('flags an expense far above the usual for its category, once', async () => {
      const c = await registerClient(app);
      for (const amount of ['400', '450', '500', '520', '600']) {
        await c.post('/transactions', { amount, categoryId: FOOD, date: today, description: `Lunch ${amount}` }).expect(201);
      }
      await settle();
      expect((await notifications(c)).filter((n) => n.type === 'UNUSUAL_SPENDING')).toEqual([]);
      await c.post('/transactions', { amount: '6000', categoryId: FOOD, date: today, description: 'Party catering' }).expect(201);
      await settle();
      const unusual = (await notifications(c)).filter((n) => n.type === 'UNUSUAL_SPENDING');
      expect(unusual).toHaveLength(1);
      expect(unusual[0].title).toBe('A larger Food & Groceries expense than usual');
      expect(unusual[0].body).toContain('₹6,000 for “Party catering” is well above your usual Food & Groceries expense of about ₹500');
    });

    it('asks about an expense entered twice, and respects the setting', async () => {
      const c = await registerClient(app);
      const body = { amount: '249', categoryId: FOOD, date: today, description: 'Swiggy' };
      await c.post('/transactions', body).expect(201);
      await c.post('/transactions', body).expect(201);
      await settle();
      expect((await notifications(c)).map((n) => n.title)).toContain('Did you add this expense twice?');

      const quiet = await registerClient(app);
      await quiet.patch('/preferences', { notifyUnusualSpending: false }).expect(200);
      await quiet.post('/transactions', body).expect(201);
      await quiet.post('/transactions', body).expect(201);
      await settle();
      expect((await notifications(quiet)).filter((n) => n.type === 'UNUSUAL_SPENDING')).toEqual([]);
    });
  });

  describe('security notices', () => {
    const signUp = async () => {
      const agent = request.agent(app.getHttpServer());
      const email = `sec.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@example.com`;
      await agent.post('/auth/register').set('User-Agent', MAC_CHROME).send({ name: 'Sec', email, password: 'secret123' }).expect(201);
      return { agent, email };
    };
    const security = async (email: string) => {
      const agent = request.agent(app.getHttpServer());
      await agent.post('/auth/login').set('User-Agent', MAC_CHROME).send({ email, password: 'secret123' }).expect(200);
      const items = (await agent.get('/notifications').expect(200)).body.items as { type: string; title: string; body: string }[];
      return items.filter((n) => n.type === 'SECURITY');
    };

    it('tells you about a sign-in from a new device, but not a familiar one', async () => {
      const { email } = await signUp();
      await request(app.getHttpServer()).post('/auth/login').set('User-Agent', MAC_CHROME).send({ email, password: 'secret123' }).expect(200);
      expect(await security(email)).toEqual([]);
      await request(app.getHttpServer()).post('/auth/login').set('User-Agent', IPHONE).send({ email, password: 'secret123' }).expect(200);
      const notes = await security(email);
      expect(notes).toHaveLength(1);
      expect(notes[0]).toMatchObject({ title: 'New sign-in to your account' });
      expect(notes[0].body).toContain('Safari on iOS');
    });

    it('warns after five failed sign-in attempts', async () => {
      const { email } = await signUp();
      for (let i = 0; i < 4; i++) await request(app.getHttpServer()).post('/auth/login').send({ email, password: 'wrong-pass1' }).expect(401);
      expect(await security(email)).toEqual([]);
      for (let i = 0; i < 2; i++) await request(app.getHttpServer()).post('/auth/login').send({ email, password: 'wrong-pass1' }).expect(401);
      const notes = await security(email);
      expect(notes.map((n) => n.title)).toEqual(['Several failed sign-in attempts']);
    });

    it('records a password change and a data export', async () => {
      const c = await registerClient(app);
      await c.get('/users/me/export').expect(200);
      await c.post('/auth/change-password', { currentPassword: c.password, newPassword: 'newpass456' }).expect(200);
      const titles = (await notifications(c)).filter((n) => n.type === 'SECURITY').map((n) => n.title);
      expect(titles).toEqual(expect.arrayContaining(['Your password was changed', 'Your data was exported']));
    });
  });

  describe('dashboard layout', () => {
    it('saves card order and hidden cards, refusing unknown cards', async () => {
      const c = await registerClient(app);
      expect((await c.get('/analytics/dashboard').expect(200)).body.layout).toEqual({ order: [], hidden: [] });
      await c.patch('/preferences', { dashboardOrder: ['goals', 'categories', 'goals'], dashboardHidden: ['cashflow'] }).expect(200);
      expect((await c.get('/analytics/dashboard').expect(200)).body.layout).toEqual({ order: ['goals', 'categories'], hidden: ['cashflow'] });
      await c.patch('/preferences', { dashboardHidden: ['summary'] }).expect(400);
      await c.patch('/preferences', { dashboardOrder: ['<script>'] }).expect(400);
    });
  });
});
