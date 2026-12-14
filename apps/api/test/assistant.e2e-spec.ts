import { INestApplication } from '@nestjs/common';
import { AssistantToolsService, sanitise, TOOL_DEFINITIONS } from '../src/modules/assistant/assistant-tools.service';
import { createApp, now, registerClient, today } from './helpers';

const FOOD = '00000000-0000-4000-8000-000000000002';

describe('AI tool authorization (e2e)', () => {
  let app: INestApplication;
  let tools: AssistantToolsService;

  beforeAll(async () => {
    app = await createApp();
    tools = app.get(AssistantToolsService);
  });
  afterAll(() => app.close());

  it('no tool accepts a user identifier', () => {
    for (const t of TOOL_DEFINITIONS) {
      expect(Object.keys(t.parameters.properties).some((k) => /user|owner|account/i.test(k))).toBe(false);
      expect(t.parameters.additionalProperties).toBe(false);
    }
  });

  it('drops injected arguments such as userId', () => {
    expect(sanitise('get_recent_transactions', { userId: 'someone-else', limit: 5, category: 42 })).toEqual({ limit: 5 });
  });

  it('only ever returns the session user’s data, whatever the model asks for', async () => {
    const alice = await registerClient(app, 'Alice');
    const bob = await registerClient(app, 'Bob');
    await alice.post('/salary', { year: now.year, month: now.month, takeHomeAmount: '50000' }).expect(201);
    await alice.post('/transactions', { amount: '4321', categoryId: FOOD, date: today, description: 'Alice private dinner' }).expect(201);
    await bob.post('/salary', { year: now.year, month: now.month, takeHomeAmount: '20000' }).expect(201);

    const bobCtx = await tools.context(bob.userId);
    const injected = (await tools.execute('get_recent_transactions', { userId: alice.userId, limit: 20 }, bobCtx)) as { transactions: unknown[] };
    expect(injected.transactions).toHaveLength(0);
    const income = (await tools.execute('get_monthly_income', { userId: alice.userId }, bobCtx)) as { totalIncome: string };
    expect(income.totalIncome).toBe('₹20,000');
    expect(JSON.stringify(await tools.execute('get_category_spending', {}, bobCtx))).not.toContain('4,321');
  });

  it('respects AI privacy controls', async () => {
    const c = await registerClient(app);
    await c.post('/transactions', { amount: '500', categoryId: FOOD, date: today, description: 'Sensitive pharmacy item' }).expect(201);
    await c.patch('/preferences', { aiIncludeDescriptions: false, aiStoreConversations: false }).expect(200);
    const ctx = await tools.context(c.userId);
    const recent = JSON.stringify(await tools.execute('get_recent_transactions', {}, ctx));
    expect(recent).not.toContain('pharmacy');
    const reply = await c.post('/assistant/chat', { message: 'Show my recent transactions' }).expect(200);
    expect(reply.body.conversationId).toBeNull();
    expect((await c.get('/assistant/conversations').expect(200)).body).toHaveLength(0);

    await c.patch('/preferences', { aiEnabled: false }).expect(200);
    await c.post('/assistant/chat', { message: 'How much is left?' }).expect(403);
  });

  it('says clearly when data is unavailable instead of inventing it', async () => {
    const c = await registerClient(app);
    const reply = await c.post('/assistant/chat', { message: 'What is my income this month?' }).expect(200);
    expect(reply.body.message.content).toMatch(/No income recorded/i);
  });
});
