import { INestApplication } from '@nestjs/common';
import { Client, createApp, now, registerClient } from './helpers';

const n = (v: string) => Number(v);

async function setUp(c: Client) {
  await c
    .post('/onboarding', {
      name: 'Riya',
      currency: 'INR',
      profile: { livingSituation: 'SHARED', salaryStability: 'STABLE', transportMode: 'PUBLIC_TRANSPORT' },
      salary: { year: now.year, month: now.month, amountBasis: 'TAKE_HOME', takeHomeAmount: '50000' },
      commitments: [{ name: 'Rent', type: 'RENT', kind: 'FIXED', amount: '12000', frequency: 'MONTHLY' }],
    })
    .expect(200);
  return (await c.post('/budgets/generate', { year: now.year, month: now.month }).expect(200)).body;
}

describe('Goals flow into the budget planner (e2e)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('leaves almost nothing unallocated in a generated budget', async () => {
    const c = await registerClient(app);
    const plan = await setUp(c);
    expect(n(plan.draftVersion.unallocated)).toBeGreaterThanOrEqual(0);
    expect(n(plan.draftVersion.unallocated)).toBeLessThan(500);
    expect(plan.draftVersion.allocations.map((a: { label: string }) => a.label)).toContain('Flexible spending');
  });

  it('adds a new goal to an open draft in place', async () => {
    const c = await registerClient(app);
    const plan = await setUp(c);
    const goal = (await c.post('/goals', { name: 'New laptop', type: 'GADGET', targetAmount: '60000', monthlyTarget: '4000' }).expect(201)).body;
    expect(goal.budgetUpdates).toEqual([expect.objectContaining({ planId: plan.id, target: 'draft', outcome: 'added', amount: '4000.00' })]);
    const after = (await c.get(`/budgets/${plan.id}`).expect(200)).body;
    expect(after.draftVersion.id).toBe(plan.draftVersion.id);
    const row = after.draftVersion.allocations.find((a: { savingsGoalId: string }) => a.savingsGoalId === goal.id);
    expect(row).toMatchObject({ label: 'Goal: New laptop', amount: '4000.00', kind: 'SAVINGS' });
    expect(n(after.draftVersion.totalAllocated)).toBeLessThanOrEqual(50000);
  });

  it('adds a goal to an approved budget as a new approved version, keeping the old one', async () => {
    const c = await registerClient(app);
    const plan = await setUp(c);
    const approved = (await c.post(`/budgets/${plan.id}/approve`).expect(200)).body;
    const goal = (await c.post('/goals', { name: 'Goa trip', type: 'TRAVEL', targetAmount: '24000', monthlyTarget: '3000' }).expect(201)).body;
    expect(goal.budgetUpdates[0]).toMatchObject({ target: 'approved', outcome: 'added' });
    const after = (await c.get(`/budgets/${plan.id}`).expect(200)).body;
    expect(after.approvedVersion.versionNumber).toBe(approved.approvedVersion.versionNumber + 1);
    expect(after.approvedVersion.note).toContain('Goa trip');
    expect(after.approvedVersion.allocations.some((a: { savingsGoalId: string }) => a.savingsGoalId === goal.id)).toBe(true);
    expect(after.versions.find((v: { versionNumber: number }) => v.versionNumber === approved.approvedVersion.versionNumber).status).toBe('SUPERSEDED');
  });

  it('respects addToBudget: false', async () => {
    const c = await registerClient(app);
    await setUp(c);
    const goal = (await c.post('/goals', { name: 'Someday car', type: 'VEHICLE', targetAmount: '500000', addToBudget: false }).expect(201)).body;
    expect(goal.budgetUpdates).toEqual([]);
  });

  it('takes a deleted goal out of the budget and returns its money to flexible spending', async () => {
    const c = await registerClient(app);
    const plan = await setUp(c);
    const goal = (await c.post('/goals', { name: 'Course', type: 'EDUCATION', targetAmount: '20000', monthlyTarget: '2000' }).expect(201)).body;
    const flexBefore = (await c.get(`/budgets/${plan.id}`)).body.draftVersion.allocations.find((a: { label: string }) => a.label === 'Flexible spending');
    const removed = (await c.delete(`/goals/${goal.id}/permanent`).expect(200)).body;
    expect(removed.budgetUpdates[0]).toMatchObject({ outcome: 'removed' });
    const after = (await c.get(`/budgets/${plan.id}`)).body.draftVersion;
    expect(after.allocations.some((a: { label: string }) => a.label === 'Goal: Course')).toBe(false);
    const flexAfter = after.allocations.find((a: { label: string }) => a.label === 'Flexible spending');
    expect(n(flexAfter.amount) - n(flexBefore?.amount ?? '0')).toBe(2000);
  });
});
