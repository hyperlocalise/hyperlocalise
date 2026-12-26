# Hyperlocalise Web

Next.js application for Hyperlocalise Cloud. It lives in `apps/hyperlocalise-web` and uses the Vite+ toolchain (`vp`).

Use `vp` for installs, development, checks, and tests. Do not run `npm`, `pnpm`, `yarn`, `npx`, or direct Vitest/Oxlint commands in this app.

For API conventions, Hono route layout, Drizzle migrations, and agent-specific notes, see [`AGENTS.md`](./AGENTS.md).

## Prerequisites

- Docker (PostgreSQL and Valkey for local development)
- [`vp`](https://vite.plus) — install with `curl -fsSL https://vite.plus | bash`, then run `vp env setup`
- Repository bootstrap from the monorepo root: `make bootstrap`

Start Postgres and Valkey from the **monorepo root** (`hyperlocalise/docker-compose.yml`, not this app folder):

```bash
sudo dockerd &>/tmp/dockerd.log &
sudo chmod 666 /var/run/docker.sock
cd ../..   # from apps/hyperlocalise-web → repo root
docker compose up -d
```

For go-svc, set `VALKEY_URL=redis://localhost:6379` in `apps/go-svc/.env`. Full steps: [`apps/go-svc/README.md`](../go-svc/README.md#local-development).

## Setup

From `apps/hyperlocalise-web`:

```bash
vp install
```

Create `.env` with at least:

```bash
DATABASE_URL=postgresql://hyperlocalise:hyperlocalise@localhost:5432/hyperlocalise
# Optional. PgBouncer (transaction pooling) URL for app queries; migrations keep DATABASE_URL.
# DATABASE_POOLER_URL=
ACTIVITY_LOG_SQS_QUEUE_URL=https://sqs.us-east-1.amazonaws.com/000000000000/activity-log-local
AWS_REGION=us-east-1
# Production only: IAM role assumed through Vercel OIDC.
# AWS_ROLE_ARN=arn:aws:iam::123456789012:role/hyperlocalise-web-prod-sqs
PROVIDER_CREDENTIALS_MASTER_KEY=MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=
WORKOS_API_KEY=sk_test_placeholder
WORKOS_CLIENT_ID=client_placeholder
WORKOS_REDIRECT_URI=http://localhost:3000/auth/callback
NEXT_PUBLIC_WORKOS_REDIRECT_URI=http://localhost:3000/auth/callback
WORKOS_COOKIE_PASSWORD=this-is-a-test-cookie-password-at-least-32-characters
AUTUMN_API_KEY=am_sk_test_placeholder
# Optional. PostHog product analytics and error tracking. No-ops when unset.
# NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN=phc_...
# NEXT_PUBLIC_POSTHOG_HOST=https://us.i.posthog.com
```

Optional Canva integration and OAuth (see [Canva app OAuth](../../docs/contributing/canva-app-oauth.mdx)):

```bash
HYPERLOCALISE_PUBLIC_APP_URL=http://localhost:3000
CANVA_APP_ID=
CANVA_APP_ORIGIN=http://localhost:8080
CANVA_OAUTH_CLIENT_ID=
CANVA_OAUTH_CLIENT_SECRET=
CANVA_OAUTH_REDIRECT_URI=https://www.canva.com/apps/oauth/authorized
```

Production SQS publishing uses Vercel OIDC credentials. Configure the role to
allow only `sqs:SendMessage` on the activity-log queue and restrict its trust
policy to this Vercel project's production environment. Set `AWS_ROLE_ARN`,
`AWS_REGION`, and `ACTIVITY_LOG_SQS_QUEUE_URL` in the Vercel production
environment before deploying.

`GET /api/health` includes `checks.oidc` with the selected credential provider
and status. Production Vercel requests perform a non-mutating AWS STS
`GetCallerIdentity` check, with a one-second timeout; the response never
exposes the role ARN or AWS account details.

Apply migrations after Postgres is running:

```bash
vp run db:migrate
```

## Development

Start the Next.js dev server with the app script (not the built-in `vp dev`, which starts Vite directly):

```bash
vp run dev
```

The app listens on `http://localhost:3000` by default. Pass a port through the script if needed.

### go-svc locally

Run Postgres, Valkey, and migrations (see **Prerequisites**), then start go-svc and point the web app at it:

1. Configure and run go-svc — [`apps/go-svc/README.md`](../go-svc/README.md#local-development).
2. In this app’s `.env`: `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8080` (same WorkOS keys as go-svc).

Many Cloud surfaces (projects, dictionaries, CAT validation, domains, and others) call go-svc from the browser or from the Next.js server. Both use `NEXT_PUBLIC_API_BASE_URL`.

### Domains research locally

The domain overview, market suggestions, keyword research and rank tracking proxy to [`go-svc`](../go-svc/README.md). For live DataForSEO calls:

1. Run `go-svc` with `DATAFORSEO_API_KEY` and matching `WORKOS_*` values.
2. Set `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8080` in `.env`.

Go service calls use `NEXT_PUBLIC_API_BASE_URL`. Set it to
`http://127.0.0.1:8080` for local development; production uses
`https://api.hyperlocalise.com`.

3. Enable the `workspace-domains` WorkOS feature flag for your test org. It turns on
   everything that asks DataForSEO; the rest of Domains needs no flag.

Without `go-svc`, Domains UI still loads but research mutations return provider errors.

### Browser E2E (WorkOS emulator)

Browser tests under `src/e2e/` are separate from `vp test`. See [End-to-end tests](../../docs/contributing/e2e-testing.mdx). They read [`e2e/e2e.env`](./e2e/e2e.env), not `.env`.

## Validation

Before opening a PR that touches this app:

```bash
vp check --fix
vp test
```

`vp check --fix` formats, lints, and type-checks. `vp test` runs the Vitest suite through Vite+.

## Observability

Server-side Datadog APM setup, sampling, verification, and rollback are documented in [`DATADOG.md`](./DATADOG.md). Local and test runs do not preload the tracer by default.

## Useful paths

| Path                | Purpose                                        |
| ------------------- | ---------------------------------------------- |
| `src/app/`          | Next.js App Router pages                       |
| `src/api/`          | Hono API mounted through the Next.js catch-all |
| `src/lib/database/` | Drizzle schema and helpers                     |
| `src/lib/domains/`  | Domains research store and go-svc client       |
| `drizzle/`          | Generated migrations (do not edit by hand)     |
| `vite.config.ts`    | Vite+ config for lint, format, tests, aliases  |

## Database migrations

Edit `src/lib/database/schema.ts`, then generate and apply:

```bash
vp run db:generate
vp run db:migrate
```

Commit the new `drizzle/<NNNN>_*.sql` and matching snapshot with the schema change. See **Drizzle Migrations** in [`AGENTS.md`](./AGENTS.md) for collision handling after rebases.

## Common pitfalls

- **`vp dev` vs `vp run dev`** — `vp dev` starts Vite, not Next.js. Use `vp run dev` for the Cloud app.
- **Placeholder WorkOS keys in `.env`** — emulator credentials are in `e2e/e2e.env` only. Putting `sk_test_default` in `.env` makes unit tests treat the emulator as live WorkOS.
- **`withWorkflow` dev crashes** — `next.config.ts` may fail `vp run dev` or `vp run build` with a workflow bundler error around `node:crypto`. Tests and `vp check` still run; Vercel builds behave differently.
- **Fixtures in production bundles** — never import `*.fixture.ts(x)`, `*-msw-handlers.ts`, or `*.stories.*` from route or page code. Vercel type-check excludes them via `tsconfig.build.json`.
- **Message modules** — every `*.messages.ts` file needs `"use client"` at the top. Server Components must not import message modules.
