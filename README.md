# Walletwise

**Your salary deserves a strategy.**

Walletwise is a personal finance platform for students, freshers and young professionals (India-first, INR by default). It turns a monthly salary into a plan *before* the money is spent, then tracks what actually happened.

- **Smart Salary Allocation Engine** — a deterministic rules engine that reserves commitments and essentials first, then emergency savings, goals, investments (only when affordable) and spending money. Every suggestion is explained, editable and must be approved.
- **Versioned budgets** — drafts, approvals and revisions; approved budgets are never edited in place.
- **My Portfolio** — planned vs actual by category; savings and investments tracked separately from spending; unspent money is never mistaken for savings.
- **Expenses** — manual entry, quick-add, search/filters, recurring reminders, duplicate-safe CSV import.
- **Goals, investments, what-if simulator, monthly/annual reports (PDF/CSV, calendar or Indian FY), notifications.**
- **Walletwise AI** — an assistant that answers from your own records via secure server-side tools (OpenAI function calling), with a clearly labelled *basic mode* when no AI key is configured.
- Responsive, installable **PWA** (sidebar on desktop, bottom navigation on mobile).

## Stack

| Layer | Tech |
|---|---|
| Web | React 19, TypeScript, Vite 7, Tailwind CSS 4, shadcn-style components on Radix, Lucide, Recharts 3, React Router 7, TanStack Query 5, React Hook Form + Zod, vite-plugin-pwa |
| API | Node.js 22, NestJS 11 (modular monolith), Prisma 6, PostgreSQL 16, Argon2id, class-validator |
| AI | OpenAI Chat Completions with tool calling (server-side only) |
| Infra | Docker, Docker Compose, nginx, GitHub Actions |

> Versions are pinned to the latest majors verified for this build (NestJS 11, Prisma 6, Vite 7, React Router 7). Newer majors exist (NestJS 12, Prisma 7/8, Vite 8); upgrading is a deliberate, separate step.

## Repository layout

```
apps/api          NestJS API (src/modules/* = one module per domain), Prisma schema, migrations, seed, tests
apps/web          React PWA (src/features/* = one folder per screen)
docs/             API reference, architecture, budget engine, design, security, deployment
scripts/          Database backup/restore, test-DB init
docker-compose.dev.yml   Postgres for local development (port 5433)
docker-compose.yml       Full production-like stack (db + api + nginx web)
```

## Quick start (development)

Prerequisites: Node.js ≥ 20.11 (22 recommended), Docker.

```bash
npm install                                  # install all workspaces
npm run db:up                                # start PostgreSQL on localhost:5433 (+ salarywise_test DB)
cp apps/api/.env.example apps/api/.env       # then set SESSION_SECRET (openssl rand -hex 32)
npm run db:migrate                           # apply Prisma migrations
npm run db:seed                              # optional demo data (see below)
npm run dev:api                              # API  → http://localhost:4000
npm run dev:web                              # Web  → http://localhost:5173 (proxies /api → :4000)
```

**Demo account** (created by the seed, three months of history): `demo@salarywise.dev` / `Demo@12345`.

Without SMTP settings, verification and password-reset emails are printed to the API log. Without `OPENAI_API_KEY`, Walletwise AI runs in basic mode (labelled in the UI) — answers still come from your real records.

**Google sign-in (optional):** set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `apps/api/.env` and add `http://localhost:5173/api/auth/google/callback` as an authorized redirect URI on the OAuth client. Without them the "Continue with Google" button is hidden. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Commands

| Task | Command |
|---|---|
| Install dependencies | `npm install` |
| Start PostgreSQL (dev) | `npm run db:up` · stop: `npm run db:down` |
| Run migrations | `npm run db:migrate` (dev) · `npm run prisma:deploy -w apps/api` (prod) |
| Seed development data | `npm run db:seed` |
| Start API / web | `npm run dev:api` · `npm run dev:web` |
| API unit tests | `npm run test:api` |
| API integration tests (uses `salarywise_test`) | `npm run test:api:e2e` |
| Web tests | `npm run test:web` |
| Browser tests (production build, test database, your installed Chrome) | `npm run build && npm run test:e2e:browser` |
| Typecheck everything | `npm run typecheck` |
| Production builds | `npm run build` |
| Full stack in Docker | `docker compose --env-file .env.production up -d --build` |

## Tests

- **API unit (79)**: budget engine (incl. required cases ₹33k/₹15k and ₹20k/₹22k), allocation validator, goal sync, dashboard insights, net worth, unusual spending, simulator, CSV safety.
- **API integration (88)**: real Postgres: auth, CSRF/origin checks, per-account sign-in lock, password reset, account deletion, onboarding, budget draft → approve → revision history, planned vs actual, savings/investments separation, cross-user isolation (404s everywhere), idempotency, duplicate CSV imports, net worth, security notices, sample-data accounts, reports, AI tool authorization and privacy controls.
- **Web (60)**: formatting, validation, sign-in state, login/register, onboarding, expense form, dashboard states and customisation, budget allocation row behaviour.
- **Browser (8, Playwright)**: sign-up → budget → expense; sample-data account; security notice; WCAG 2.2 AA scan (axe) of 16 pages in light and dark mode plus the main dialogs; slow-4G load budget; phone layout and navigation.

## Documentation

- [docs/API.md](docs/API.md) — REST endpoints
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — modules, data model, money-flow rules, key decisions
- [docs/BUDGET_ENGINE.md](docs/BUDGET_ENGINE.md) — how allocations are calculated
- [docs/DESIGN.md](docs/DESIGN.md) — design system and chart rules
- [docs/SECURITY.md](docs/SECURITY.md) — security controls, privacy, backups
- [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md) — OWASP Top 10 review and dependency advisories
- [docs/ROADMAP.md](docs/ROADMAP.md) — product plan and what each phase delivered
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — production deployment

## Disclaimer

Walletwise provides budgeting information only. It is not investment, tax or legal advice, and projections are not guarantees.
