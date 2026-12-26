# Job templates: saved chains of post-edit and proofread tasks

**Status:** Proposed

A **job template** is a saved list of human steps: post-edit and proofread tasks, each with who does it and when it is due. When you apply a template it becomes ordinary jobs, one per step, each linked to the one before it with `after`. Nothing new runs. The jobs a template creates look the same as jobs made by hand, by the public API or by a visual workflow's **Assign task** steps.

## Context

Customers moving from other translation management systems ask for workflow steps inside a job and for templates that assign people to each step. Hyperlocalise has neither, and won't add them:

- There is no list of workflow steps. A job has no current step. A task's step is `post_edit` or `proofread`, set when it is created.
- There is no call that applies a saved set of assignees to a job's steps, or to parts of a job.

What works today is one job per step, chained with `after`, with assignees on each:

```
POST /api/v1/jobs  { type: "file", fileInput: { …, step: "post_edit", after: "job_ai" }, assignees: [...] }  → job_pe
POST /api/v1/jobs  { type: "file", fileInput: { …, step: "proofread", after: "job_pe" }, assignees: [...] }  → job_pr
```

Every building block is already in place:

- `jobs.after_job_id`: a task waits (`queued`) until the job before it is done or cancelled ([A file's human steps in order](2026-11-16-task-steps-in-order-design.md)).
- Task audiences: people, teams and vendor teams, narrowed by role, given out by `claim`, `auto` or `direct` ([Tasks for several people and teams](2026-12-05-task-audiences-design.md)), and `exclude_after_job_owner` for **Different reviewer**.
- The visual workflow **Assign task** step (`action.create_task`) with `step`, `afterJobId`, assignment modes, rules and due dates. The TEP and MTPE templates in `visual-workflow-templates.ts` already build chains from it.
- Project templates (`project_templates`) copy settings into a new project.

What's missing is a way to **save the chain once and reuse it**. Today each API client has to rebuild the chain on every call, a workflow has to lay out one **Assign task** node per step, and the create-job dialog can't make a chain at all. The concepts customers ask for map onto this:

| What customers ask for | Job template equivalent |
|---|---|
| Workflow steps (Translation, Revision, …) | The template's ordered `steps`, each `post_edit` or `proofread`. They live in the template, not as a separate API resource. |
| A template that assigns people to steps | Each step's `assignment`: people, teams or vendor teams, and how one of them gets the task. |
| Different people for different parts of a job | Applying the template to a scope (files × languages). Each file and language gets its own chain, and an apply can name different people per language. |

## Principles

1. **A template is a recipe, not a running process.** It runs once, when you apply it, and creates plain jobs. Nothing reads the template while the jobs run. Editing or deleting a template never changes jobs that already exist, just as editing a project template never changes projects already made from it.
2. **One code path makes the jobs.** Applying a template, the API's `step` + `after`, and **Assign task** all go through the same task-creation function, so the rules on vendors, waiting, audiences and access stay the same everywhere.
3. **Branching belongs in visual workflows.** A template is a straight line of human steps. Conditions, QA gates, waits, notifications and per-run logic go in a visual workflow. A workflow can apply a template as one of its steps.
4. **No workflow-step API.** There is no endpoint that lists workflow steps, and no step entity on a job. A job records which template and step made it in `input_payload.metadata`, for reporting only.

## Decision

### The template

New table `job_templates` (organization-scoped, managed in **Settings → Job templates**):

| Column | Notes |
|---|---|
| `id` | uuid |
| `organization_id` | FK `organizations`, cascade |
| `name`, `description` | Unique on `(organization_id, name)`, like project templates |
| `revision` | Incremented on every save. Saves send `expectedRevision`, and a stale save gets 409, as with visual workflow drafts. |
| `head` | `none` or `ai_translate`. With `ai_translate`, applying the template also starts an AI translation job, and the first step comes after it (MTPE). |
| `steps` | jsonb, 1–10 `JobTemplateStep` in order |
| `created_by_user_id`, `updated_by_user_id`, `created_at`, `updated_at`, `archived_at` | Archived templates can't be applied but stay readable |

```ts
type JobTemplateStep = {
    /** Stable within the template: "pe", "pr". Recorded on each job it creates. */
    id: string;
    step: "post_edit" | "proofread";
    /** Optional title prefix; defaults to "Post-edit" / "Proofread" (TASK_STEP_STORED). */
    title?: string;
    assignment: TaskAssignmentPolicy;
    /** Due this many hours after the task is created. Empty means no due date. */
    dueInHours?: number;
    /**
     * Who may not own this task: nobody excluded, the owner of the step right before it, or
     * everyone who owned an earlier step in the chain (the default for template steps).
     */
    differentReviewer?: "none" | "previous" | "all_earlier";
    /** With claim: tell the managers if nobody claimed the task this long after it opened. */
    claimWithinHours?: number;
};

/** Pulled out of action.create_task's config so the template and the node share one type. */
type TaskAssignmentPolicy =
    | { mode: "direct"; workosUserId: string }
    | { mode: "claim"; audience: TaskAudienceRow[] }
    | { mode: "auto"; audience: TaskAudienceRow[]; strategy: "least_busy" | "round_robin" | "first" }
    /** Nobody yet: a manager gives the task out later. */
    | { mode: "unassigned" }
    /** Filled in when the template is applied, from the request or the workflow. */
    | { mode: "at_apply" };
```

`steps` is jsonb rather than a child table because a template is always read, saved and versioned as a whole. Because jsonb can't hold foreign keys, people and teams are checked **when a template is saved and again when it is applied**. A deleted team or departed member makes apply fail with `assignee_not_found` or `invalid_task_audience`, with `details.stepId` naming the step. The settings list flags templates with that problem.

**Vendors.** A vendor team is a `team` row in an audience, as it is today. Every step is a post-edit or proofread task on one file, which is exactly what vendor access allows (`fileTaskSQL` in `apps/go-svc/vendor-access.go`). No new access rule is needed. Translate steps are left out on purpose: a translate task can't wait and can't go to a vendor.

**`at_apply`** keeps a template reusable when the people change every time. For example, an agency template where the account manager picks the vendor per order. Applying such a template must supply that step's assignment, or apply fails with `job_template_assignment_required`.

### Applying a template

Applying takes a template, a scope and optional overrides, and returns the jobs it created.

```
POST /api/v1/job-templates/{templateId}/apply
Idempotency-Key: …
{
    "projectId": "…",
    "sourceFileIds": ["…"],        // or the scope object used by workflows
    "sourceLocale": "en",
    "targetLocales": ["fr", "de"], // empty: every project target locale
    "after": "job_123",            // optional: the whole chain waits for this job
    "dueAt": "…",                  // optional: due date for the last step; earlier steps keep dueInHours
    "steps": {                     // optional, per step id
        "pr": { "assignment": { "mode": "claim", "audience": [{ "kind": "team", "value": "team_vendor_x" }] } }
    }
}
→ 201
{
    "chains": [
        {
            "sourceFileId": "…", "targetLocale": "fr",
            "jobs": [
                { "id": "job_ai_fr", "stepId": null,  "kind": "translation", "status": "queued" },
                { "id": "job_pe_fr", "stepId": "pe",  "kind": "proofread",   "status": "queued", "after": "job_ai_fr" },
                { "id": "job_pr_fr", "stepId": "pr",  "kind": "proofread",   "status": "queued", "after": "job_pe_fr" }
            ]
        }
    ]
}
```

Rules:

- **One chain per file and language.** That matches how tasks are split today, and lets a per-language override pick a French reviewer for the French chain. A chain for several languages at once can come later as `split: "file"`. It needs a task on one file and many languages, which vendor access allows.
- **All or nothing.** Every job in every chain is created in **one transaction**. If a check fails (locale, budget, assignee, `after` not found), nothing is created. This is the main thing apply adds over N calls to `POST /v1/jobs`, which can leave half a chain behind.
- **Idempotency** works like `POST /v1/jobs`: same key and same body returns the same chains, and the same key with a different body gets 409.
- **Limits:** at most 10 steps, and files × languages × steps, plus one AI job per file, ≤ 120 jobs per apply (the hourly job rate, `MAX_JOBS_CREATED_PER_HOUR`). Larger requests get `job_template_too_many_jobs`. The hourly rate is checked once for the whole apply, on dry runs too, before any AI job is made, and again in the transaction under the budget lock. Checking each insert would count the apply's own earlier inserts against it.
- **Recorded on each job** in `input_payload.metadata`: `jobTemplateId`, `jobTemplateRevision`, `jobTemplateStepId` and `jobChainId` (one uuid per chain). Reports and the job list can group by these. No new columns on `jobs`.
- **Cancelling.** See [Skipping a step or cancelling the rest](#skipping-a-step-or-cancelling-the-rest). `after` keeps one meaning: the next task opens when the job before it is done or cancelled.

The plain `POST /api/v1/jobs` with `step` and `after` stays as it is. It is the low-level form and the way to build a chain by hand without a template.

### Where the code lives

- **Expansion** (template + scope + overrides → ordered list of task-create inputs) is a pure function in `apps/hyperlocalise-web/src/lib/projects/job-templates/expand-job-template.ts`. It has no I/O, so it's easy to test with table-driven tests.
- **Creation** reuses the transaction that Hono `POST /api/v1/jobs` already uses for file tasks: locale checks, budget, audience entries and `after` status. It is extended to take a list of inputs in one transaction. Once `after` points at a job created earlier in the same transaction, it is checked against that list instead of the database.
- Template CRUD and apply for the app are go-svc routes; the API key routes are Hono routes in the web app (see [As built](#as-built)). Apply makes jobs, which needs the web app's queues, so go-svc forwards it to the web app's job action bridge.

### Visual workflows

Two additions, both using the shared `TaskAssignmentPolicy`:

**1. New node: Apply job template** (`action.apply_job_template`)

| Setting | Notes |
|---|---|
| Template | A picker over the workspace's job templates |
| Scope | The `VisualWorkScope` that **Assign task** already uses: trigger files, an earlier step's files, patterns, languages, string state |
| Comes after | A job id or a template expression, such as **AI translate**'s `jobId`. Ignored when the template's head is `ai_translate`. |
| Step assignments | One row per step whose assignment is `at_apply`, plus optional overrides. Each row uses the same **Assign to** controls as **Assign task**, so a **Pick assignee** `assigneeId` can be wired in. |
| Due date | Optional, for the last step |

Outputs: `chains[]` (`sourceFileId`, `targetLocale`, `jobIds[]`), `firstJobIds[]`, `lastJobIds[]` and `jobCount`. Wire `lastJobIds` into **Check progress** or **Wait**, or start another workflow from **Job changed** filtered on `jobTemplateStepId` (a new optional trigger filter).

Runtime: an external action with outside effects, so it goes in `validation/retry-idempotency.ts`. The idempotency key is `run + node + iteration`, so a retried slice gets back the same chains instead of making new ones. `MOCKABLE` is `true`, and the contract mock is a chain of two jobs.

The workflow pins the **template revision** when it is published. A published version keeps applying the steps it was tested with. The editor shows "Template changed since publish" and **Publish** picks up the new revision. That fits immutable published versions: editing a template can't silently change what a live workflow does.

**2. Editor actions between templates and nodes**

- **Expand into steps**: replaces an **Apply job template** node with one **Assign task** node per step, with **Comes after** wired from each `jobId` to the next. Use it when one run needs a step the template doesn't have, such as a QA gate between post-edit and proofread.
- **Save as job template**: on a straight run of **Assign task** nodes where each one's **Comes after** is the previous one's `jobId` and nothing else sits between them, save those steps as a new template. Anything branchy (If, Switch, Wait, Human approval, or a fan-out) blocks the action, with an issue naming the node.

The shipped workflow templates **MTPE** and **TEP** change to use **Apply job template** with a matching seeded job template, so new workspaces start with "MTPE (post-edit)" and "TEP (edit, proofread)" job templates they can edit.

### Project templates and projects

- `project_templates.default_job_template_id` (FK `job_templates`, set null on delete) is copied to new `projects.default_job_template_id`. Like everything else in a project template, it's a copy: changing the project template later doesn't change the project.
- The project's default job template is **preselected** in the create-job dialog and is used by `POST /v1/job-templates/default/apply?projectId=…`. It's **never** applied to a plain `POST /v1/jobs`. A request that doesn't name a template still makes exactly one job, so existing integrations keep working.

### Create-job dialog

The dialog gets **Human steps**: *None* (AI only, as today), a job template, or *Custom*, which edits the steps inline and offers **Save as template**. Below that is a preview of the chains ("2 files × 3 languages → 6 chains, 18 jobs"), from a dry run of apply. Submitting calls apply.

### Different reviewer: every earlier step

A proofreader should be independent of everyone who worked on the text before, not only the editor (ISO 17100 asks for revision by a second person). The setting has three values:

| Value | Who may not own the task | Columns |
|---|---|---|
| `none` | Nobody beyond `excluded_user_ids` | both false |
| `previous` | The owner of the job named by `after_job_id` | `exclude_after_job_owner` |
| `all_earlier` | The owner of every job reached by following `after_job_id` back, at most 10 jobs. Jobs with no person as owner (AI jobs) are skipped. | `exclude_after_job_owner` and the new `exclude_all_earlier_owners` |

A second boolean column, rather than turning `exclude_after_job_owner` into an enum, keeps every existing row correct with no data migration, and code that only reads the old column still excludes at least the previous owner.

**Checked when it matters, not when the task is made.** Earlier owners are often unknown when a chain is created: a claim task gets its owner days later. The set is worked out each time someone could become the owner: on claim, on auto-assign when the task opens, on a vendor manager's hand-out, and on a direct reassign. The same SQL is used for the list of tasks a person may claim. Both the web app and go-svc have a copy, kept in step like the other task-access rules.

If nobody in the audience is left once these people are taken out, the task stays unclaimed and the existing "nobody claimed it" notice fires. It is never given to an excluded person.

On **Assign task**, **Different reviewer** becomes a select (*Off*, *Not the previous step's owner*, *Nobody from earlier steps*). Saved `differentReviewer: true` reads as `previous`. The public API takes `fileInput.differentReviewer` with the same three values. The rule lives in `different-reviewer.ts` and in `internal/taskaudience` (`excludedAsEarlierOwnerSQL`, `ExcludedOwnerSQLFor`).

### Skipping a step or cancelling the rest

Someone cancelling a chained task means one of two things: skip this step (no post-edit needed, go straight to proofread), or stop the whole piece of work (wrong file, the client pulled it). Only the person cancelling knows which, so it is a choice at cancel time, not a template setting.

- **In the app**, a task that other tasks come after offers **Skip this step**, which cancels it so the next task opens (today's behaviour), and **Cancel this and later steps**.
- **In the API**, cancel takes `cascade: true`. It cancels the job and every unfinished job that comes after it, following `after_job_id` forward. The default is `false`, so existing clients behave as before.
- Bulk cancel takes the same flag. A cascade cancels later jobs in the same transaction, and they are cancelled before the next-task opening logic runs, so nothing opens.

## Migration guide

Goes in `docs/platform/translation/job-templates.mdx`, with a table for customers used to workflow steps inside a job:

| You did before | Do in Hyperlocalise |
|---|---|
| Read the list of workflow steps | Steps are part of your job template (`GET /v1/job-templates/{id}` → `steps[]`). There's no global step list. |
| Create a job, then apply a template that assigns people to its steps | `POST /v1/job-templates/{id}/apply`: creates the jobs and assigns them in one call |
| Assign different people per language | One apply call per language with `targetLocales` and `steps.<id>.assignment` overrides, or a **Pick assignee** step wired into the workflow node |
| A vendor assigned to a step | A vendor team in the step's audience, with claim or auto |
| Workflow step status | Each step is its own job. Read the chain's jobs by `jobChainId`. |
| Automation on step completion | Visual workflow from **Job changed**, filtered on `jobTemplateStepId` |

## As built

The first implementation differs from the design above in these ways:

- **No `rules` assignment mode.** Choosing people per language stays in visual workflows (**Pick assignee**) or in per-apply overrides. A template step can be `unassigned` instead, for a manager to give out later.
- **The app's routes are on go-svc; the API key routes stay on Hono.** go-svc serves `/v1/orgs/{slug}/job-templates` (list, create, read, edit with `expectedRevision`, archive, restore: `apps/go-svc/settings-job-templates.go`; apply: `apps/go-svc/project-job-template-apply.go`). The web app still serves `/api/v1/job-templates` (list, read, apply; scopes `jobs:read` and `jobs:write`). Apply makes jobs, which needs the web app's queues, so go-svc checks the member, the project and the `Idempotency-Key` and then asks the web app's job action bridge (`job_template_apply` in `src/lib/projects/jobs/go-svc-job-actions.ts`) to run the one expansion. There is no Go copy and no golden fixtures.
- **Apply** takes `?dryRun=true` for previews, and `revision` to refuse a template that changed (`job_template_revision_conflict`). The response is `{ application: { template, chains, jobCount } }`. Each chain carries `chainId`. `Idempotent-Replayed: true` marks a replay.
- **The creation transaction** is split into `prepareWorkflowTaskJob` (checks, no writes), `insertPreparedWorkflowTask` (in a caller's transaction) and `finishWorkflowTaskJob` (activity, auto-assign, Reports) in `create-workflow-task-job.ts`. Apply prepares every task, inserts all of them in one transaction, then finishes each one. An AI head job is made per file before the transaction, enqueued after commit, and cancelled if the transaction fails.
- **No seeded templates.** **Settings → Job templates** offers MTPE and TEP as starting points when you create a template. This keeps per-workspace rows out of signup.
- **`POST /v1/job-templates/default/apply` is not built.** The project's default is preselected in the create-job dialog only.

## Alternatives considered

| Option | Why not |
|---|---|
| Workflow steps on a job (one job, many steps, a `currentStep` pointer) | Every rule that assumes one owner per job (Mark done, Reports, vendor access, reminders, rate cards) would need a step dimension. Chained jobs already give us this, one job per step. |
| Templates that are live (jobs follow template edits) | Editing a template would reassign work already in progress, and runs couldn't be reproduced. Copying when applied matches project templates and published workflows. |
| Only visual workflows, no templates | Workflows need the feature flag, a trigger and a canvas. API clients and the create-job dialog need a chain from one call. Templates and workflows share one type and convert into each other, so they don't compete. |
| Steps as a child table | No query needs a single step on its own, and revisioning is simpler with one jsonb document. Integrity is checked on save and on apply instead. |
| Client-side SDK helper that makes N jobs | No atomicity and no idempotency across the chain. Each client would build its own version. |

## Rollout

1. `TaskAssignmentPolicy` refactor of `action.create_task`, with no change in behaviour. Saved definitions are migrated by `definition-migration.ts`.
2. `job_templates` table, expansion, golden fixtures, multi-job transaction, apply endpoint (Hono and public-api), settings page. Behind flag `job-templates`.
3. **Apply job template** node, Expand / Save as template, seeded templates, workflow templates switched over.
4. Project template default, create-job dialog, migration guide.

Different reviewer on earlier steps and cancel with `cascade` don't depend on templates and ship first.
