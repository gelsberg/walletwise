# Walletwise roadmap: gap analysis against the product brief

Audit date: 2026-12-15. "Exists" means it's built, tested and reachable in the app today.

## Where the app already stands

| Brief area | Status | What exists | Real gaps |
|---|---|---|---|
| 3 Dashboard | Partial | Monthly statement, spending by category, goals, recent expenses, income vs spending chart, quick add, budget prompts | One-line insights vs last month ("food +15%"), biggest expenses, upcoming payments, safe-to-spend figure; hide/reorder widgets |
| 4 Expense tracking | Mostly | Add/edit/delete, 19 categories + custom, payment method, date, description, recurring templates, search + filters, CSV export, duplicate-safe CSV import | Category suggestion from the description; server-side protection against double-submits (idempotency key) |
| 5 Monthly budgeting | Exists, deeper than asked | Rules engine with explanations, per-category limits, planned vs actual, versions and approval, spending guide with daily amounts and tips, goals flow in automatically | Copy last month's budget; compare months side by side; thresholds at 70/90/100% (today: one threshold, 50–100%) |
| 6 Savings goals | Exists | Target, saved, date, monthly amount, progress, remaining, required monthly pace, contributions and withdrawals, history, auto-added to budget | Suggested monthly amount shown on the goal form before saving |
| 7 AI assistant | Exists | 10 server-side tools on the user's own data (incl. purchase affordability, savings simulation, month comparison), basic mode without an API key, privacy toggles, chat history | No OpenAI key on the live site (runs basic mode); suggested questions; always shows ₹ regardless of currency |
| 8 Recurring payments | Exists | Recurring templates (frequency, next due date, active/paused, category, payment method), fixed commitments, due reminders | Upcoming-payments view and monthly recurring total in one place |
| 9 Analytics & reports | Exists | Presets + custom month range, category breakdown, trends, monthly/annual reports, PDF and CSV, Indian FY | Budget performance over time; recurring breakdown chart |
| 10 Net worth | Exists (Phase 4) | Manual assets and liabilities, monthly snapshots, change over time, estimate labelling, starting points from goals, investments and EMIs | Values are the user's own; no bank or market data, by design |
| 11 Wallet, transfers, bills, cards, gift cards, rewards | **Not in this app** | Walletwise never moves money, by design (see Privacy policy) | See "Not recommended" below |
| 12 UI/UX | Exists | Design system (docs/DESIGN.md), light/dark, Geist typography, tabular numbers, sidebar + mobile bottom nav | Full mobile and consistency pass |
| 13 Onboarding | Exists (reworked 2026-12-15) | 6 steps, all optional except name, every answer used; "try with sample data" accounts (Phase 5) | None |
| 14 Notifications | Exists | 6 types (threshold, overspending, goal, recurring due, month-end, missing budget), per-type preferences | Unusual-spending and security-event notifications; de-duplication review |
| 15 Security | Strong base | Argon2id, HttpOnly sessions, CSRF token + origin check, rate limits, server-side validation, ownership checks with cross-user tests, audit log, password-confirmed deletion, data export | Formal OWASP Top 10 review; re-authentication before password/email-level changes |
| 16–18 Accessibility, performance, mobile | Partial | Labels, focus rings, code splitting, lazy routes, PWA | Systematic WCAG 2.2 AA audit, chart text alternatives, slow-network and mobile testing |

## Not recommended: wallet and payment modules (brief §11)

Transfers, bill payments, virtual cards, gift cards and rewards need a licensed payment partner, KYC, and real money movement. Without that, they would be simulated payments, which the brief itself rules out ("Do not create simulated payment integrations"). They would also change Walletwise's promise of never touching your money. Recommendation: don't build them. Keep Walletwise a planning and tracking tool.

## Phased plan

1. **Foundation and quality.** Mobile and accessibility pass on every page; idempotency keys on expense, income and contribution creation; consistent loading, error and empty states; ship the pending onboarding and budget work.
2. **Core money management.** Category suggestion from descriptions; copy last month's budget and compare months; 70/90/100% configurable alerts; suggested monthly amount on the goal form.
3. **Intelligence.** Dashboard insight lines from real data (vs last month, biggest expenses, upcoming payments, safe to spend); monthly health summary; assistant suggested questions, calculation breakdowns and correct currency; OpenAI key on Render (optional, paid).
4. **Advanced.** Net worth tracker; unusual-spending and security notifications; hide/reorder dashboard widgets.
5. **Polish.** Demo mode, OWASP review, end-to-end browser tests, performance on slow networks.

Each phase ends with tests, a desktop and mobile check, and a summary of what changed and what's left.

## Progress

### Phase 1, done 2026-12-15
- **Double-submit protection.** Create endpoints (expenses, recurring templates and logging, salary, commitments, goals, contributions, investments) accept an `Idempotency-Key`. Same key and body return the first result; the same key with a different body is refused (422); a request still in progress returns 409; failures release the key. Keys are per user and kept 24 h. Every create form sends one key per opening, and logging a recurring payment uses a key per item and due date. Covered by `test/idempotency.e2e-spec.ts` and a double-click web test.
- **Mobile.** Every page was checked at 390 px for sideways scrolling, unlabelled fields, unnamed buttons and heading order. Fixed: My Portfolio (948 px wide) and What-if simulator (538 px) scrolled sideways, because grids without a column template grew to fit wide tables (fixed globally in `index.css`); the phone header crowded out the logo (the duplicate Settings icon is now hidden on phones, where it's in the account menu).
- **Accessibility.** Card titles are now `h2` (pages jumped from h1 to h3); Walletwise AI had no `h1`; a simulator amount field had no label.
- **Reliability.** API requests time out after 60 s with a clear message (browsers without `AbortSignal.any` keep no time limit). Loading, error and empty states were checked on every page; a route-level error screen already exists.

Still open from Phase 1: a full screen-reader pass and colour-contrast measurement (planned with the Phase 5 audit).

### Phase 2, done 2026-12-15
- **Category suggestions.** `GET /categories/suggest` learns from the user's own past expenses first, then an India-first keyword list (Swiggy, Uber, Jio, Netflix, BigBasket…; whole-word matching). In the expense form, Description now comes before Category; typing fills in a suggested category with a one-line reason. It never overrides a category the person picked.
- **Copy last month's budget.** `POST /budgets/copy-previous` drafts this month from last month's approved budget at this month's income, leaves out finished goals, and warns if the copy plans more than this month's income (then it can't be approved until adjusted). The planner offers "Copy November's budget" next to "Generate budget" when last month was approved.
- **Compare months.** Budget history has a two-month comparison of spent and planned per category, biggest changes first, with an in-progress note for unfinished months. Rises and falls are marked with text and arrows, not colour alone.
- **Alert levels.** Category alerts fire at each chosen level (default 70% and 90%, choose up to four from 50–90%); only the highest level crossed alerts, once per month. 100% is the over-budget alert, which now suggests where to cover the overspend from. Alerts show amounts in the user's currency, with what's left per day.
- **Goal planning.** The goal form shows the monthly amount needed from target, amount already saved and date, with a "Use this" button. It counts months the same way the server does (the onboarding hint was off by one month; fixed).

### Phase 3, done 2026-12-15
- **Dashboard insights.** "What stands out" lists up to four plain sentences from the user's own data: overall spending vs the same point last month, the categories that changed most, spending the budget didn't plan for, and goal progress (or a goal falling behind). Comparisons are fair (this month so far vs last month up to the same day); small changes are skipped.
- **Coming up.** Recurring payments and fixed monthly commitments due in the next 14 days, with a total (duplicates by name are merged).
- **Monthly summary.** In the first week of a month, "November in review" shows income, spending vs plan, saved and savings rate, health, and categories that went over, with a link to the full report.
- **Assistant.** Every amount is in the user's currency (tools, instructions, basic mode, suggested questions). Affordability answers show the working ("Food: planned − spent = left") and, when a purchase doesn't fit, a plan to save for it over 3 or 6 months. The AI is told to show calculations and to label recorded figures vs estimates.

Not done in Phase 3: the brief's "hide or rearrange dashboard widgets" moved to Phase 4 as planned. The live site still runs the assistant in basic mode; full AI answers need an OpenAI key on Render (paid, optional).

### Phase 4, done 2026-12-15
- **Net worth.** A new Net worth page (Money section): add what you own and what you owe with a type, name, value and "as of" date. Totals, change since last month and a 12-month chart (a month without updates keeps the previous total; owned vs owed is shown instead if net worth ever goes below zero). Every figure is labelled as the user's own estimate, and values older than 3 months are flagged. Starting points come from Walletwise records: goal savings, investment contributions and loan EMIs (hidden once added). This month's snapshot is rewritten on each change; earlier months stay as they were. Included in the data export, the dashboard and the assistant (`get_net_worth`, also in basic mode).
- **Unusual spending.** Right after an expense is added: a notice if it's at least 3× the category's usual (median of the last 90 days, at least 5 past expenses), bigger than anything in that period, and the difference is at least 2% of the month's income (or 500 without income); and a "did you add this twice?" notice for an identical entry within 30 minutes. Neutral wording. Can be turned off in Settings › Notifications.
- **Security notices.** Always on, and emailed whenever email is set up: a sign-in from a browser and system not seen on the account before (accounts with no device history start a baseline instead of alerting), five failed sign-ins within 15 minutes, a password change or reset, and a data export. Devices are recorded as a short description ("Chrome on macOS") in the audit log; the privacy policy says so.
- **Dashboard layout.** "Customise dashboard" (sliders icon) shows, hides and reorders cards with switches and up/down buttons (keyboard and screen-reader friendly, moves are announced). Saved on the server per user. The month summary always comes first; cards with nothing to show step aside, and the layout never leaves a gap (two half cards share a row, the category list takes up to two cards beside it, anything alone spans the row).
- Also fixed: goal and recurring reminders showed ₹ regardless of the user's currency.

Not done in Phase 4: the new-device check compares browser and system only, so a different person using the same browser on the same kind of computer isn't flagged (IP-based checks were left out to avoid storing location data). Security emails need email (SMTP) configured on the server; the live site has none, so notices are in-app only there.

### Phase 5, done 2026-12-15
- **Fixed a sign-in bug.** Signing in, signing up or starting a sample account from a signed-out page set the session cookie but left the app showing the signed-out state, so it bounced to the welcome or sign-in page (a reload fixed it). The cache was being cleared in a way that detached the signed-in state from the app; it's now updated in place (`setSession` in `auth-context.tsx`). Found by the new browser tests; a web test now guards it.
- **Sample-data accounts.** "Try it with sample data" on the welcome, sign-in and sign-up pages opens a private, throwaway account with three months of realistic history (the same sample the dev seed uses, now in `src/modules/demo/sample-data.ts`). A banner on every page says it's sample data. It has no usable password or email, is deleted on sign-out or after 24 hours (hourly clean-up), and at most 200 can exist at once; starting one is rate-limited like sign-up.
- **Security review.** OWASP Top 10 review in `docs/SECURITY_REVIEW.md`. New: an account refuses sign-in for 15 minutes after 10 failed attempts, whatever the IP address. Dependency advisories assessed (none reachable at runtime); Prisma 7 and Zod 4 upgrades left as separate changes.
- **Browser tests.** Playwright (`npm run test:e2e:browser`) runs the production build as Render does, against the test database, in the installed Chrome: sign-up → budget → expense, the sample-data account, a security notice, a phone-size check of 7 pages, and a slow-network load.
- **Accessibility.** axe scans 16 pages in light and dark mode plus 4 dialogs against WCAG 2.2 AA. Fixed everything serious it found: muted text was 4.35:1 on tab bars (now 5.3:1), the account menu, search box and landing logo had spoken names that didn't match their visible text, the Goals tabs pointed at a panel that didn't exist, labels on elements that can't carry them, and a faint placeholder and health score.
- **Performance.** The charts library's helpers and the phone-number rules were loading on every page; they now load only where they're used. On a slow 4G connection with a slowed CPU, sign-in is ready in about 2.4 s (was 2.7 s), with 240 KB of JavaScript (was 293 KB).

Not done in Phase 5: a manual screen-reader walkthrough (VoiceOver/NVDA) beyond the automated checks; the Prisma 7 and Zod 4 upgrades; two-factor sign-in.
