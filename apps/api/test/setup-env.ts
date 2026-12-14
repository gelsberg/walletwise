import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * Load .env.test with override BEFORE any app module (and Prisma, which auto-loads .env) is imported,
 * so integration tests can never touch the development database.
 */
process.env.NODE_ENV = 'test';
for (const line of readFileSync(join(__dirname, '..', '.env.test'), 'utf8').split('\n')) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
  const key = trimmed.slice(0, trimmed.indexOf('='));
  process.env[key] = trimmed.slice(trimmed.indexOf('=') + 1);
}
if (process.env.DATABASE_URL_TEST) process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
if (!/salarywise_test|_test\b|test/.test(process.env.DATABASE_URL ?? '')) {
  throw new Error('Integration tests must run against a dedicated test database');
}
