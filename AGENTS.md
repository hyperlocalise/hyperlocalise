# Agent Instructions

## Setup

- Run `make bootstrap` before working if dependencies are not installed yet.
- For web-related work, also check [`apps/hyperlocalise-web/AGENTS.md`](apps/hyperlocalise-web/AGENTS.md).
- The Iris desktop app (`hyperlocalise/iris`, usually checked out next to this repository) calls the same go-svc API, and people run old versions of it. Before changing, moving, or removing a go-svc route, field, enum value, error code, permission, or limit, follow [`.agents/skills/check-iris-api-impact/SKILL.md`](.agents/skills/check-iris-api-impact/SKILL.md) and add an **Iris impact** section to the PR.
- Mailchimp connects with **OAuth only** (WorkOS Pipes slug `mailchimp`); the web app calls Marketing API 3.0 over REST (`fetch`), not the TypeScript SDK. See [`docs/platform/connections/mailchimp.mdx`](docs/platform/connections/mailchimp.mdx) and [Mailchimp developer docs](https://mailchimp.com/developer/llms.txt).
- Bitbucket Cloud connects through **WorkOS Pipes** (slug `bitbucket`) as one **organization-owned** connection per workspace: an admin signs in once, and syncs get a token with `connectionOwner: "organization"` on behalf of the member who established it (`establishedByUserId`; WorkOS clears it when that member leaves). The web app calls Bitbucket REST 2.0 over `fetch` from [`apps/hyperlocalise-web/src/lib/bitbucket/client.ts`](apps/hyperlocalise-web/src/lib/bitbucket/client.ts), and project content sync shares GitLab's pipeline. See [`docs/adr/2026-11-28-bitbucket-content-sync-design.md`](docs/adr/2026-11-28-bitbucket-content-sync-design.md). Chat repository context and the `use_bitbucket_repository` automation tool clone from the fixed host `https://bitbucket.org/<workspace>/<repo>.git` with username `x-token-auth` and that token ([`src/lib/bitbucket/bitbucket-repository-sandbox.ts`](apps/hyperlocalise-web/src/lib/bitbucket/bitbucket-repository-sandbox.ts)).
- The Harmonia sync protocol is defined in [`proto/harmonia/v1`](proto/harmonia/v1) and generated for Go and TypeScript. After editing a `.proto` file, run `make proto` and `make proto-check`, and commit the generated files. Never hand-copy sync types. See [`docs/contributing/protobuf.mdx`](docs/contributing/protobuf.mdx).
- Linear connects with **OAuth only** (WorkOS Pipes slug `linear`); go-svc calls the Linear GraphQL API (`https://api.linear.app/graphql`) from [`apps/go-svc/integrations-linear.go`](apps/go-svc/integrations-linear.go), not the `@linear/sdk` package. See [`docs/platform/connections/linear.mdx`](docs/platform/connections/linear.mdx).

## Commit Messages

- Use conventional commit style when possible: `<type>(<scope>): <summary>`.
- Keep the summary short, imperative, and specific.
- Common types in this repo include `feat`, `fix`, `refactor`, `docs`, `test`, `chore`, and `init`.
- Use a scope when it adds clarity, for example `feat(schema): add enum column metadata`.

## Before Finalizing

If we change Go code:

- Run `make fmt`.
- Run `make lint`.
- Run `go test` for the packages you changed, for example `go test ./apps/go-svc/internal/synclog/ ./apps/public-api/`.

In apps/hyperlocalise-web, if we change these folders:

- Run `vp test <paths>` for the test files and folders you changed or that cover your change.
- Run `vp check --fix`

Do not run the full test suites (`make test`, `go test ./...`, a bare `vp test`) or a build (`vp run build`, `next build`) locally. They are slow; CI runs the tests and Vercel runs the web build. Run them only when the user asks.

Do not finalize work until all commands complete successfully.

## Lambda deployment (CI)

Production Go Lambdas deploy from [`.github/workflows/lambda-deploy.yml`](.github/workflows/lambda-deploy.yml) on every push to `prod` and via **Lambda Deploy** (`workflow_dispatch`). The no-path-filter rule below also applies to `go-svc-deploy.yml` and the `prod` push of `sandbox-image.yml` (its pull-request trigger may keep path filters). The concurrency and `ensure-deploy-main-tip` rules are for `lambda-deploy.yml` only: `go-svc-deploy.yml` uses one workflow-level group with `cancel-in-progress`.

- **No path filters on prod deploys.** Every push to `prod` deploys every Lambda. Path filters drift from the Go import graph and silently skip deploys.
- **Concurrency:** use a separate `concurrency` group on each deploy job (`lambda-deploy-<worker>-${{ github.ref }}`). Push deploy jobs call `ensure-deploy-main-tip` after checkout; it skips an older run when `prod` has moved past its commit, because the newer run deploys everything.
- When adding a lambda: extend the workflow only (new deploy job, concurrency group, `ensure-deploy-main-tip` step). Every deploy job uses `role-session-name: github-actions-lambda-deploy` on `prod`; do not add per-worker session names or change existing jobs’ session names. See [docs/contributing/lambda-deploy.mdx](docs/contributing/lambda-deploy.mdx) and [`.agents/skills/create-sqs-lambda-worker/SKILL.md`](.agents/skills/create-sqs-lambda-worker/SKILL.md).

## Cursor Cloud specific instructions

### Prerequisites

Docker must be running for the web app (PostgreSQL) and go-svc (Valkey). Start the daemon and compose stack:

```
sudo dockerd &>/tmp/dockerd.log &
sudo chmod 666 /var/run/docker.sock
docker compose up -d          # starts Postgres 18 on :5432 and Valkey 9 on :6379
```

Ensure `$(go env GOPATH)/bin` is on PATH for `golangci-lint`. The Makefile `bootstrap` target installs a pinned version (`golangci_lint_version` in the Makefile), which can lag the one in `go.mod`'s `tool` block and be built with a lower Go version. If `make lint` fails with a Go version mismatch, rebuild it from the workspace module:

```
go build -o $(go env GOPATH)/bin/golangci-lint github.com/golangci/golangci-lint/v2/cmd/golangci-lint
```

### Web app (apps/hyperlocalise-web)

- Use `vp run dev` (not `vp dev`) to start the Next.js dev server — `vp dev` starts Vite directly.
- Before the dev server works, create `apps/hyperlocalise-web/.env` with at minimum:
  ```
  DATABASE_URL=postgresql://hyperlocalise:hyperlocalise@localhost:5432/hyperlocalise
  ACTIVITY_LOG_SQS_QUEUE_URL=https://sqs.us-east-1.amazonaws.com/000000000000/activity-log-local
  AWS_REGION=us-east-1
  PROVIDER_CREDENTIALS_MASTER_KEY=MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=
  WORKOS_API_KEY=sk_test_placeholder
  WORKOS_CLIENT_ID=client_placeholder
  WORKOS_REDIRECT_URI=http://localhost:3000/auth/callback
  NEXT_PUBLIC_WORKOS_REDIRECT_URI=http://localhost:3000/auth/callback
  WORKOS_COOKIE_PASSWORD=this-is-a-test-cookie-password-at-least-32-characters
  # Optional. AuthKit host for agent registration (`/auth.md` rewrite + JWT issuer).
  # WORKOS_AUTHKIT_DOMAIN=hyperlocalise.authkit.app
  AUTUMN_API_KEY=am_sk_test_placeholder
  # Optional. Slack Connect invites from the Hyperlocalise workspace (Overview banner).
  # SLACK_CONNECT_BOT_TOKEN=
  # SLACK_CONNECT_HOST_USER_IDS=
  # SLACK_CONNECT_CHANNEL_PREFIX=ext
  # Optional. Routes file/email sandbox translation through Vercel AI Gateway.
  # AI_GATEWAY_API_KEY=
  # Optional. Enables server-side GA4 custom events via Measurement Protocol.
  # GA_MEASUREMENT_PROTOCOL_API_SECRET=
  # Optional. PostHog product analytics and error tracking. No-ops when unset.
  # NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN=phc_...
  # NEXT_PUBLIC_POSTHOG_HOST=https://us.i.posthog.com
  # Optional. Localisation audit cloud Chrome (Tilion). Sandbox Chromium is used when unset.
  # TILION_API_KEY=
  ```
- Run `vp run db:migrate` after starting Postgres to apply Drizzle migrations.
- `make test` runs `go test` without coverage (the CLI under `-race`); only `make test-root` collects coverage.

### WorkOS Agent Registration (dashboard)

Enable Agent Registration on the WorkOS environment (account team if the feature is missing). Under **Authentication → Agents**:

- Methods: **Service auth** on, **Anonymous** off.
- Credential type: short-lived **access token** JWT.
- Trusted (post-claim) permissions: the same PAT scopes as `/api/v1` (`files:read`, `files:write`, `jobs:read`, `jobs:write`, `memories:read`, `memories:write`, `reports:read`) plus `mcp`.
- Host `auth.md`: copy the AuthKit hostname into `WORKOS_AUTHKIT_DOMAIN` (no scheme). The app rewrites `/auth.md` to `https://$WORKOS_AUTHKIT_DOMAIN/agent/auth.md`.
- OAuth well-known: protected resource is Hyperlocalise (`/api/v1`). Authorization server is AuthKit. Do not add AuthKit as the first authorization server on MCP protected-resource metadata.

The local WorkOS emulator does not implement agent registration. Unit tests sign fixture JWTs. Live claim is verified against staging AuthKit.

### Web app dev server caveat

The `withWorkflow` plugin in `next.config.ts` may crash `vp run dev` and `vp run build` with a `workflow-node-module-error` about `node:crypto` in `src/lib/agents/github/app.ts`. This does not affect `vp test` or `vp check`. If you only need to run tests or lint, proceed normally. Vercel builds pass because the workflow bundler behaves differently in that environment; CI does not build the web app.

### vp (Vite+) CLI

Install `vp` via `curl -fsSL https://vite.plus | bash`, then run `vp env setup` to create Node.js shims. If `nvm` is active, ensure `$HOME/.vite-plus/bin` is before the nvm path so the vp-managed Node.js is used.

### CLI (Go)

- Standard commands per `AGENTS.md`: `make bootstrap`, `make fmt`, `make lint`, and `go test` on the packages you changed (`make test` only when asked).
- Run the CLI with `go run ./apps/cli <command>`.

## Code Style & Conventions

Let the formatters decide indentation (`make fmt`, `vp check --fix`, `buf format` via `make proto`):

- **Go**: tabs (gofumpt).
- **TypeScript, JavaScript, JSON, YAML, Markdown, `.proto`**: 2 spaces.

### Naming Conventions

- **Classes, types, React components**: PascalCase
- **Variables/Functions/Methods**: camelCase (Go: camelCase, PascalCase when exported)
- **Files/Directories**: kebab-case, except Go `_test.go` suffixes and agent tool files named after their snake_case tool (for example [`src/agents/automations/workspace/agent/tools/create_issue.ts`](apps/hyperlocalise-web/src/agents/automations/workspace/agent/tools/create_issue.ts)). Some older Go files use snake_case; use kebab-case for new ones.
- **Environment Variables**: UPPER_SNAKE_CASE
- **Constants**: TypeScript module-level constants in UPPER_SNAKE_CASE; Go constants follow Go naming (camelCase or PascalCase, never UPPER_SNAKE_CASE). Avoid magic numbers.
