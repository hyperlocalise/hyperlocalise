# File translation job progress

**Status:** Accepted

## Context

File translation jobs (`jobs.kind = translation`, `translation_job_details.type = file`) run in `fileTranslationJobWorkflow`. The job row only records `queued`, `running`, `succeeded`, or `failed`. Context assembly, string extraction, translation memory reuse, paginated `hl run` passes, per-locale retries, and output storage are visible only in server logs. Users cannot tell what an agent is doing or how far it has got.

## Decision

Record an append-only progress log per job and show it on the job detail page as a Linear-style activity feed with a live run card.

### Data model

Add a `job_events` table:

| Column            | Notes                                      |
| ----------------- | ------------------------------------------ |
| `id`              | Primary key                                |
| `job_id`          | References `jobs.id`, cascades on delete   |
| `organization_id` | Owning organization                        |
| `workflow_run_id` | Nullable; groups events into run attempts  |
| `actor_user_id`   | Nullable; set for user actions             |
| `type`            | Event type                                 |
| `locale`          | Nullable target locale                     |
| `payload`         | jsonb; counts, codes, and IDs only         |
| `created_at`      | Event time                                 |

Index `(job_id, created_at)`.

Event types, modeled as a TypeScript discriminated union:

- Workflow: `job_started`, `context_ready`, `strings_extracted`, `tm_reused`, `locale_progress`, `locale_retrying`, `locale_completed`, `locale_failed`, `job_succeeded`, `job_failed`.
- `locale_failed` and `job_failed` say why: `cause` is the reason most strings failed, such as `model_rate_limited`, and `failureCounts` is the number of failed strings for each reason. Both are optional. The job's outcome holds the same two fields, next to the unchanged `code`.
- When at most 5% of a locale's strings failed, the Go pipeline still stores its file. `locale_failed` then has `fileId`, `failedCount` and `totalCount`, and the job's outcome lists the file in `incompleteFiles`, never in `outputFiles`: everything that delivers a job's files reads `outputFiles`, so untranslated text is not shipped. The locale stays in `failedLocales`, so a retry covers it.
- Go workers and Workflow jobs use the same reasons. Workflow jobs add a few of their own, for example `provider_key_rejected` when the workspace's own provider key is refused. The full list is in `src/lib/job-events/failure-cause.ts`. When a Workflow job stops on an error nobody expected, `job_failed` also has `stage`, the part of the run that crashed.
- `locale_progress` and a file job's `locale_completed` carry `heldCount`, the strings left for people because AI fill is off or a strict glossary refused the answer. `translatedCount` does not include them, and the job page shows them next to it. The field is left out when there are none, and events from before it existed do not have it.
- The Go chunk worker records `locale_retrying` when strings of a language wait for another attempt: `cause` is why, `attempt` is the attempt that comes next, `maxAttempts` the limit and `nextAttemptAt` when it is due. It is recorded once per language and attempt, not once per chunk, since the read below is capped. Workflow jobs retry at once and record an empty payload.
- User actions from Hono mutation routes: `job_cancelled`, `job_retried`, `job_marked_failed`. A retry of only the languages that did not finish records them as `targetLocales` on `job_retried`; a retry of the whole job records an empty payload.

Payloads never contain source text, translations, or filenames.

### Writes

The workflow records events through `recordJobEventStep`, so workflow replays do not duplicate them. Recording is best-effort: a failed write is logged and the job continues. `locale_progress` is emitted after each translation page only when the count changes. Image and video jobs emit start, per-locale completion, and the terminal event.

### Reads

go-svc serves `GET /v1/orgs/{organizationSlug}/jobs/{jobId}/events`, with the same membership check as the job read. It returns `{ events }` oldest first, capped at 500. The browser calls it through `GoSvcClient.job.listEvents`.

### UI

The native job detail page renders a `JobActivitySection` for file translation jobs:

- A "Created" row.
- One run card per `workflow_run_id`, with the current stage, a row per locale (status icon, translated/total strings, translation memory reuse), and a collapsible list of detailed steps.
- Rows for user actions such as cancel and retry.

A pure `buildJobActivity` function derives runs, locale state, and steps from events. React Query polls events and the job every 3 seconds while the job is `queued` or `running`, and stops in a terminal state. Jobs without events show only the "Created" row and current status. A failed events request shows an inline error without affecting the rest of the page.

## Alternatives considered

- **Progress snapshot column on `jobs`.** Cheapest, but keeps only current state and cannot drive a timeline.
- **Workflow step history or `organization_activity_events`.** Step names are internal and retention is outside our control. The organization activity log is an audit trail; high-frequency progress would flood it, and the SQS path adds latency.

## Out of scope

Progress on the jobs list or kanban, inbox surfaces, server-sent events, other job kinds, and the public `/v1/jobs/{jobId}/status` response.

## Validation

Unit-test `buildJobActivity` and workflow event emission, add a go-svc handler test, and add Storybook states for queued, in-progress, partial failure, and failed jobs. Run `vp test`, `vp check --fix`, `make fmt`, `make lint`, and `make test`.
