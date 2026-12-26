# Harmonia

The content editor's sync service. It sends every change in an open file to everyone who has that
file open, and applies their edits, over WebSocket or, where that is blocked, HTTP.

Production is `https://harmonia.hyperlocalise.com`:

| Route | Use |
| --- | --- |
| `GET /v1/harmonia/connect` | The WebSocket. Browsers use `wss://harmonia.hyperlocalise.com/v1/harmonia/connect`. |
| `POST /v1/harmonia/pull` | HTTP fallback: a file's snapshot, or the changes after a cursor. |
| `POST /v1/harmonia/push` | HTTP fallback: send edits. |
| `GET /health` | Load balancer health check. |

Messages are protobuf, defined in [`proto/harmonia/v1`](../../proto/harmonia/v1). The session token
travels in the first message, never in a cookie or a header.

This package only starts and stops the service. The work is in `internal/`:

| Package | Holds |
| --- | --- |
| `harmoniagateway` | Connections, subscriptions, limits, draining and the HTTP fallback |
| `harmoniafeed` | Reading `sync_changes`, waking other tasks through Valkey, presence |
| `harmoniaservice` | Who may open a file, reading its rows, applying an edit once |
| `contenteditor` | The editor's rules, shared with go-svc's REST API |

Deploys, logs, metrics and the load test are in
[the operations guide](../../docs/contributing/harmonia.mdx).

## Run locally

Start Postgres and Valkey with `docker compose up -d` and apply the migrations. Then, from the
repository root:

```sh
export DATABASE_URL=postgresql://hyperlocalise:hyperlocalise@localhost:5432/hyperlocalise
export VALKEY_URL=redis://localhost:6379
export GO_SVC_CORS_ORIGINS=http://localhost:3000
# The same values as go-svc and the web app.
export WORKOS_API_KEY=... WORKOS_CLIENT_ID=... WORKOS_COOKIE_PASSWORD=...
export HYPERLOCALISE_PUBLIC_APP_URL=http://localhost:3000
go run ./apps/harmonia
```

It listens on `http://localhost:8082`. Set `NEXT_PUBLIC_HARMONIA_BASE_URL=http://localhost:8082` in
`apps/hyperlocalise-web/.env`. The editor connects only in workspaces with the
`workspace-harmonia-reads` flag, which the web app checks. This service does not read the flag.

## Settings

| Variable | Default | Use |
| --- | --- | --- |
| `PORT` | `8082` | |
| `DATABASE_POOLER_URL`, `DATABASE_URL` | none | One is required. The pooler wins. |
| `WORKOS_API_KEY`, `WORKOS_CLIENT_ID` | none | Checking tokens and memberships. Without them nobody gets in. |
| `WORKOS_COOKIE_PASSWORD`, `HYPERLOCALISE_WEB_INTERNAL_URL`, `HYPERLOCALISE_PUBLIC_APP_URL` | none | Asking the web app to email people about a comment. |
| `AUTUMN_API_KEY`, `AUTUMN_API_URL` | none | Checking that a workspace's plan includes queries. Without a key nobody can sync queries, and the web app reads them over REST. |
| `LOCAL_AUTUMN_FEATURES_ENABLED` | `false` | Give every workspace every feature. Development only. |
| `VALKEY_URL`, or `VALKEY_ENDPOINT` with `VALKEY_PORT`, `VALKEY_TLS`, `VALKEY_USERNAME`, `VALKEY_PASSWORD` | none | Optional. Without Valkey, changes made on another task take up to a quarter of a second and nobody sees who else is in a file. |
| `HARMONIA_EPOCH` | `1` | Change it after a database restore or cutover, so clients take new snapshots. |
| `HARMONIA_MAX_DB_CONNS` | `16` | Database connections for each task. Half of them can load files at the same time; the rest stay free for access checks, saves and the change log. People who open the same file while it loads share one load. |
| `HARMONIA_MAX_CONNECTIONS` | `10000` | Clients for each task |
| `HARMONIA_MAX_SUBSCRIPTIONS_PER_ORGANIZATION` | `4000` | Open files for each workspace on a task |
| `HARMONIA_MIN_IRIS_VERSION`, `HARMONIA_MIN_WEB_VERSION` | none | The oldest client to accept. Older ones are told to update and keep their unsent edits. See [when to raise it](../../docs/contributing/protobuf.mdx#versions-and-old-clients). |
| `HARMONIA_ALLOW_JSON` | `false` | Accept JSON messages, for debugging. Development only. |
| `HARMONIA_CONNECTION_METRIC_NAMESPACE`, `HARMONIA_CONNECTION_METRIC_NAME` | none, `Connections` | The CloudWatch metric ECS scales on |
| `DD_DOGSTATSD_URL` | none | Where metrics go |

## Test

```sh
go test ./apps/harmonia ./internal/harmoniagateway ./internal/harmoniafeed
```

The tests against a real database, among them a deploy while people edit
(`TestHarmoniaDeployUnderLoad`), are in `apps/go-svc` with the fixtures they need. CI runs them.
