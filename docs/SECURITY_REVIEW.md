# Security review: OWASP Top 10 (2021)

Reviewed 2026-12-15 against the code on `main` (Phase 5). Each item says what protects Walletwise today, what changed in this review, and anything left open with the reason.

| # | Risk | What protects it | Changed in this review | Open |
|---|---|---|---|---|
| A01 | Broken access control | Every route needs a session unless marked `@Public()` (auth endpoints, `/health`, `/geo` reference data). Every record lookup is scoped by `userId` before any update or delete (`assertFound(findFirst({ id, userId }))`); cross-user tests cover goals, budgets, expenses, commitments, investments, net worth and conversations. The assistant's tools take the user from the session, never from the model. | Reviewed all by-id writes (44 sites): each is preceded by an ownership check. | None |
| A02 | Cryptographic failures | Argon2id password hashes; session and reset tokens are random 32 bytes and stored only as SHA-256 hashes; HTTPS on Render with HSTS (helmet); cookies `HttpOnly`, `Secure` in production, `SameSite=Lax`. | None needed | None |
| A03 | Injection | Prisma parameterises every query; the only raw query is the constant `SELECT 1` health check. Input is validated with class-validator (`whitelist` + `forbidNonWhitelisted`). React escapes all output; no `dangerouslySetInnerHTML`. CSV exports prefix cells starting with `= + - @` so spreadsheets don't run them as formulas. | None needed | None |
| A04 | Insecure design | Walletwise never moves money. Money maths runs on the server with decimals. Create endpoints accept an `Idempotency-Key` so a double-submit can't create duplicates. AI tools are read-only. | Sample-data accounts (new) are capped at 200 alive at once, rate-limited like sign-up, have no usable password, can't receive email and are deleted on sign-out or after 24 hours. | None |
| A05 | Security misconfiguration | Strict CSP (`script-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`), helmet defaults, CORS limited to the app's own origin, CSRF token plus origin check on every state-changing request, 1 MB JSON limit, 1 file and size limit on CSV upload, generic error messages in production (no stack traces sent). | None needed | `style-src` allows `'unsafe-inline'` for Radix and chart positioning styles (no script risk). |
| A06 | Vulnerable and outdated components | `npm audit --omit=dev` reports 6 "high" advisories, none reachable at runtime (see below). | Assessed each one | Prisma 7 and Zod 4 upgrades (both breaking) are planned separately. |
| A07 | Identification and authentication failures | Per-IP limit of 10 auth requests a minute; constant-time dummy hash for unknown emails; 8+ character passwords with a letter and a number; sessions rotate on sign-in, and a password change or reset signs out other devices; reset links expire in 1 hour and work once. Security notices for new-device sign-ins, failed sign-ins, password changes and data exports (Phase 4). | **New:** after 10 failed sign-ins on one account within 15 minutes, that account refuses sign-in until the window passes (`429`), so guessing can't continue by switching IP address. | Sign-up says when an email already has an account (`409`). Hiding it needs an email-confirmation sign-up flow; for now the rate limit makes bulk checking slow. No two-factor sign-in yet. |
| A08 | Software and data integrity failures | Dependencies pinned by `package-lock.json` and installed with `npm ci`; no remote scripts at runtime (CSP `script-src 'self'`); the service worker only caches the app's own files. | None needed | None |
| A09 | Logging and monitoring failures | Append-only audit log for sign-ins, failures, password changes, exports, deletions and money-record changes, with no amounts, descriptions or secrets in it. Errors are logged with route and status. | Sign-in device ("Chrome on macOS") now recorded with sign-ins, for new-device notices. | No external alerting (free hosting); the audit log is the record. |
| A10 | Server-side request forgery | The server makes outbound calls only to the OpenAI API at a fixed address, and only when a key is set. No user-supplied URLs are fetched. | None needed | None |

## Dependency advisories (`npm audit --omit=dev`)

| Package | Advisory | Why it isn't reachable | Plan |
|---|---|---|---|
| `prisma`, `@prisma/config`, `deepmerge-ts`, `effect` | Stack exhaustion and ReDoS in config parsing | Used only by the Prisma CLI at build and migrate time, on our own config file. No user input reaches it. | Upgrade to Prisma 7 (breaking: new config and client generator) as its own change. |
| `zod` (via `@hookform/resolvers`, `openai`) | Memory exhaustion validating huge constrained collections | In the browser, Zod checks the person's own form input, so the worst case is slowing down their own tab. On the server, the OpenAI SDK only uses Zod for helpers Walletwise doesn't call; server validation uses class-validator. | Move forms to Zod 4 (breaking API changes in error messages) as its own change. |

## How to repeat this review

- `npm audit --omit=dev`
- `grep -rn "queryRaw\|executeRaw\|dangerouslySetInnerHTML" apps` should find only the health check.
- `npm run test:api:e2e` includes the cross-user, CSRF, rate-limit, idempotency, lockout and sample-account tests.
