import { INestApplication } from '@nestjs/common';
import { createApp, registerClient, today } from './helpers';

const FOOD = '00000000-0000-4000-8000-000000000002';
const expense = { type: 'EXPENSE', amount: '450', categoryId: FOOD, description: 'Groceries', date: today, paymentMethod: 'UPI' };

describe('Double-submit protection (e2e)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('returns the original expense when the same request is sent twice', async () => {
    const c = await registerClient(app);
    const first = await c.post('/transactions', expense).set('Idempotency-Key', 'key-expense-0001').expect(201);
    const second = await c.post('/transactions', expense).set('Idempotency-Key', 'key-expense-0001').expect(201);
    expect(second.body.id).toBe(first.body.id);
    expect(second.headers['idempotent-replayed']).toBe('true');
    const list = (await c.get('/transactions').expect(200)).body;
    expect(list.items.filter((t: { description: string }) => t.description === 'Groceries')).toHaveLength(1);
  });

  it('creates only one record when two identical requests race', async () => {
    const c = await registerClient(app);
    const results = await Promise.all([
      c.post('/transactions', expense).set('Idempotency-Key', 'key-race-00001'),
      c.post('/transactions', expense).set('Idempotency-Key', 'key-race-00001'),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(expect.arrayContaining([201]));
    expect(results.every((r) => [201, 409].includes(r.status))).toBe(true);
    const list = (await c.get('/transactions').expect(200)).body;
    expect(list.items).toHaveLength(1);
  });

  it('refuses to reuse a key for different details', async () => {
    const c = await registerClient(app);
    await c.post('/transactions', expense).set('Idempotency-Key', 'key-reuse-0001').expect(201);
    await c.post('/transactions', { ...expense, amount: '999' }).set('Idempotency-Key', 'key-reuse-0001').expect(422);
  });

  it('frees the key when the request fails, so a corrected retry works', async () => {
    const c = await registerClient(app);
    await c.post('/transactions', { ...expense, amount: '-5' }).set('Idempotency-Key', 'key-retry-0001').expect(400);
    await c.post('/transactions', { ...expense, amount: '-5' }).set('Idempotency-Key', 'key-retry-0001').expect(400);
  });

  it('keeps keys private to each user', async () => {
    const a = await registerClient(app);
    const b = await registerClient(app);
    const first = await a.post('/transactions', expense).set('Idempotency-Key', 'key-shared-0001').expect(201);
    const other = await b.post('/transactions', expense).set('Idempotency-Key', 'key-shared-0001').expect(201);
    expect(other.body.id).not.toBe(first.body.id);
  });

  it('still allows two separate, intentional identical expenses without a key', async () => {
    const c = await registerClient(app);
    await c.post('/transactions', expense).expect(201);
    await c.post('/transactions', expense).expect(201);
    expect((await c.get('/transactions').expect(200)).body.items).toHaveLength(2);
  });
});
