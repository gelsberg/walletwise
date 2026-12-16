import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { MailService } from '../src/mail/mail.service';
import { createApp, registerClient, uniqueEmail } from './helpers';

describe('Authentication (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let mail: MailService;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    mail = app.get(MailService);
  });
  afterAll(() => app.close());

  it('registers with an HTTP-only session cookie and an Argon2id hash', async () => {
    const email = uniqueEmail();
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ name: 'Priya Sharma', email, password: 'secret123' })
      .expect(201);
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toContain('sw_session=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(res.body.user).toMatchObject({ email, name: 'Priya Sharma', emailVerified: false, onboardingCompleted: false });
    expect(res.body.user.passwordHash).toBeUndefined();
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.passwordHash?.startsWith('$argon2id$')).toBe(true);
  });

  it('rejects duplicate emails, weak passwords and invalid input', async () => {
    const c = await registerClient(app);
    await request(app.getHttpServer()).post('/auth/register').send({ name: 'Dup', email: c.email, password: 'secret123' }).expect(409);
    const weak = await request(app.getHttpServer()).post('/auth/register').send({ name: 'Weak', email: uniqueEmail(), password: 'short' }).expect(400);
    expect(weak.body.message).toBe('Validation failed');
    await request(app.getHttpServer()).post('/auth/register').send({ name: 'X', email: 'not-an-email', password: 'secret123', isAdmin: true }).expect(400);
  });

  it('logs in, rejects wrong passwords generically, and logs out', async () => {
    const c = await registerClient(app);
    const bad = await request(app.getHttpServer()).post('/auth/login').send({ email: c.email, password: 'wrong-pass1' }).expect(401);
    const missing = await request(app.getHttpServer()).post('/auth/login').send({ email: uniqueEmail(), password: 'wrong-pass1' }).expect(401);
    expect(bad.body.message).toBe(missing.body.message);

    const agent = request.agent(app.getHttpServer());
    const login = await agent.post('/auth/login').send({ email: c.email.toUpperCase(), password: c.password }).expect(200);
    await agent.get('/auth/me').expect(200);
    await agent.post('/auth/logout').set('X-CSRF-Token', login.body.csrfToken).expect(200);
    await agent.get('/auth/me').expect(401);
  });

  it('blocks unauthenticated access to private routes', async () => {
    for (const url of ['/salary', '/budgets', '/transactions', '/goals', '/portfolio/2026/1', '/analytics/dashboard', '/assistant/conversations']) {
      await request(app.getHttpServer()).get(url).expect(401);
    }
  });

  it('requires the CSRF token for state-changing requests', async () => {
    const c = await registerClient(app);
    await c.agent.patch('/users/me').send({ name: 'No Token' }).expect(403);
    await c.agent.patch('/users/me').set('X-CSRF-Token', 'wrong-token-wrong-token-wrong-token-xx').send({ name: 'Bad' }).expect(403);
    await c.patch('/users/me', { name: 'With Token' }).expect(200);
  });

  it('rejects state-changing requests from foreign origins', async () => {
    const c = await registerClient(app);
    await c.agent.patch('/users/me').set('Origin', 'https://evil.example').set('X-CSRF-Token', c.csrf).send({ name: 'Evil' }).expect(403);
  });

  it('resets a password with a single-use token and signs out other sessions', async () => {
    const c = await registerClient(app);
    await request(app.getHttpServer()).post('/auth/forgot-password').send({ email: c.email }).expect(202);
    // Unknown emails get the same response (no account enumeration).
    await request(app.getHttpServer()).post('/auth/forgot-password').send({ email: uniqueEmail() }).expect(202);
    const message = [...mail.outbox].reverse().find((m) => m.to === c.email && m.subject.includes('Reset'));
    const token = decodeURIComponent(/token=([^\s]+)/.exec(message!.text)![1]);

    await request(app.getHttpServer()).post('/auth/reset-password').send({ token, password: 'newpass456' }).expect(200);
    await request(app.getHttpServer()).post('/auth/reset-password').send({ token, password: 'another789' }).expect(400);
    await c.get('/auth/me').expect(401); // old session revoked
    await request(app.getHttpServer()).post('/auth/login').send({ email: c.email, password: 'newpass456' }).expect(200);
  });

  it('verifies email addresses', async () => {
    const c = await registerClient(app);
    const message = [...mail.outbox].reverse().find((m) => m.to === c.email && m.subject.includes('Verify'));
    const token = decodeURIComponent(/token=([^\s]+)/.exec(message!.text)![1]);
    await request(app.getHttpServer()).post('/auth/verify-email').send({ token }).expect(200);
    const me = await c.get('/auth/me').expect(200);
    expect(me.body.user.emailVerified).toBe(true);
  });

  it('exports all data and deletes the account permanently', async () => {
    const c = await registerClient(app);
    await c.post('/salary', { year: 2026, month: 1, takeHomeAmount: '25000' }).expect(201);
    const exported = await c.get('/users/me/export').expect(200);
    expect(exported.body.salaryRecords).toHaveLength(1);
    expect(JSON.stringify(exported.body)).not.toContain('passwordHash');

    await c.delete('/users/me', { password: 'wrong', confirmation: 'DELETE' }).expect(400);
    await c.delete('/users/me', { password: c.password, confirmation: 'DELETE' }).expect(200);
    expect(await prisma.user.findUnique({ where: { email: c.email } })).toBeNull();
    expect(await prisma.salaryRecord.count({ where: { userId: c.userId } })).toBe(0);
  });
});
