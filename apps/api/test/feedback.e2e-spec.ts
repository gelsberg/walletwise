import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { FEEDBACK_PROMPT_COOLDOWN_DAYS } from '../src/modules/feedback/feedback.service';
import { createApp, registerClient } from './helpers';

describe('Feedback (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
  });
  afterAll(() => app.close());

  async function onboardedClient() {
    const c = await registerClient(app);
    await prisma.user.update({ where: { id: c.userId }, data: { onboardingCompletedAt: new Date() } });
    return c;
  }

  it('requires a signed-in user and a CSRF token', async () => {
    await request(app.getHttpServer()).get('/feedback/prompt').expect(401);
    await request(app.getHttpServer()).post('/feedback').send({ message: 'Hello there' }).expect(401);
    const c = await onboardedClient();
    await c.agent.post('/feedback').send({ message: 'No CSRF token' }).expect(403);
  });

  it('does not ask before onboarding is complete', async () => {
    const c = await registerClient(app);
    expect((await c.get('/feedback/prompt').expect(200)).body).toEqual({ show: false });
  });

  it('asks once, then waits out the cooldown after a dismissal', async () => {
    const c = await onboardedClient();
    expect((await c.get('/feedback/prompt').expect(200)).body).toEqual({ show: true });

    await c.post('/feedback/prompt/dismiss').expect(200);
    expect((await c.get('/feedback/prompt').expect(200)).body).toEqual({ show: false });

    const past = new Date(Date.now() - (FEEDBACK_PROMPT_COOLDOWN_DAYS + 1) * 24 * 60 * 60 * 1000);
    await prisma.user.update({ where: { id: c.userId }, data: { feedbackPromptedAt: past } });
    expect((await c.get('/feedback/prompt').expect(200)).body).toEqual({ show: true });
  });

  it('stores feedback for the signed-in user, stops asking, and includes it in the data export', async () => {
    const c = await onboardedClient();
    const res = await c
      .post('/feedback', { area: 'BUDGET', message: '  Let me copy last month’s budget.  ', page: '/budget' })
      .expect(201);
    expect(res.body).toMatchObject({ area: 'BUDGET', message: 'Let me copy last month’s budget.', page: '/budget' });

    const stored = await prisma.feedback.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(stored.userId).toBe(c.userId);
    expect((await c.get('/feedback/prompt').expect(200)).body).toEqual({ show: false });

    const audit = await prisma.auditLog.findFirstOrThrow({ where: { userId: c.userId, action: 'feedback.submitted' } });
    expect(JSON.stringify(audit.metadata)).not.toContain('copy last month');

    const exported = await c.get('/users/me/export').expect(200);
    expect(JSON.parse(exported.text).feedback).toHaveLength(1);
  });

  it('validates input', async () => {
    const c = await onboardedClient();
    await c.post('/feedback', { message: 'ok' }).expect(400);
    await c.post('/feedback', { message: 'x'.repeat(2001) }).expect(400);
    await c.post('/feedback', { message: 'Valid message', area: 'NOT_AN_AREA' }).expect(400);
    await c.post('/feedback', { message: 'Valid message', page: 'https://evil.example/' }).expect(400);
    // The owner always comes from the session, never the body.
    await c.post('/feedback', { message: 'Valid message', userId: '00000000-0000-0000-0000-000000000000' }).expect(400);
    await c.post('/feedback', { message: 'Area is optional' }).expect(201);
  });
});
