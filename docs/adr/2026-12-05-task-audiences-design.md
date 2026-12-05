# Tasks for several people and teams: claim, or assign automatically

**Status:** Accepted and built. Dropping `jobs.owner_team_id` is left for a later release (see Implementation status).

A task for people can be given to an **audience**: any mix of people and teams, each optionally narrowed to some workspace roles. By default anyone in the audience can **claim** the task, and the first to claim it owns it. Optionally the platform **assigns** it to one person in the audience when it opens. A task still has one owner once someone has it, so Mark done, Reports, reminders and access work as they do today.

## Context

Today a task for people has one owner (`jobs.owner_user_id`). A task can also go to a **vendor team** (`jobs.owner_team_id`): it waits until a team manager hands it to a person in the team ([Vendor teams](2026-11-20-vendor-teams-design.md)). The visual workflow **Assign task** step takes one person, usually from **Pick assignee**, which applies routing rules when the workflow runs.

Customers want to give a task to a team, to "the reviewers in the French team", or to a few people and teams together, without naming the person in advance. In a chain of tasks ([A file's human steps in order](2026-11-16-task-steps-in-order-design.md)) the later tasks are created at the start of the run, so the person has to be named days before the work reaches them.

How others do it:

- **Phrase TMS**: a job can be assigned to several providers (linguists or vendors), but only one linguist can accept it. A vendor picks its own linguist. Providers are ranked by language pair, not filtered by role. No group assignment.
- **Crowdin**: tasks go to members or vendors. Enterprise assigns a task to a team and can split the words between its members. The standard edition filters members by project role when assigning.

Options considered for who does the work once a task has several assignees:

| | Who works | Owners | Kept |
|---|---|---|---|
| **Claim** (chosen as the default) | First in the audience to claim it | One | Mark done, Reports, reminders, access, "different reviewer" |
| **Auto-assign** (chosen as an option) | One person the platform picks when the task opens | One | Same |
| Shared | Everyone in the audience together | Many | Needs split credit and a rule for Mark done. About 43 files assume one owner. Not built. |
| Split | One task per person, each with part of the strings | One per task | Already possible in a workflow with **For each** and **Assign task**. Not built here. |

## Decision

### The audience

New table `job_audience_entries`:

| Column | Notes |
|---|---|
| `id`, `organization_id`, `job_id` | FK `jobs`, cascade |
| `kind` | `user` or `team` |
| `user_id` | FK `users`, cascade. Set when `kind = 'user'`. |
| `team_id` | FK `teams`, cascade. Set when `kind = 'team'`. |
| `roles` | `organization_membership_role[]`, null for any role. Narrows the entry to people with one of these workspace roles. |
| `position` | The order the entries were given in. **First in the list** assigns in this order. |
| `created_at` | |

A check keeps exactly one of `user_id` and `team_id`, matching `kind`. Unique on `(job_id, user_id)` and `(job_id, team_id)`.

New columns on `jobs`:

- `assignment_mode`: `direct` (default: one owner, as today), `claim` or `auto`.
- `auto_strategy`: `least_busy`, `round_robin` or `first`, when the mode is `auto`. Same meanings as **Pick assignee**.
- `excluded_user_ids uuid[]`: people who may never own this task, for example the person who edited, so a proofreader is a different person (see Chains below).
- `exclude_after_job_owner`: never give this task to whoever owns the task it comes after (**Different reviewer**).
- `claim_within_hours`: optional. Who to tell if nobody has claimed the task this long after it opened.

A task with an audience and no owner is **unclaimed**. That is derived (`owner_user_id is null and exists an audience entry`). There is no new job status: an unclaimed open task is `waiting_for_review`, and an unclaimed waiting task is `queued` with `after_job_id`, as today.

**Who is in the audience** is worked out live, each time it is needed:

- a `user` entry: that person;
- a `team` entry: the team's members now. Someone who joins the team later sees its unclaimed tasks, and someone who leaves stops seeing them;
- in both cases, only people whose workspace role is in `roles` (when set).

**Who may own the task (eligible)** is someone in the audience who also:

- is an active member of the workspace whose role works on jobs (`jobs:write`), as owners must be today;
- is not in `excluded_user_ids`, nor the owner of the task before it when the task asks for a different reviewer;
- for a translate task only: is not in a vendor team (vendors cannot hold translate tasks), and can open the task's project: an admin or localization manager, a member of the project's team, or someone with a project access grant above viewer, directly or through a team.

A post-edit or proofread task on a file needs no project access: being in the audience is the grant, as being named owner of such a task already is (`job-owner.ts`), and the person reaches the project only through the task.

The same rule is one SQL helper in each language: `eligibilitySql` in `src/lib/projects/jobs/task-audience.ts`, and `EligibleOwnerSQL` in `internal/taskaudience`, used by both go-svc and the public API service. Keep them in step.

### Claim (the default)

- **Seeing it.** An unclaimed task shows to everyone eligible in **My jobs** under a new **Available** list, and in the jobs list with an **Available to me** filter. Its page shows the audience ("French team · Reviewers, Ana Silva") and a **Claim** button. **Open Editor** appears only after claiming. The editor is not locked for workspace members, as today, but saves count towards the task only from when someone owns it, the rule Reports already uses for waiting tasks.
- **Claiming** sets `owner_user_id` in one update that checks the task is still unclaimed and the person is still eligible. Two people claiming at once: one wins, the other gets `task_already_claimed`. A waiting task can be claimed before it opens, so a reviewer can take the second review ahead of time.
- **Releasing.** The owner can **Release** a task they have not marked done. It goes back to the audience, and everyone eligible is told again.
- **Managers** (anyone who may edit the task today) can give an unclaimed task straight to an eligible person, take it off its owner (back to unclaimed), or change the audience.
- **Vendor team managers** keep their hand-off: on a task whose audience includes their vendor team, they can give it to a person in the team, as they do today with `owner_team_id`.

### Auto-assign (the option)

When an `auto` task opens (at creation if it is already open, or when its earlier task ends), the platform picks one eligible person with `auto_strategy` and sets the owner. It uses the same functions as **Pick assignee** (`runtime/assignment-actions.ts`: `leastBusy`, round robin keyed by the task's audience). "Least busy" counts open tasks, as **Pick assignee** does.

- A waiting `auto` task is assigned when it opens, not when it is created, so the pick reflects who is free then.
- If nobody is eligible, the task stays unclaimed and becomes a `claim` task. The audience and the task's creator are told.
- A person given an `auto` task can release it, and it is assigned again, leaving them out.

### Notifications

New `issue_notifications` types (text column, no migration), shown in the Inbox, the email digest and the vendor task menu:

- `job_available`: a task you can claim is open. Sent to everyone eligible when an unclaimed task opens or is released. Deduplicated per task and person; the digest groups them.
- `job_unclaimed`: sent to the task's creator and the project's localization managers when `claim_within_hours` passes with no owner, and when an unclaimed task is due within a day (`job_due_soon` itself needs an owner).

Once someone owns the task, the existing notices apply: `job_assigned` (when given by a manager or auto-assigned), `job_opened`, `job_due_soon`, `job_overdue`.

### Activity log

- New `job_claimed` (actor: the person) and `job_released` (actor: the person, or a manager who took it off them).
- Auto-assignment logs `job_updated` with `changedFields: ["owner"]`, actor system, plus `strategy`.
- `job_created` and `job_updated` gain `assignment`: `{ mode, people, teams, roles }`, with counts and role names only, so no names or emails reach the log. `job_updated` adds `audience` to `changedFields`.
- Each new event goes in the web contract, `apps/go-svc/activity-log.go` and `internal/activitylog/contract.go`.

### Visual workflows

- **Assign task** gains:
  - **Assign to**: a list of people and teams. Each row can be fixed or come from a template, and has optional roles.
  - **How**: **Claim** or **Assign automatically** (with a strategy).
  - **Leave out**: people never given the task (`excludeAssigneeIds`, as on **Pick assignee**).
  - **Remind if unclaimed after** (hours).
- The current single **Assignee** field still works and means `direct`. Existing workflows do not change.
- **Pick assignee** stays for rule-based routing to one person. Its output can also be wired into **Assign to**.
- The **Job changed** trigger already fires on owner changes (`job.assignee_changed`). Its `assigneeId` output is empty while a task is unclaimed.
- Templates: TEP offers "assign to a team, first to claim" as its default in place of **Pick assignee**, with **Different reviewer** on its second and third steps. A Two-reviewer approval template does not exist yet; it waits on the [multi-reviewer approvals](2026-12-05-multi-reviewer-approvals-design.md) design.

### Chains and "different reviewer"

In a chain the later task's `excluded_user_ids` is filled from **Leave out** when it is created. **Different reviewer** sets `exclude_after_job_owner`: whoever owns the earlier task, whenever they came to own it, is not eligible for this one. Claiming and auto-assign check this at that moment, so it holds however the earlier task ended up being owned. Once the [multi-reviewer approvals](2026-12-05-multi-reviewer-approvals-design.md) design is built, a claim will also be refused (`approval_same_reviewer`) from anyone with an active approval in the earlier task.

### Public API and MCP

Both job-creation hosts (the web app's `/api/v1` and `public-api`) accept, alongside `ownerEmail`, for a file task with a step:

```json
"assignees": [{ "email": "ana@example.com" }, { "teamId": "…", "roles": ["reviewer"] }],
"assignment": { "mode": "auto", "strategy": "least_busy", "claimWithinHours": 24 }
```

`ownerEmail` and `assignees` together are refused (`invalid_job_assignees`). The request hash for `Idempotency-Key` includes them, the same on both hosts. Reading a job returns `assignees`, `assignment` (null for one owner) and `claimed`. `POST /v1/jobs/{jobId}/claim` and `/release` act as the key's owner, on both hosts, with the same rules as the app. Changing a task's owner keeps to its audience (`assignee_not_in_task_audience`).

The public API service has no auto-assign of its own. The web app's job change pump gives out an open `auto` task with no owner after `job.created`, `job.status_changed` or `job.assignee_changed`, leaving out whoever gave it back. For tasks the app makes, that is a no-op.

MCP: the project-manager server's job summaries carry `assignmentMode`, and new `claim_task` and `release_task` tools act for the signed-in member. The app's project actions take `assignees` (`{ userId }` or `{ teamId }`, with `roles`) and `assignment` on `create_job`, for a proofread task or the review step after AI work, and `claim` and `release` as job actions.

### Vendor teams

`owner_team_id` becomes a team entry in the audience with the `claim` mode. A one-off migration moves every open or waiting task with `owner_team_id` to that form, keeping its owner if it was handed to one, and the column is dropped in a later release. Giving a task to a vendor team (the owner picker, `ownerTeamId`) writes the team audience. Anyone in the team who works on jobs can now claim the team's unclaimed tasks, and team managers keep their hand-off, limited to their team's members. The access helpers `managedTeamTaskWhere` and `managedTeamTaskSQL` read the audience instead of `owner_team_id`.

## Delivery

Three pull requests:

1. **Audience and claim**: the table and columns, the eligibility helpers (web and Go), claim and release, the manager actions, the task page and **Available** lists, `job_available` and `job_unclaimed`, the activity events.
2. **Auto-assign and workflows**: the `auto` mode, the **Assign task** fields, the templates, the chain exclusions.
3. **API and vendor teams**: both API hosts and MCP, the `owner_team_id` migration.

## Implementation status (2026-12-05)

Built, in all three parts:

- Migrations `0211_task_audiences` (table and columns), `0212` (`position`), `0213` (`available_tasks_enabled` on notification preferences) and `0214_vendor_team_audiences` (the vendor-team move).
- Eligibility, claim and release on the web app (`task-audience.ts`) and in Go (`internal/taskaudience`). Project access applies to translate tasks only, with project access grants counted.
- Auto-assign (`auto-assign-task.ts`): at creation, when a waiting task opens, and on release, with `least_busy`, `round_robin` (a workflow step's turn, or whoever was given an `auto` task longest ago) and `first`. Everyone who has given the task back is left out, so it does not go back and forth. When nobody is left the task becomes a `claim` task, the audience is told it is available, and the creator and localization managers are told nobody could take it.
- The task page: **Who does it** with **Change** (mode, strategy, people and teams with roles, claim window), **Claim** and **Give back**. The Create job dialog can send a review to a team, first to claim, with a different reviewer. The jobs list has **Available to me**. Notification settings can mute **Available** notices.
- **Assign task** in visual workflows: **Who does it** (One person, First to claim it, Assign automatically), rows of people and teams (fixed or from an earlier step) each with roles, the strategy, **Different reviewer**, **Leave out** and the claim window. In config these are `assignmentMode`, `assignTo`, `autoStrategy`, `differentReviewer`, `excludeAssigneeIds` and `claimWithinHours`. TEP uses them.
- Both public API hosts and MCP, as above.
- Vendor teams, as above.

Not built:

- Dropping `jobs.owner_team_id` (a later release; nothing reads it now).
- `approval_same_reviewer` and a Two-reviewer approval template, which wait on the multi-reviewer approvals design.
- The app's desktop tool definitions for `create_job` live outside this repository; the server side takes the new fields.

## Consequences

- One owner stays the rule once a task is taken, so Mark done, Reports credit, due reminders, the Inbox notices and the "different reviewer" rule need no change for owned tasks.
- Everything that lists or opens tasks for a person adds "or unclaimed and eligible": My jobs, the jobs list filter, the task page, vendor access, and the Go copies of those. Opening the editor and Mark done still need ownership.
- A large team as the audience can send many `job_available` notices. They are grouped in the digest, and a person can mute **Available** notices in their notification settings.
- An unclaimed task has no owner to remind, which is why `job_unclaimed` goes to the creator and the managers instead.
- Live team membership means a task's audience can change after it is made. The audience is shown on the task page, so who can claim it is visible.
- Shared work on one task is not supported. Splitting a file between several people is done with several tasks.

## Open questions

- Should a person be limited in how many unclaimed tasks they can claim at once?
- Should the role filter also accept project roles (from project access grants) as well as workspace roles?
- Should claiming ask the person to accept the due date, as accepting a job does in Phrase?
