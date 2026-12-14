import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { todayInZone, yearMonthOf, addMonths } from '../src/common/utils/period';

export async function createApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  return app;
}

export const now = yearMonthOf(todayInZone('Asia/Kolkata'));
export const prev = addMonths(now, -1);
export const today = todayInZone('Asia/Kolkata').toISOString().slice(0, 10);
export function dateIn(ym: { year: number; month: number }, day: number): string {
  return `${ym.year}-${String(ym.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

let counter = 0;
export function uniqueEmail(prefix = 'user'): string {
  counter += 1;
  return `${prefix}.${Date.now()}.${counter}.${Math.random().toString(36).slice(2, 7)}@example.com`;
}

/** An authenticated client: cookie jar + CSRF header on every state-changing call. */
type TestAgent = ReturnType<typeof request.agent>;

export class Client {
  csrf = '';
  userId = '';
  constructor(readonly agent: TestAgent) {}

  get(url: string) {
    return this.agent.get(url);
  }
  post(url: string, body?: object) {
    return this.agent.post(url).set('X-CSRF-Token', this.csrf).send(body ?? {});
  }
  patch(url: string, body?: object) {
    return this.agent.patch(url).set('X-CSRF-Token', this.csrf).send(body ?? {});
  }
  delete(url: string, body?: object) {
    return this.agent.delete(url).set('X-CSRF-Token', this.csrf).send(body ?? {});
  }
}

export async function registerClient(app: INestApplication, name = 'Test User', password = 'secret123'): Promise<Client & { email: string; password: string }> {
  const agent = request.agent(app.getHttpServer());
  const email = uniqueEmail();
  const res = await agent.post('/auth/register').send({ name, email, password }).expect(201);
  const client = new Client(agent) as Client & { email: string; password: string };
  client.csrf = res.body.csrfToken;
  client.userId = res.body.user.id;
  client.email = email;
  client.password = password;
  return client;
}

/** A user with salary + commitments for the current month (Test case 1 setup). */
export async function seedSalaryAndCommitments(c: Client, takeHome = '33000', ym = now) {
  await c.post('/salary', { year: ym.year, month: ym.month, amountBasis: 'TAKE_HOME', takeHomeAmount: takeHome }).expect(201);
}
