import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { createApp, registerClient, uniqueEmail } from './helpers';

const CLIENT_ID = 'test-client.apps.googleusercontent.com';
const WEB = 'http://localhost:5173';

function idToken(claims: Record<string, unknown>): string {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  return `${enc({ alg: 'RS256' })}.${enc({ iss: 'https://accounts.google.com', aud: CLIENT_ID, iat: now, exp: now + 3600, email_verified: true, ...claims })}.sig`;
}

describe('Google sign-in (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let fetchSpy: jest.SpyInstance;

  beforeAll(async () => {
    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
    process.env.GOOGLE_CLIENT_SECRET = 'test-secret';
    app = await createApp();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    await app.close();
  });
  beforeEach(() => {
    fetchSpy = jest.spyOn(global, 'fetch');
  });
  afterEach(() => fetchSpy.mockRestore());

  /** Runs the redirect round trip with Google's token endpoint answering with the given claims. */
  async function signIn(claims: { sub: string; email: string; name?: string; email_verified?: boolean }) {
    const agent = request.agent(app.getHttpServer());
    const start = await agent.get('/auth/google').expect(302);
    const google = new URL(start.headers.location);
    expect(google.origin).toBe('https://accounts.google.com');
    const state = google.searchParams.get('state')!;
    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ id_token: idToken({ nonce: google.searchParams.get('nonce'), ...claims }) }), { status: 200 }));
    const callback = await agent.get(`/auth/google/callback?code=one-time-code&state=${encodeURIComponent(state)}`).expect(302);
    return { agent, location: callback.headers.location as string, cookies: String(callback.headers['set-cookie']) };
  }

  it('says Google sign-in is available', async () => {
    const res = await request(app.getHttpServer()).get('/auth/providers').expect(200);
    expect(res.body).toEqual({ google: true });
  });

  it('sends the browser to Google with PKCE, state and nonce, in a signed HTTP-only cookie', async () => {
    const res = await request(app.getHttpServer()).get('/auth/google').expect(302);
    const url = new URL(res.headers.location);
    expect(url.searchParams.get('client_id')).toBe(CLIENT_ID);
    expect(url.searchParams.get('redirect_uri')).toBe(`${WEB}/api/auth/google/callback`);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('scope')).toBe('openid email profile');
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toContain('sw_oauth=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
  });

  it('creates a verified, password-less account for a new Google user and starts onboarding', async () => {
    const email = uniqueEmail('google');
    const { agent, location, cookies } = await signIn({ sub: `g-${email}`, email: email.toUpperCase(), name: 'Meera Iyer' });
    expect(location).toBe(`${WEB}/onboarding`);
    expect(cookies).toContain('sw_session=');
    const me = await agent.get('/auth/me').expect(200);
    expect(me.body.user).toMatchObject({ email, name: 'Meera Iyer', emailVerified: true, hasPassword: false, googleLinked: true });
    expect(fetchSpy.mock.calls[0][0]).toBe('https://oauth2.googleapis.com/token');
    expect(String((fetchSpy.mock.calls[0][1] as RequestInit).body)).toContain('code_verifier=');

    // The same Google account signs in to the same Walletwise account next time.
    const again = await signIn({ sub: `g-${email}`, email });
    const second = await again.agent.get('/auth/me').expect(200);
    expect(second.body.user.id).toBe(me.body.user.id);

    // Password sign-in explains how this account signs in.
    const pw = await request(app.getHttpServer()).post('/auth/login').send({ email, password: 'whatever1' }).expect(401);
    expect(pw.body.message).toContain('signs in with Google');
  });

  it('links Google to an existing verified account and keeps its password', async () => {
    const c = await registerClient(app);
    await prisma.user.update({ where: { id: c.userId }, data: { emailVerifiedAt: new Date(), onboardingCompletedAt: new Date() } });
    const { location } = await signIn({ sub: `g-${c.email}`, email: c.email });
    expect(location).toBe(`${WEB}/`);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: c.userId } });
    expect(user.googleId).toBe(`g-${c.email}`);
    expect(user.passwordHash).not.toBeNull();
    await request(app.getHttpServer()).post('/auth/login').send({ email: c.email, password: 'secret123' }).expect(200);
    const notices = await prisma.notification.findMany({ where: { userId: c.userId, title: 'Google sign-in added to your account' } });
    expect(notices).toHaveLength(1);
  });

  it('takes over an unverified account: its password stops working and its sessions end', async () => {
    const squatter = await registerClient(app);
    await signIn({ sub: `g-${squatter.email}`, email: squatter.email });
    const user = await prisma.user.findUniqueOrThrow({ where: { id: squatter.userId } });
    expect(user.passwordHash).toBeNull();
    expect(user.emailVerifiedAt).not.toBeNull();
    await squatter.get('/auth/me').expect(401);
  });

  it('refuses a second Google account for an already-linked email', async () => {
    const email = uniqueEmail('google');
    await signIn({ sub: `first-${email}`, email });
    const { location } = await signIn({ sub: `second-${email}`, email });
    expect(location).toBe(`${WEB}/login?oauth=failed`);
  });

  it('refuses a Google email Google has not verified', async () => {
    const email = uniqueEmail('google');
    const { location } = await signIn({ sub: `g-${email}`, email, email_verified: false });
    expect(location).toBe(`${WEB}/login?oauth=unverified`);
    expect(await prisma.user.findUnique({ where: { email } })).toBeNull();
  });

  it('rejects a callback whose state does not match the cookie, without calling Google', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.get('/auth/google').expect(302);
    const res = await agent.get('/auth/google/callback?code=x&state=forged').expect(302);
    expect(res.headers.location).toBe(`${WEB}/login?oauth=expired`);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('rejects a callback with no sign-in cookie', async () => {
    const res = await request(app.getHttpServer()).get('/auth/google/callback?code=x&state=y').expect(302);
    expect(res.headers.location).toBe(`${WEB}/login?oauth=expired`);
  });

  it('treats "cancel" on Google as cancelled', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.get('/auth/google').expect(302);
    const res = await agent.get('/auth/google/callback?error=access_denied').expect(302);
    expect(res.headers.location).toBe(`${WEB}/login?oauth=cancelled`);
  });

  it('lets a freshly signed-in Google-only account delete itself without a password', async () => {
    const email = uniqueEmail('google');
    const { agent } = await signIn({ sub: `g-${email}`, email });
    const me = await agent.get('/auth/me').expect(200);
    await agent.delete('/users/me').set('X-CSRF-Token', me.body.csrfToken).send({ confirmation: 'DELETE' }).expect(200);
    expect(await prisma.user.findUnique({ where: { email } })).toBeNull();
  });
});
