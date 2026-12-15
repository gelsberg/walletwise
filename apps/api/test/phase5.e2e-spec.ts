import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { DemoService } from '../src/modules/demo/demo.service';
import { createApp } from './helpers';

describe('Phase 5: sample-data accounts (e2e)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createApp();
  });
  afterAll(async () => {
    await app.close();
  });

  const startDemo = async () => {
    const agent = request.agent(app.getHttpServer());
    const res = await agent.post('/auth/demo').expect(201);
    return { agent, csrf: res.body.csrfToken as string, user: res.body.user };
  };

  it('starts a labelled, signed-in account full of sample data', async () => {
    const { agent, user } = await startDemo();
    expect(user).toMatchObject({ isDemo: true, onboardingCompleted: true, emailVerified: true });
    expect(user.email).toMatch(/@demo\.walletwise\.invalid$/);
    const hours = (Date.parse(user.demoExpiresAt) - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThanOrEqual(24);

    const d = (await agent.get('/analytics/dashboard').expect(200)).body;
    expect(d.isNewUser).toBe(false);
    expect(d.snapshot.budget.status).toBe('APPROVED');
    expect(d.goals.length).toBeGreaterThan(0);
    expect(d.netWorth).toMatchObject({ hasItems: true, netWorth: '168700.00' });
  }, 30000);

  it('has no password: password changes are refused and reset emails are never sent', async () => {
    const { agent, csrf, user } = await startDemo();
    const res = await agent.post('/auth/change-password').set('X-CSRF-Token', csrf).send({ currentPassword: 'anything1', newPassword: 'newpass456' }).expect(400);
    expect(res.body.message).toMatch(/sample account/);
    await request(app.getHttpServer()).post('/auth/forgot-password').send({ email: user.email }).expect(202);
    const tokens = await app.get(PrismaService).authToken.count({ where: { userId: user.id, type: 'PASSWORD_RESET' } });
    expect(tokens).toBe(0);
  }, 30000);

  it('is deleted with everything in it on sign-out', async () => {
    const { agent, csrf, user } = await startDemo();
    await agent.post('/auth/logout').set('X-CSRF-Token', csrf).expect(200);
    const prisma = app.get(PrismaService);
    expect(await prisma.user.findUnique({ where: { id: user.id } })).toBeNull();
    expect(await prisma.transaction.count({ where: { userId: user.id } })).toBe(0);
  }, 30000);

  it('is deleted when it expires, and other accounts are untouched', async () => {
    const { user } = await startDemo();
    const prisma = app.get(PrismaService);
    await prisma.user.update({ where: { id: user.id }, data: { demoExpiresAt: new Date(Date.now() - 1000) } });
    const before = await prisma.user.count({ where: { demoExpiresAt: null } });
    expect(await app.get(DemoService).purgeExpired()).toBeGreaterThanOrEqual(1);
    expect(await prisma.user.findUnique({ where: { id: user.id } })).toBeNull();
    expect(await prisma.user.count({ where: { demoExpiresAt: null } })).toBe(before);
  }, 30000);

  it('locks sign-in for an account after 10 failed attempts, whatever the IP', async () => {
    const agent = request.agent(app.getHttpServer());
    const email = `lock.${Date.now()}@example.com`;
    await agent.post('/auth/register').send({ name: 'Lock', email, password: 'secret123' }).expect(201);
    for (let i = 0; i < 10; i++) await request(app.getHttpServer()).post('/auth/login').send({ email, password: 'wrong-pass1' }).expect(401);
    const locked = await request(app.getHttpServer()).post('/auth/login').send({ email, password: 'secret123' }).expect(429);
    expect(locked.body.message).toMatch(/Wait 15 minutes/);
  }, 30000);
});
