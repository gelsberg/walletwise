# Deployment

Walletwise ships as two containers (API, web/nginx) plus PostgreSQL. Recommended production shape:

```
Browser ──HTTPS──▶ TLS load balancer / platform edge ──▶ web (nginx :8080) ──/api──▶ api (:4000) ──▶ managed PostgreSQL
```

Serving the SPA and API from **one origin** (nginx proxies `/api`) keeps the session cookie first-party with `SameSite=Lax` and avoids CORS.

## 1. Provision

- **Database:** managed PostgreSQL 15+ (e.g. Neon, Supabase, AWS RDS, Google Cloud SQL, Render). Enable automated backups / PITR and TLS (`?sslmode=require`).
- **Containers:** any container host (Render, Railway, Fly.io, AWS ECS/App Runner, Google Cloud Run, a VM with Docker Compose).
- **Email (recommended):** SMTP credentials (SES, Postmark, Resend, Mailgun…) for verification and password-reset emails.
- **AI (optional):** an OpenAI API key.

## 2. Configure the API

| Variable | Required | Notes |
|---|---|---|
| `NODE_ENV` | ✓ | `production` |
| `DATABASE_URL` | ✓ | Postgres connection string |
| `SESSION_SECRET` | ✓ | ≥ 32 random chars: `openssl rand -hex 32` |
| `WEB_APP_URL` | ✓ | Public origin users open, e.g. `https://app.walletwise.in` (CORS/Origin allow-list + email links) |
| `COOKIE_SECURE` | | defaults to `true` in production |
| `COOKIE_SAMESITE` | | `lax` (same origin). Use `none` + `COOKIE_SECURE=true` only if web and API are on different sites |
| `COOKIE_DOMAIN`, `CORS_ORIGINS` | | Only for split-domain hosting |
| `SMTP_*` | | Without SMTP in production, emails are not sent (a warning is logged; links are never logged) |
| `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL` | | Without a key, Walletwise AI runs in labelled basic mode |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | | Turns on "Continue with Google" (both or neither). In Google Cloud console → APIs & Services → Credentials, create an OAuth client of type **Web application** and add `${WEB_APP_URL}/api/auth/google/callback` to **Authorized redirect URIs** |
| `GOOGLE_REDIRECT_URI` | | Only if the callback isn't at `${WEB_APP_URL}/api/auth/google/callback` (e.g. split-domain hosting) |
| `RATE_LIMIT_*`, `AUTH_RATE_LIMIT_MAX` | | Tunable throttling |
| `RUN_MIGRATIONS` | | `true` (default) runs `prisma migrate deploy` at container start; set `false` to run it as a release step |

The web image's nginx uses `API_UPSTREAM` (default `http://api:4000`). For split hosting, build the web image with `--build-arg VITE_API_URL=https://api.example.com`.

## 3. Build & release

```bash
docker build -f apps/api/Dockerfile -t salarywise-api .
docker build -f apps/web/Dockerfile -t salarywise-web .
# Release step (if RUN_MIGRATIONS=false):
docker run --rm -e DATABASE_URL=... salarywise-api npx prisma migrate deploy
```

Or on a single host: `cp .env.production.example .env.production` → edit → `docker compose --env-file .env.production up -d --build`.

## 4. HTTPS

Terminate TLS in front of nginx (platform edge, Caddy, Traefik, or nginx with certbot). Redirect HTTP→HTTPS and enable HSTS at the edge.

## 5. Verify

```bash
curl -fsS https://YOUR_DOMAIN/healthz          # nginx
curl -fsS https://YOUR_DOMAIN/api/health       # API + database
```

Then: register a user → verify email → onboarding → generate & approve a budget → add an expense → check the dashboard → download a PDF report → sign out and back in (data persists).

## 6. Operations

- Daily backups (`scripts/backup-db.sh`) stored encrypted off-host; periodic restore tests.
- The API runs a daily reminder job at 09:00 IST (also evaluated lazily when users open notifications) and purges expired sessions.
- Run one API replica per scheduler, or move reminders to a single worker if you scale horizontally (rate limits are per instance unless you add a shared store).
- Logs go to stdout; they contain no request bodies or financial values.

## Free hosting: GitHub + Render + Neon

`render.yaml` describes one free Render web service that builds both apps, runs the API under `/api` and serves the PWA from the same origin (set by `WEB_DIST_DIR`), so the session cookie stays first-party.

1. **Database:** create a free project at [neon.tech](https://neon.tech) and copy its connection string (the direct one, not `-pooler`). It looks like `postgresql://user:pass@ep-xxx.region.aws.neon.tech/neondb?sslmode=require`.
2. **Render:** at [render.com](https://render.com), sign in with GitHub, then choose **New → Blueprint** and pick this repository. Paste the Neon string as `DATABASE_URL`. You can leave `OPENAI_API_KEY` blank.
3. Render builds and deploys the app to `https://<service>.onrender.com`. `WEB_APP_URL` defaults to Render's `RENDER_EXTERNAL_URL`, and migrations run on every start.
4. **Deploys:** pushes to `main` deploy through CI, not Render's own auto-deploy (which is off in `render.yaml`). In Render → service → Settings → Deploy, copy the **Deploy Hook** URL and save it as the GitHub Actions secret `RENDER_DEPLOY_HOOK_URL` (repo → Settings → Secrets and variables → Actions). The CI `deploy` job calls it once every check has passed on `main`. Without the secret, the job only logs a warning.

Free-plan notes: the service sleeps after 15 minutes idle, so the first request after that takes about 50 seconds. Without SMTP settings, emails go to the Render log. Email verification is not required to sign in.
