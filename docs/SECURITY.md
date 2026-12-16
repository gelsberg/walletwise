# Security & privacy

| Area | Control |
|---|---|
| Passwords | Argon2id (19 MiB, t=2, p=1). Min 8 chars with a letter and a number. Constant-time-ish failure path for unknown emails. |
| Sessions | Opaque 256-bit token in an `HttpOnly`, `SameSite=Lax`, `Secure` (prod) cookie; only an HMAC-SHA256 hash is stored. Sliding 14-day expiry; revoked on logout, password reset (all sessions) and password change (others). Users can list/revoke sessions. |
| Google sign-in | OpenID Connect authorization code flow with PKCE (S256), `state` and `nonce`, held in a 10-minute HMAC-signed `HttpOnly` `SameSite=Lax` cookie. The code is exchanged server-side with the client secret; the ID token's issuer, audience, expiry and nonce are checked (it comes straight from Google over TLS, so its signature isn't re-verified, per OIDC Core §3.1.3.7). Only Google-verified emails are accepted. An existing account with the same email is linked and its owner notified; if that account's email was never verified, its password is cleared and its sessions ended, so someone who pre-registered another person's email can't keep access. |
| CSRF | Synchroniser token bound to the session, required in `X-CSRF-Token` for authenticated writes; plus an Origin allow-list check on all state-changing requests. |
| Authorization | User id comes only from the session. Every query is scoped by `userId`; other users' records return 404. Request DTOs whitelist fields and reject unknown ones (e.g. `userId`). Covered by integration tests. |
| Input validation | `class-validator` on every endpoint (money ≤ 2 decimals, dates, enums, lengths); Zod on the client. DB `CHECK` constraints back up money/month rules. |
| SQL injection | Prisma parameterised queries only; no string-built SQL. |
| Rate limiting | 120 req/min/IP globally; 10/min for login/register/password reset/verification/Google sign-in; 20/min for AI chat. |
| Tokens (email/reset) | Random, hashed at rest, single-use (atomic), short TTL (1 h reset, 48 h verification); only the newest is valid. Forgot-password never reveals whether an account exists. |
| File uploads | CSV only, ≤ 1 MB, memory storage (never written to disk), MIME + extension check, binary content rejected, parsed as text, row limit 2,000. |
| Exports | CSV cells are neutralised against spreadsheet formula injection. |
| Headers | `helmet` on the API; CSP, `X-Frame-Options: DENY`, `nosniff`, referrer and permissions policies at nginx. `x-powered-by` disabled. |
| Secrets | Environment variables only; `.env*` git-ignored (except the non-secret `.env.test`). Startup fails on weak/missing `SESSION_SECRET`. OpenAI key never leaves the server. |
| Logging | Errors log method + path only — never request bodies, amounts or descriptions. Prisma query logging is off. Production never logs email links. |
| Audit trail | `AuditLog` records security and financial-change events (login, failed login, approvals, deletions, exports) without amounts or secrets. |
| AI | Tools are read-only and scoped to the session user; schemas have no user parameter and arguments are whitelisted. User text inside tool results is treated as data (prompt-injection guidance in the system prompt). Users can disable AI, hide descriptions from it, or disable/delete chat history. No financial transactions can be executed. |
| Privacy | Full data export (`GET /users/me/export`) and permanent account deletion (password + typed confirmation; Google-only accounts must have signed in within 15 minutes instead). |
| PWA | The service worker never caches API responses. |

## HTTPS

Terminate TLS at your platform's load balancer or a reverse proxy in front of nginx, and set `COOKIE_SECURE=true` (the default when `NODE_ENV=production`). The API trusts one proxy hop for client IPs in production.

## Backups

- `scripts/backup-db.sh` — `pg_dump` custom-format, verified with `pg_restore --list`, `umask 077`, retention (default 14 days). Run daily via cron or your platform scheduler and copy dumps to separate, encrypted storage.
- `scripts/restore-db.sh` — guarded restore (requires typing `RESTORE`).
- Managed Postgres (Neon, Supabase, RDS, Cloud SQL, Render) also provides point-in-time recovery — enable it.
- Test a restore regularly into a scratch database.

## Reporting issues

Please report vulnerabilities privately to the maintainers rather than opening a public issue.
