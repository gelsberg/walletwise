import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end browser tests. They run the production build the way Render does (one server, the
 * API under /api, the web app on the same origin) against the dedicated TEST database, in the
 * Chrome already installed on the machine (no browser download).
 *
 *   npm run build && npm run test:e2e:browser
 */
const PORT = 4300;
const testEnv = Object.fromEntries(
  readFileSync(join(__dirname, 'apps/api/.env.test'), 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
);
if (!/test/.test(testEnv.DATABASE_URL ?? '')) throw new Error('Browser tests must use the test database');

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    channel: 'chrome',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel: 'chrome' }, testIgnore: /mobile\.spec/ },
    { name: 'mobile', use: { ...devices['Pixel 7'], channel: 'chrome' }, testMatch: /mobile\.spec/ },
  ],
  webServer: {
    command: 'node dist/main.js',
    cwd: join(__dirname, 'apps/api'),
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      ...testEnv,
      PORT: String(PORT),
      WEB_DIST_DIR: '../web/dist',
      WEB_APP_URL: `http://127.0.0.1:${PORT}`,
      COOKIE_SECURE: 'false',
    },
  },
});
