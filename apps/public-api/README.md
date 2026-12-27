# Public API

Standalone Go service for external consumers using Hyperlocalise personal access tokens.
Production is `https://public-api.hyperlocalise.com`. Interactive docs are at
`https://public-api.hyperlocalise.com/docs` and the OpenAPI document at
`https://public-api.hyperlocalise.com/openapi.yaml`.
The web frontend continues to use its existing APIs. It does not call this service.
Hash-addressed OTA files are at `/ota/{hash}/manifest.json` and
`/ota/{hash}/content/{locale}/{exportPath}` with no PAT. Hyperlab OFREP is at
`/ofrep/v1/evaluate/flags` with a Hyperlab client key (`hlk_...`).
The API reports the token's effective identity, reads Projects, Queries, Jobs,
Glossaries, and Translation memories, creates native projects (optionally from a
project template) and manages project templates, defines custom project fields and sets
their values, manages and searches the strings, translations, screenshots, and settings of native
projects, archives and deletes native projects, keeps custom metadata on strings, reads
source-file import settings and a project's content sync, moves and deletes source files, reads a
project's QA settings, scans and findings, adds and deletes single glossary terms and translation
memory entries, round-trips
bilingual files, downloads stored source and translated files, downloads a
source file rendered in a language (through the web app), creates jobs, updates jobs one at a time or in bulk, completes and cancels jobs, exports
glossaries, imports and exports glossaries and translation memories, registers job-change
webhook endpoints, reads the Reports page's reports, and starts and reads evals. It uploads source files to native
projects itself: the bytes go to object storage or Vercel Blob and the stored file, version, and
activity rows are written here, then the web app is asked, server to server, to queue the import
workflow that turns the file into strings. Creating an AI translation job (a string job, or a file
job without a step) is forwarded to the web app's own `POST /api/v1/jobs` with the caller's token,
which reserves usage for it and starts it. Jobs for people are recorded here.

## Run locally

From the repository root:

```sh
export PORT=8081
export DATABASE_URL=postgresql://hyperlocalise:hyperlocalise@localhost:5432/hyperlocalise
# Optional. Required to expose Queries resources for entitled workspaces.
# export AUTUMN_API_KEY=am_sk_test_...
# File uploads and downloads need object storage (OBJECT_STORAGE_LOCATIONS), Vercel Blob, or both;
# the same variables go-svc reads. Uploads go to STORED_FILES_DEFAULT_LOCATION (a location ID or
# vercel_blob), by default the object storage default. Downloads use the provider in the file's row.
# export BLOB_READ_WRITE_TOKEN=vercel_blob_rw_...
# export FILE_STORAGE_ACCESS=private
# Required to create or rotate webhook endpoints, for translation downloads and AI translation
# jobs (handled by the web app), and to queue a file upload's import. Same values as go-svc.
# export HYPERLOCALISE_WEB_INTERNAL_URL=http://localhost:3000
# export WORKOS_COOKIE_PASSWORD=this-is-a-test-cookie-password-at-least-32-characters
go run ./apps/public-api
```

`PORT` defaults to 8081. `DATABASE_URL` is required. `PUBLIC_API_REQUESTS_PER_MINUTE` sets each
token's request budget (default 1200, `0` turns it off); each process counts on its own. Creating or rotating a webhook
endpoint asks the web app to mint and encrypt the signing secret, so it also needs
`WORKOS_COOKIE_PASSWORD` and `HYPERLOCALISE_WEB_INTERNAL_URL` (or
`HYPERLOCALISE_PUBLIC_APP_URL`). The service does not hold
`PROVIDER_CREDENTIALS_MASTER_KEY`. PAT validation still uses PostgreSQL only.

```sh
curl http://localhost:8081/health
curl -H "x-api-key: $HYPERLOCALISE_API_KEY" http://localhost:8081/v1/me
curl -H "x-api-key: $HYPERLOCALISE_API_KEY" http://localhost:8081/v1/projects
curl -H "x-api-key: $HYPERLOCALISE_API_KEY" http://localhost:8081/v1/project-templates
curl -X POST -H "x-api-key: $HYPERLOCALISE_API_KEY" -H 'Content-Type: application/json' \
    -d '{"name":"REQ-1042 Futures page","templateId":"'$TEMPLATE_ID'"}' \
    http://localhost:8081/v1/projects
curl -H "x-api-key: $HYPERLOCALISE_API_KEY" 'http://localhost:8081/v1/queries?status=open'
curl -H "x-api-key: $HYPERLOCALISE_API_KEY" http://localhost:8081/v1/projects/$PROJECT_ID/locales
curl -H "x-api-key: $HYPERLOCALISE_API_KEY" 'http://localhost:8081/v1/projects/'$PROJECT_ID'/translations?locale=fr'
curl -X PUT -H "x-api-key: $HYPERLOCALISE_API_KEY" -H 'Content-Type: application/json' \
    -d '{"text":"Bonjour","status":"approved"}' \
    http://localhost:8081/v1/projects/$PROJECT_ID/strings/$STRING_ID/translations/fr
curl -X POST -H "x-api-key: $HYPERLOCALISE_API_KEY" -H 'Content-Type: application/json' \
    -d '{"url":"https://hooks.example.com/hyperlocalise","eventTypes":["job.status_changed"]}' \
    http://localhost:8081/v1/webhook-endpoints
```

A successful authenticated response has this shape:

```json
{
    "principal": {
        "tokenId": "token-id",
        "userId": "owner-id",
        "organizationId": "workspace-id",
        "permissions": [
            "jobs:read",
            "files:read",
            "projects:read",
            "queries:read",
            "strings:read",
            "glossaries:read",
            "translation-memories:read"
        ],
        "entitlements": { "queries": true }
    }
}
```

Each request looks up the presented token hash in `organization_api_keys`,
checks revocation, workspace lifecycle, and the owner's current organization
membership role. Effective permissions are the intersection of stored token
scopes and the owner's role. `files:read` also grants `projects:read`,
`queries:read`, `strings:read`, `glossaries:read`, and
`translation-memories:read`. `files:write`, which members cannot hold, also
grants `strings:write`, `projects:write` for admins, localization managers,
and developers, and `translations:approve` for admins, localization managers, and
reviewers. `memories:read` grants `translation-memories:read`, and
`memories:write` (admins and localization managers) grants
`translation-memories:write`. `files:write` grants `glossaries:write` to admins,
localization managers, and translators; translators can import only into
team-controlled glossaries of their teams. `jobs:read` and `jobs:write` grant
`webhooks:read` and `webhooks:write` to admins and localization managers, the
same roles that can open **Settings** → **Webhooks**. Queries additionally require the Queries plan
entitlement from Autumn when `AUTUMN_API_KEY` is configured. Authentication
results are not cached. Resource queries apply organization and team access
rules directly in PostgreSQL.

Invalid PATs receive 401, denied workspace access receives 403, and database or
entitlement service failures receive 503. Responses are not cacheable. The health
endpoint reports process liveness, not database availability.

## API reference

The OpenAPI 3.1 document lives in [`openapi.yaml`](./openapi.yaml) and is embedded
in the service binary. A running service exposes the document at
`GET /openapi.yaml` and interactive documentation at `GET /docs`.

Projects use `projects:read` (including via `files:read`). Queries use
`queries:read` (including via `files:read`) and require the Queries workspace
entitlement. Collection endpoints accept `limit` and `offset`; Query lists also
accept project, status, type, priority, locale, assignee, search, and sort
filters. Missing and inaccessible records both return `404`.

| Resource | Endpoints | Permission |
| --- | --- | --- |
| Project settings | `PATCH /v1/projects/{projectId}` (name, description, translation context, target locales) | `projects:write` |
| Jobs | `GET /v1/jobs`, `GET, PATCH /v1/jobs/{jobId}`, `POST /v1/jobs/bulk-update` (up to 100 jobs, all or nothing) | `jobs:read` / `jobs:write` |
| Key job strings and languages | `GET, POST, DELETE /v1/jobs/{jobId}/strings`, `GET, POST /v1/jobs/{jobId}/locales`, `DELETE .../locales/{locale}` | `jobs:read` (and `strings:read` to list strings) / `jobs:write` |
| Locale progress | `GET /v1/projects/{projectId}/locales` | `strings:read` |
| Strings | `GET, POST /v1/projects/{projectId}/strings`, `POST .../strings/batch`, `GET, PATCH, DELETE /v1/projects/{projectId}/strings/{stringId}` | `strings:read` / `strings:write` |
| String search | `POST /v1/projects/{projectId}/strings/search` (up to 1,000 keys, reports `missingKeys`) | `strings:read` |
| Custom fields | `GET, POST /v1/custom-fields`, `GET, PATCH, DELETE /v1/custom-fields/{fieldId}`, `GET .../options` | `custom-fields:read` / `custom-fields:write` (admins and localization managers) |
| Project custom field values | `GET, PUT /v1/projects/{projectId}/custom-fields`; `customFields` on `POST /v1/projects` | `projects:read` / `projects:write` |
| Job custom field values | `GET, PUT /v1/jobs/{jobId}/custom-fields`; `customFields` on `POST /v1/jobs` | `jobs:read` / `jobs:write` |
| Tags and design links | `POST /v1/projects/{projectId}/strings/bulk-update` | `strings:write`, for admins, localization managers and developers |
| Screenshots | `GET, POST /v1/projects/{projectId}/screenshots`, `GET, DELETE .../screenshots/{screenshotId}`, `POST .../finalize`, `POST .../markers`, `DELETE .../markers/{markerId}` | `strings:read` / `strings:write` |
| Figma attachments | `GET, POST /v1/projects/{projectId}/figma-attachments`, `GET, DELETE .../figma-attachments/{attachmentId}`, `GET, POST, DELETE .../strings` (views over strings' `designUrl`) | `strings:read` / `strings:write`, for admins, localization managers and developers |
| Batch review | `POST /v1/projects/{projectId}/translations/approve`, `POST .../translations/send-to-review` | `translations:approve` / `strings:write` |
| Version branches | `GET /v1/projects/{projectId}/branches`, `GET .../branches/{branchName}`, `GET .../merge-preview`, `POST .../merge` (encode `/` in a name as `%2F`) | `projects:read` / `projects:write` |
| Bilingual files | `GET, POST /v1/projects/{projectId}/bilingual-file` (CSV, DOCX, TMX, XLF, XLIFF, XLSX; optional `branch`) | `strings:read` / `translations:approve` |
| Translations | `GET /v1/projects/{projectId}/translations`, `GET /v1/projects/{projectId}/strings/{stringId}/translations`, `GET, PUT .../translations/{locale}` | `strings:read` / `strings:write`; `translations:approve` to approve or reject |
| Glossaries | `GET /v1/glossaries`, `GET /v1/glossaries/{glossaryId}`, `GET .../terms`, `GET .../export` (TBX, CSV, XLSX) | `glossaries:read` |
| Translation memories | `GET /v1/translation-memories`, `GET /v1/translation-memories/{memoryId}`, `GET .../entries`, `GET .../export` (TMX, CSV) | `translation-memories:read` |
| Glossary import | `POST /v1/glossaries/{glossaryId}/import` (TBX, CSV, XLSX; returns `202`), `GET .../import-reports/{reportId}` | `glossaries:write` / `glossaries:read` |
| Translation memory import | `POST /v1/translation-memories/{memoryId}/import` (TMX, CSV) | `translation-memories:write` |
| Webhook endpoints | `GET, POST /v1/webhook-endpoints`, `PATCH, DELETE /v1/webhook-endpoints/{endpointId}`, `POST .../rotate-secret`, `GET .../deliveries` | `webhooks:read` / `webhooks:write` |
| Reports | `GET /v1/reports/{report}` (`activity`, `words`, `word-series`, `time`, `ai-usage`, `costs`, `budgets`, `contributors`), `GET /v1/jobs/{jobId}/report`; JSON or `format=csv` | `reports:read` (admins and localization managers) |
| Evals | `GET, POST /v1/evals`, `GET /v1/evals/{evalId}`, `GET .../results`, `POST .../cancel` | `evals:read` / `evals:write` (admins and localization managers) |

Reports are read from PostgreSQL through the shared `internal/reporting` package,
as the token's member, so access, project visibility and billing rules match the
Reports page. Each workspace may ask for 30 reports a minute per copy, in
bursts of 10 (`429 rate_limited` with `Retry-After`). The same statement and
admission limits as go-svc apply. Without `DATABASE_URL` the service does not
start; report routes answer `503 reports_unavailable` only when the reader is
not wired.

Evals use the shared `internal/evals` package, as go-svc does; `apps/eval-lambda` does the work.
Starting one needs `EVAL_QUEUE_URL` (otherwise `503 evals_unavailable`) and the WorkOS flag
`workspace-evals` for the workspace or the token's owner (`403 feature_unavailable`).

Slow actions can run as operations (`internal/operations`, done by `apps/operations-lambda`).
`POST /v1/projects/{projectId}/branches/{branchName}/merge` with `Prefer: respond-async` answers
`202` with one, which `GET /v1/operations/{operationId}` reads (`projects:read`) and
`POST /v1/operations/{operationId}/cancel` stops (`projects:write`). Without `OPERATIONS_QUEUE_URL`
the merge runs in the request.

Project lists and nested string routes treat unassigned projects as belonging to
the workspace default team, matching go-svc. A project shared with a person, or
with a team they are in, opens to them through its share as in go-svc: the
project, its locales, strings and translations in the shared languages, and
translation saves, deletes and reviews there as the share's role and their
workspace role both allow (`403 locale_forbidden` for other languages). Every
other project route still needs the owning team or an operator role, and a
vendor never reaches a project through a share. String, translation, and screenshot
writes apply to native projects only; external TMS projects return
`409 project_not_native`. String and translation writes take the same key row
lock as the web app and go-svc editors, skip locked segments with
`409 segment_locked` (including delete and source-text edits), and record a
`project_translation_revisions` row attributed to the token owner with actor
kind `api_key`. Translation lists omit hidden strings unless
`includeHidden=true`. Glossary and memory visibility follows go-svc: operators
see everything, members see organization libraries plus those their teams'
projects use.

Screenshot create returns a time-limited PUT URL. PUT the PNG, JPEG, or WebP
bytes, then finalize. Markers are percent boxes that bind a screenshot to a
string (`stringId`, or `key` and `filePath` when the key exists in more than one
file). Object storage must be configured or screenshot writes return
`503 screenshot_storage_unavailable`. Figma-synced frames appear on the list
with `figmaUrl`; this API does not create them.

Figma attachments have no table of their own. An
attachment groups the strings whose `design_url` names the same Figma file and node, and its
id is derived from the link (`{fileKey}` or `{fileKey}.{node-id}`). Linking sets the strings'
design link through the strings bulk update. Unlinking and deleting clear it, and record
`project_strings_updated` like the bulk update does.

Bilingual imports, string batches, and memory imports apply in one transaction.
Bilingual imports save approved translations with provenance `import` and skip
locked or over-length segments. Optional `branch` (query on GET, form field on
POST) selects a native version branch; omit it or leave it empty to use `main`.
Job updates port the web app's `updateNativeJob`.

Every new write records a workspace activity-log event in the same transaction
as the change, attributed to the token (`api_key` actor, the token id as the
credential, its owner as the user): `file_translations_imported` per file a
bilingual import changed, `job_updated`, `project_settings_changed`,
`project_strings_updated`, and `translation_memory_imported`. Screenshot and
marker writes record none yet. Memory and glossary exports record
`translation_memory_exported` and `glossary_exported`, best effort, as go-svc
does. Translations of strings that belong to no file
have no file to target and record no event.

Glossary imports reuse the web app's pipeline: the file is stored in object
storage (`OBJECT_STORAGE_LOCATIONS`, the same variables go-svc reads), a
`glossary_import_runs` row is queued, and `GLOSSARY_INTERCHANGE_QUEUE_URL`
hands it to the glossary interchange lambda, which records `glossary_imported`
for the token. Without both, the import endpoint returns `503`. The lambda
bumps the glossary's `updated_at`, which go-svc includes in its cache keys, so
the app does not serve stale glossary data after an import.

Automatic screenshot matching (`POST .../screenshots/{id}/matches`) and the
relocation run an image replacement queues use the Content Editor's pipeline: a
`project_visual_context_match_processes` row is queued and
`VISUAL_CONTEXT_MATCH_QUEUE_URL` hands it to the visual context match lambda.
The service needs `sqs:SendMessage` on that queue. Without the variable, the
match endpoint returns `503 screenshot_matching_unavailable` and replacements
keep their markers where they were.

Database-backed tests run when `DATABASE_URL` points at a migrated database
and are skipped otherwise.

## Build and test

```sh
go test -race ./apps/public-api
make check-build-public-api
docker build -f apps/public-api/Dockerfile -t hyperlocalise-public-api .
```

Deploy this service behind a TLS ingress with request rate limits. Configure
`DATABASE_URL`, `WORKOS_COOKIE_PASSWORD`, `HYPERLOCALISE_WEB_INTERNAL_URL` (or
`HYPERLOCALISE_PUBLIC_APP_URL`), and optional `AUTUMN_API_KEY` through
deployment secrets, not build arguments. Production DNS is
`public-api.hyperlocalise.com`.

## Logs

public-api logs in the same format as go-svc, through `internal/servicelog`: JSON lines with
`dd.service`, `dd.env`, `dd.version`, and the trace and span ID of a traced request. Every request
except `/health` ends in one line with `method`, `route`, `status`, `duration_ms`, `bytes`,
`request_id`, the error `code`, and the caller's `organization_id`, `user_id` and `credential_id`.
IDs in the path, such as `project_id`, `job_id` and `source_file_id`, are added by
`servicelog.IdentifyPath`. A path value that is not one of our IDs is left out.
5xx is `ERROR`, 4xx and 501 are `WARN`. Successful OTA and OFREP requests are `DEBUG`, so they are
not written.

A failed request carries its cause on the same line: `event`, `phase` (what failed) and `error`,
plus the Postgres fields of a database error. Record it with `logRequestFailure` next to the error
answer instead of writing a second line.

Add facts with `noteRequest`. `writeError` records the error code; an error written another way
needs `servicelog.NoteCode`. Never log the raw path, the query, customer text or tokens.

## Adding resource endpoints

Require the relevant effective token scope and enforce workspace and project/team
access for each resource. A validated principal alone does not grant access to
every project in a workspace. Never log tokens or secrets.
