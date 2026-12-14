# Architecture

## Overview

```
Browser (React PWA) ──/api──▶ nginx (prod) / Vite proxy (dev) ──▶ NestJS API ──▶ PostgreSQL
                                                                     │
                                                                     └──▶ OpenAI (optional, server-side only)
```

A **modular monolith**: one deployable API with one module per domain, one database, no microservices.

| Module | Responsibility |
|---|---|
| `auth` | Registration, login, sessions (DB-backed, opaque cookie), CSRF token, email verification, password reset/change |
| `users`, `profiles` | Account, data export, deletion; profile, preferences, atomic onboarding |
| `categories` | System categories (provisioned on boot with fixed IDs) + user custom categories |
| `salary` | One income record per user per month + additional income sources |
| `commitments` | Fixed obligations and essential estimates (archived, never hard-deleted) |
| `budget` | Pure allocation engine + validator; plans, versions, drafts, approvals, revisions |
| `portfolio` | **The single reconciliation point**: planned vs actual for a month/year; budget health |
| `transactions` | Expenses/refunds, filters, CSV import, recurring templates |
| `savings-goals`, `investments` | Confirmed savings contributions and investment contributions |
| `analytics` | Period summaries, trends, category breakdowns, dashboard payload |
| `simulator` | Pure, read-only what-if calculations |
| `assistant` | Tool layer (user-scoped, read-only), OpenAI loop, basic mode, conversations |
| `notifications` | Idempotent alerts + daily scheduler |
| `reports` | Monthly/annual JSON, CSV and PDF |
| `audit`, `mail`, `prisma`, `config` | Cross-cutting infrastructure |

Global guards run on every request: `ThrottlerGuard` → `SessionAuthGuard` (everything private unless `@Public()`) → `CsrfGuard`. An origin-check middleware rejects foreign-origin writes. A global `ValidationPipe` whitelists and rejects unknown fields; a global exception filter returns a uniform error shape and never logs request bodies.

## Money flows (reconciliation rules)

These rules are enforced in `PortfolioService` and reused by analytics, reports, notifications and the assistant, so every screen agrees:

1. **Income** = take-home salary + additional income for that month (`SalaryRecord` + `IncomeSource`).
2. **Expenses** come only from `Transaction` (EXPENSE minus REFUND, soft-deleted rows excluded).
3. **Savings** come only from `GoalContribution` (CONTRIBUTION minus WITHDRAWAL). Opening balances (`OPENING_BALANCE`) count toward goal progress but never as a month's savings.
4. **Investments** come only from `InvestmentContribution` — never counted as consumption.
5. **Planned** figures come only from the **approved** budget version.
6. **Unspent budget is not savings.** `leftInAccount = income − expenses − savings − investments`, shown separately.

So `income = expenses + savings + investments + leftInAccount` always reconciles (asserted in the integration tests).

## Data model highlights

- All money is `NUMERIC(14,2)` (Prisma `Decimal`); arithmetic uses `decimal.js` via `common/utils/money.ts`. Floats are never used for money.
- Monthly records carry `(year, month)` alongside the date for index-friendly period queries.
- Every financial table has `userId`, a currency code and timestamps. DB `CHECK` constraints forbid negative amounts and invalid months; a partial unique index protects system category slugs.
- `BudgetPlan (user, year, month)` → `BudgetPlanVersion` (DRAFT → APPROVED → SUPERSEDED / DISCARDED) → `BudgetAllocation`. Versions store a JSON snapshot of the engine inputs, metrics, warnings and original suggestions (for "restore").
- Uniqueness: one salary record and one budget plan per user-month; `(userId, importHash)` for CSV deduplication; `(userId, dedupeKey)` for notifications.
- History preservation: commitments/categories/goals are archived (goals can also be permanently deleted on explicit, warned request), transactions and investments soft-deleted, budgets versioned. Account deletion cascades everything (right to erasure).

## Key decisions

| Decision | Why |
|---|---|
| Deterministic rules engine, not AI, computes budgets | Reproducible, explainable, testable; AI only explains |
| Server-side sessions + CSRF synchroniser token (not JWT) | Instant revocation (logout, password reset), HTTP-only cookie, no token in JS storage |
| nginx proxies `/api` on the same origin | First-party cookies with `SameSite=Lax`, no CORS in production |
| Live budget validation via `/budgets/:id/preview` | Keeps all financial maths on the server while editing stays responsive |
| One `PortfolioService` for all planned-vs-actual numbers | Dashboard, reports, alerts and AI can never disagree |
| Engine suggestions rounded down to ₹100; commitments exact | Plans never exceed income through rounding |
| AI tools take the user from the session; schemas have no user field; args are whitelisted | The model cannot request another user's data |
| Basic mode when no AI key | Core features never depend on a third-party service; responses are clearly labelled |
| Pinned majors (NestJS 11, Prisma 6, Vite 7, React Router 7) | Verified compatibility; upgrades are a deliberate step |
| `pdfkit` 0.18 | Its fontkit dependency ships CommonJS (works in Jest and Node without ESM interop) |
| PDFs print "Rs." | Built-in PDF fonts lack the ₹ glyph; avoids shipping font files |

## Frontend

- `features/*` — one folder per screen; `components/ui` — shadcn-style primitives on Radix; `components/charts` — Recharts wrappers with table views.
- Server state via TanStack Query; every write calls `invalidateFinance()` so derived views refresh.
- Forms: React Hook Form + Zod mirroring the API's rules (the API remains the authority).
- Money is displayed with `Intl.NumberFormat('en-IN')`; the client never computes financial totals.
- PWA: app shell precached; API responses are never cached by the service worker.
