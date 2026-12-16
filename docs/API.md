# Walletwise REST API

Base URL: `/api` through the web app's proxy (dev: Vite, prod: nginx), or the API origin directly (`http://localhost:4000`).

## Conventions

- **Auth**: an HTTP-only `sw_session` cookie set by `/auth/login` or `/auth/register`. Send requests with credentials.
- **CSRF**: every authenticated `POST/PATCH/PUT/DELETE` must send `X-CSRF-Token` (returned by `/auth/login`, `/auth/register`, `/auth/me`). State-changing requests from non-allow-listed `Origin`s are rejected.
- **User identity** always comes from the session. Request bodies containing unknown fields (e.g. `userId`) are rejected with `400`.
- **Money** is a decimal **string** in responses (`"33000.00"`). Requests accept a number or string with ≤ 2 decimals.
- **Dates** are `YYYY-MM-DD`; months are `1-12`. Future-dated expenses/contributions are rejected (Asia/Kolkata "today").
- **Errors**: `{ statusCode, error, message, details?, path, timestamp }`. Validation errors: `message: "Validation failed"`, `details: string[]`. Records belonging to other users return `404`.
- **Pagination**: `?page=1&pageSize=20` → `{ items, total, page, pageSize, totalPages }`.
- **Rate limits**: default 120 req/min/IP; login/register/reset 10/min; AI chat 20/min. `429` when exceeded.

## Health
| Method | Path | Notes |
|---|---|---|
| GET | `/health` | Public. DB connectivity. |

## Auth
| Method | Path | Body / notes |
|---|---|---|
| POST | `/auth/register` | `{ name, email, password }` → `{ user, csrfToken }`, sets cookie, sends verification email |
| POST | `/auth/login` | `{ email, password }` → `{ user, csrfToken }` |
| POST | `/auth/logout` | Ends the current session |
| GET | `/auth/me` | `{ user, csrfToken }` |
| POST | `/auth/forgot-password` | `{ email }` → always `202` (no account enumeration) |
| POST | `/auth/reset-password` | `{ token, password }` — single-use, 1 h; signs out all sessions |
| POST | `/auth/verify-email` | `{ token }` — single-use, 48 h |
| POST | `/auth/resend-verification` | |
| POST | `/auth/change-password` | `{ currentPassword, newPassword }` — signs out other sessions |
| GET | `/auth/sessions` · DELETE `/auth/sessions/:id` | Session management |
| GET | `/auth/providers` | `{ google: boolean }` — whether "Continue with Google" is set up |
| GET | `/auth/google` | Browser navigation only: sets a short-lived signed `sw_oauth` cookie and redirects to Google (`404` when Google isn't configured) |
| GET | `/auth/google/callback` | Google's redirect target. On success sets `sw_session` and redirects to `/` (or `/onboarding`); on failure to `/login?oauth=cancelled\|expired\|unverified\|failed` |

`user` includes `hasPassword` (false for Google-only accounts) and `googleLinked`. Google-only accounts delete themselves with `{ confirmation: "DELETE" }` (no password) within 15 minutes of signing in.

## Users, profile, preferences, onboarding
| Method | Path | Notes |
|---|---|---|
| GET/PATCH | `/users/me` | `{ name }` |
| GET | `/users/me/export` | Full JSON export (download) |
| DELETE | `/users/me` | `{ password, confirmation: "DELETE" }` — permanent cascade delete |
| GET/PATCH | `/profile` | `dateOfBirth` (YYYY-MM-DD; sets `ageRange`), `country` (ISO alpha-2), `stateCode` (server stores the name in `state`; cleared when the country changes), `city`, `phone` (any international format in, E.164 out), employment, occupation, income type, pay day, stability, living situation, food/entertainment/shopping levels, transport |
| GET/PATCH | `/preferences` | Currency (any ISO 4217 code), year basis (`CALENDAR`/`INDIAN_FY`), AI privacy toggles, notification toggles, `budgetAlertLevels` (1–4 values, 50–99; each fires one category alert per month, only the highest crossed; `budgetThresholdPercent` mirrors the lowest) |
| GET | `/onboarding` | Status |
| POST | `/onboarding` | `{ name?, currency?, profile?, salary?, commitments?[], goals?[] }` — atomic |

## Geo reference data (public, cached 24 h)

| Method | Path | Notes |
|---|---|---|
| GET | `/geo/countries` | `[{ code, name, flag, dialCode, currency }]`, sorted by name |
| GET | `/geo/countries/:country/states` | `[{ code, name }]`; 404 for an unknown country |
| GET | `/geo/countries/:country/states/:state/cities` | `string[]`; 404 for an unknown state |

Data: Countries States Cities Database (ODbL-1.0), shipped in `@countrystatecity/countries` and read from its JSON files. Phone validation: `libphonenumber-js`.

## Salary
| Method | Path | Notes |
|---|---|---|
| GET | `/salary?year=` | History with month-over-month change |
| POST | `/salary` | `{ year, month, amountBasis: TAKE_HOME\|GROSS, takeHomeAmount? , grossAmount?, deductions?, payDate?, notes?, incomeSources?[] }`. GROSS derives take-home = gross − deductions. Duplicate month → `409` |
| GET/PATCH/DELETE | `/salary/:id` | PATCH edits that month only; DELETE blocked when the month has an approved budget |
| GET | `/salary/month/:year/:month` | `{ record \| null }` |
| GET | `/salary/defaults/:year/:month` | Prefill from the latest earlier month |
| GET | `/salary/summary?year=&basis=` | Monthly + annual totals (calendar or Indian FY) |

## Commitments & categories
| Method | Path | Notes |
|---|---|---|
| GET | `/commitments?includeArchived=` | `{ items, totals: { monthlyFixed, monthlyEstimated, monthlyTotal } }` |
| POST/PATCH | `/commitments[/:id]` | `{ name, type, kind?: FIXED\|ESTIMATED, amount, frequency?, dueDay?, startDate?, endDate?, categoryId? }` |
| DELETE | `/commitments/:id` | Archives (history kept) |
| GET | `/categories?kind=` | System + custom categories |
| GET | `/categories/suggest?q=` | `{ suggestion: { categoryId, source: history\|keyword, basedOn } \| null }` — the user's own past expenses first (exact description/merchant counts most), then a built-in keyword list (`category-suggest.ts`) |
| POST/PATCH/DELETE | `/categories[/:id]` | Custom categories only (delete = archive) |

## Budgets
| Method | Path | Notes |
|---|---|---|
| POST | `/budgets/copy-previous` | `{ year, month }` — draft from the previous month's approved budget at this month's income; finished goals left out; warns `COPIED_OVER_INCOME` (critical) or `UNALLOCATED_BALANCE`. `422` without salary or without a previous approved budget |
| POST | `/budgets/generate` | `{ year, month }` — new plan/draft, or replaces the open draft, or creates a new draft beside an approved version. Requires salary (`422`) |
| GET | `/budgets?year=` | Plans with status/version summary |
| GET | `/budgets/month/:year/:month` | `{ budget \| null }` |
| GET | `/budgets/:id` | `{ approvedVersion, draftVersion, versions[] }` (each version has allocations + validation `summary`) |
| GET | `/budgets/:id/versions/:versionId` | Any historical version |
| PATCH | `/budgets/:id` | **Save draft**: `{ allocations: [{ id?, categoryId, label, kind, amount, isSelected, exclusionReason?, savingsGoalId? }], note? }`. Mandatory rows cannot be removed (`400`). Approved-only plans → `409` |
| POST | `/budgets/:id/preview` | Same body; returns live totals + errors/warnings, saves nothing |
| POST | `/budgets/:id/regenerate` | Fresh engine suggestions |
| POST | `/budgets/:id/restore` | Reset draft to original suggestions |
| POST | `/budgets/:id/approve` | `422` with `details` summary if over-allocated or a mandatory row is unticked without a reason; `409` if income changed since generation (draft is refreshed) |
| POST | `/budgets/:id/revisions` | New draft copied from the approved version |
| DELETE | `/budgets/:id/draft` | Discard the draft |

## Portfolio & analytics
| Method | Path | Notes |
|---|---|---|
| GET | `/portfolio/:year/:month` | Income, budget status, totals (planned/actual expenses, savings, investments, remaining, left in account), category rows, savings rows, health |
| GET | `/portfolio/:year?basis=` | Month-by-month for calendar or Indian FY |
| GET | `/analytics/dashboard?year=&month=` | Snapshot + 6-month trend + categories + goals + recent expenses, plus `insights[]` (`{ id, tone: good\|warning\|info, text, link? }`, from `dashboard-insights.ts`; this month so far vs last month up to the same day, changes under ₹500 or 20% left out), `upcoming[]` (recurring payments and fixed monthly commitments with a due day, next 14 days, current month only) `lastMonth` (a review of the previous month, first 7 days of a month only), `netWorth` (`{ hasItems, assets, liabilities, netWorth, change, staleCount }`) and `layout` (`{ order, hidden }`, the user's saved card order and hidden cards) |
| GET | `/analytics/monthly?period=` | Totals + comparison with previous equal period |
| GET | `/analytics/categories?period=` | Spending by category |
| GET | `/analytics/trends?period=` | Monthly series |
| GET | `/analytics/yearly?year=&basis=` | |

`period` = `this_month | previous_month | last_3_months | last_6_months | this_year | this_financial_year | custom` (custom: `from=YYYY-MM&to=YYYY-MM`, ≤ 60 months).

## Expenses
| Method | Path | Notes |
|---|---|---|
| GET | `/transactions` | Filters: `year, month, from, to, categoryId, paymentMethod, type, search, minAmount, maxAmount, recurringOnly, sortBy=date\|amount\|createdAt, sortOrder`; returns `totals` for the filtered set |
| POST | `/transactions` | `{ amount, categoryId, date, description, merchant?, paymentMethod?, type?: EXPENSE\|REFUND, isRecurring?, recurrenceFrequency? }` |
| GET/PATCH/DELETE | `/transactions/:id` | DELETE is a soft delete |
| POST | `/transactions/import?dryRun=true` | `multipart/form-data` field `file` (.csv ≤ 1 MB). Returns importable/duplicates/skipped/errors + preview |
| GET | `/transactions/import/template` | CSV template |
| GET/POST | `/recurring` · PATCH/DELETE `/recurring/:id` | Recurring templates (DELETE deactivates) |
| POST | `/recurring/:id/log` | `{ date?, amount? }` — records the due payment as an expense and schedules the next |

## Goals & investments
| Method | Path | Notes |
|---|---|---|
| GET | `/goals?status=` | With progress, monthly target, estimated completion |
| POST | `/goals` | `{ name, type, targetAmount, monthlyTarget?, targetDate?, priority?, initialSaved?, addToBudget? }` (initialSaved = opening balance, not counted as a month's savings; addToBudget defaults to true). Response includes `budgetUpdates[]` |
| GET/PATCH/DELETE | `/goals/:id` | DELETE archives. PATCH of amount/date/status and DELETE return `budgetUpdates[]` |
| DELETE | `/goals/:id/permanent` | Permanently deletes the goal and its contributions (they stop counting as savings). It is first taken out of this and later months' budgets (money returns to Flexible spending). |
| POST | `/goals/:id/complete` | Also takes the goal out of current and future budgets |

**Goals ↔ budgets.** Creating, re-pacing, completing, archiving or deleting a goal updates the budgets for the current month and any later month that has one, without regenerating them. An open draft is edited in place; an approved budget gets a new approved version whose `note` says what changed (the previous version is kept as `SUPERSEDED`). Money for a goal comes from unallocated money, then Flexible spending, then Extra savings — never from commitments. Each `budgetUpdates[]` item: `{ planId, year, month, label, target: draft|approved, outcome: added|increased|decreased|removed|no_room, amount, requested }`.
| POST | `/goals/:id/contributions` | `{ amount, date, type?: CONTRIBUTION\|WITHDRAWAL, note? }` |
| DELETE | `/goals/:id/contributions/:contributionId` | |
| GET | `/investments?year=&month=` | `{ items, total, byInstrument }` |
| POST/PATCH/DELETE | `/investments[/:id]` | `{ instrument, name, amount, date, note? }` |
| GET | `/net-worth` | `{ currency, totals: { assets, liabilities, netWorth }, change: { amount, since } \| null, history[] (12 months, months without changes carry the last total), items[] (with `stale` after 90 days), fromRecords: { goalSavings, investmentContributions, loans[] } }` |
| POST | `/net-worth/items` | `{ kind: ASSET\|LIABILITY, category, name, value (≥ 0), valuedOn?, note? }`; category must match kind; idempotent; max 100 items |
| PATCH/DELETE | `/net-worth/items/:id` | `{ category?, name?, value?, valuedOn?, note? }`; a new value without a date counts as today's. Each change rewrites this month's snapshot |

## Simulator (read-only)
| Method | Path | Body |
|---|---|---|
| POST | `/simulator/budget` | `{ year?, month?, salaryChange?, rentChange?, categoryChanges?: [{ categoryId, change }], extraMonthlySavings?, oneTimePurchase?: { amount, label? }, focusGoalId? }` (signed amounts allowed) |
| POST | `/simulator/savings` | `{ monthlyAmount, months, startingAmount?, annualReturnPercent? (0–15, illustrative), goalId? }` |

## Assistant
| Method | Path | Notes |
|---|---|---|
| GET | `/assistant/status` | `{ enabled, mode: ai\|basic, model }` |
| POST | `/assistant/chat` | `{ message, conversationId? }` → `{ conversationId, message: { content, toolsUsed, mode } }`. `403` if AI disabled in preferences |
| GET | `/assistant/insights` | Deterministic spending insights |
| GET | `/assistant/conversations` · GET/DELETE `/assistant/conversations/:id` · DELETE `/assistant/conversations` | |

## Notifications
| Method | Path | Notes |
|---|---|---|
| GET | `/notifications?unreadOnly=` | Also evaluates due reminders (idempotent) |
| GET | `/notifications/unread-count` | |
| POST | `/notifications/:id/read` · `/notifications/read-all` | |
| DELETE | `/notifications/:id` | |

## Feedback
"What would you like us to improve?" — the web app asks once after sign-in, at most every 30 days, and only after onboarding. Answers are stored in the `Feedback` table (and emailed to `FEEDBACK_EMAIL` when set).

| Method | Path | Notes |
|---|---|---|
| GET | `/feedback/prompt` | `{ show }` — true when onboarding is done and the user hasn't answered or dismissed in the last 30 days |
| POST | `/feedback/prompt/dismiss` | "Not now": restarts the 30-day cooldown |
| POST | `/feedback` | `{ message (3–2000 chars), area?: BUDGET\|EXPENSES\|GOALS_INVESTMENTS\|REPORTS\|ASSISTANT\|DESIGN\|OTHER, page?: "/app/path" }` → `201` with the stored entry; also restarts the cooldown |

## Reports
| Method | Path | Notes |
|---|---|---|
| GET | `/reports/monthly?year=&month=` | |
| GET | `/reports/yearly?year=&basis=` | |
| GET | `/reports/export?type=monthly\|yearly\|transactions&format=csv\|pdf&year=&month=&basis=` | File download (transactions: CSV only) |
