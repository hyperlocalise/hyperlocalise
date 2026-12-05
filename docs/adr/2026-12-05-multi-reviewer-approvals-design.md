# Multiple reviews of a translation

**Status:** Proposed

A visual workflow decides how many reviews a file gets, by chaining proofread tasks. Each translation records every approval: who gave it, when, for which text and in which task. The editor shows the count, and a workflow can wait for enough approvals before it delivers.

## Context

Customers working under Medical Device Regulation (MDR) need two different reviewers to approve every translation. An audit then asks which text was approved, by whom and when.

What we have today:

- **Approval** (`project_translations`): approving sets `status = 'approved'`, `reviewed_by_user_id` and `reviewed_at` (`apps/go-svc/editor-cat-mutations.go`). A second approval overwrites the first reviewer, so there is no count and no list of approvers. Variant and image rows work the same way.
- **History**: `project_translation_revisions` stores every saved text with its actor. The Revisions tab shows a word diff (`content-editor-revision-diff.ts`). Activity logs `string_segment_translation_updated` (with `beforeRevision` and `afterRevision`) and `string_segment_approved`.
- **Source strings**: an editor source-text edit (`editor-cat-source-text.go`) logs no activity. Bulk API writes log `project_strings_updated` with counts only.
- **Workflows**: the **Assign task** step (`action.create_task`) makes a translate, post-edit or proofread task with an owner, and `afterJobId` opens it only when an earlier task is finished ([A file's human steps in order](2026-11-16-task-steps-in-order-design.md)). **Check progress** (`action.check_progress`) counts translations by status. **Human Approval** asks one user or team for one decision.

How others do it:

- **Phrase TMS**: a project's workflow is a list of steps (Translation, Revision, Client review, up to 15). A second review is a second Revision step. Editing a segment removes its confirmation. Its docs show no setting for a number of approvals, and no per-segment record of who confirmed it in each step.
- **Phrase Strings**: one review stage (Untranslated, Translated, Reviewed). A changed translation must be reviewed again.
- **Crowdin**: per-string History lists approvals with the user. Enterprise chains Proofreading steps in a workflow. Its docs show no setting for a number of approvals.

All three put the number of reviews in the workflow, not in a count setting. None shows, for one translation, every reviewer who approved its current text.

A required-approvals project setting was considered and dropped. It would have changed the meaning of `approved` on every approval path (editor, bulk, MCP, API, variants, images) and needed a separate rule against self-approval. Chained tasks already give each review its own owner and due date, and let the reviews be different roles, such as a linguist and then a regulatory reviewer.

## Decision

**A review is a proofread task, and how many reviews run is how many tasks the workflow makes.** No new project setting.

### Approvals are records

New table `project_translation_approvals`:

| Column | Notes |
|---|---|
| `id`, `organization_id`, `project_id` | |
| `translation_id` | FK `project_translations`, cascade |
| `revision_id` | FK `project_translation_revisions`: the text that was approved |
| `job_id` | FK `jobs`, set null. The proofread task this approval was given in, if any. |
| `user_id` | FK `users`, set null. `actor_kind` keeps the row readable after a user is deleted. |
| `created_at` | |
| `revoked_at`, `revoked_by_user_id`, `revoked_reason` | `unapproved`, `rejected`, `source_changed`. The row is never deleted. |

Unique on `(translation_id, revision_id, user_id) where revoked_at is null`: a person approves a given text once. Index on `(translation_id, revision_id) where revoked_at is null` for counting.

**Which task.** The editor does not know which task a reviewer opened it from. go-svc sets `job_id` to the approver's open proofread task that covers the translation's file and language. A waiting task (`queued` with an earlier job) is not open and never gets the approval, the same rule Reports uses for saves. If there is none (ad hoc approval), `job_id` stays null. If there are several, it picks the one opened first.

**An approval counts while it is for the current text.** Saving new text writes a new revision, so earlier approvals stop counting. They stay in the table, with no revocation, because they were valid for the text they approved. Restoring an older revision writes a new revision too, so it does not bring back that text's approvals.

### Approving

The approve mutation, in one transaction that locks the translation row:

1. Inserts an approval for the current revision. Approving a text you already approved is a no-op.
2. Sets `status = 'approved'`, `reviewed_by_user_id` and `reviewed_at`, as today. The last approver is the one stored there.

So approving a translation that is already `approved` is allowed and adds a row. That is how the second reviewer signs off. The editor shows Approve while the current user has not approved the current text, whatever the status, and "Approved by you" once they have.

**Unapprove** revokes the caller's own approval. Managers can revoke anyone's. When no active approval is left on the current text, the status goes back to `needs_review`.

**Reject** sets `rejected` as today and revokes every active approval on the current text, with reason `rejected`.

**Source change** with `approvedTranslationsOnSourceChange = needs_review` revokes approvals on the current text, with reason `source_changed`. With `stay_approved` they stay.

Every approval path goes through this one function in go-svc: editor approve, bulk status (`bulk_update_status`), approve-on-save (`project.route.ts`, `mcp-update-translation.ts`, `translator-tools.ts`), and variant and image approval.

### Showing the count

- Segment reads return `approvalCount` (active approvals on the current text) and `approvals: [{ userId, displayName, jobId, createdAt }]`.
- The editor shows a badge such as "2 approvals" on each translation. Hovering it lists who approved and in which task.
- The queue gets an **Approvals** filter: none, 1, 2 or more, and "not approved by me". A reviewer in the second task uses "not approved by me" to see their work.
- The Revisions tab shows, on each revision, who approved that text and when. For an audit, this answers "what text did each reviewer approve".
- The public API and MCP `get_editor_string` return the same two fields. Existing fields keep their meaning.

### Activity log

- `string_segment_approved` gains `revisionId`, `jobId` and `approvalCount`. The Activity tab shows "Approved (2 approvals)".
- New `string_segment_approval_revoked`: `revisionId` and `reason`.
- New `string_source_updated`: an editor source-text edit, with `beforeText` and `afterText` for the source language. It stays in the activity log and is not sent to analytics.
- New `string_added`: one event per key created through the editor, a file upload or the API, capped per request. Larger batches log one `project_strings_updated` event that lists the key ids.

### Workflows

Both proofread tasks are made when the run reaches them, with their owners and due dates. The second is **waiting** (stored as `queued` with a link to the first) and opens about a minute after the first is marked done or cancelled ([A file's human steps in order](2026-11-16-task-steps-in-order-design.md)). A cancelled first review counts as skipped, so the second opens anyway. The `minApprovals` gate below is what catches a file that ends up with only one review.

A two-review workflow for MDR, built from existing steps:

1. **Machine translate** or **Assign task** (translate or post-edit).
2. **Assign task**: proofread, owner A.
3. **Assign task**: proofread, owner B, `afterJobId` set to step 2's task.
4. **Check progress** with `minApprovals: 2`, wait until it passes, then **Content sync** or export.

Changes:

- **Check progress** gains `minApprovals` (default 1). Its output adds `meetsMinApprovals`, `belowMinApprovals` (the count of translations with fewer active approvals) and `approvalCounts` (translations by approval count: 0, 1, 2, 3 or more). `isApproved` keeps its meaning (every translation has status `approved`).
- **Assign task** for proofread refuses, with `assignee_same_as_previous_review`, an owner who also owns the proofread task named in `afterJobId`, when the new option `differentReviewer` is on. **Pick assignee** already has **Leave out** (`excludeAssigneeIds`, added with the TEP fix in [A file's human steps in order](2026-11-16-task-steps-in-order-design.md)): wire the earlier pick's `assigneeId` into it so the step never picks the earlier task's reviewer. Both tasks are made at the start of the run (the second waits), so these checks compare owners, not approvals: nobody has approved anything yet when the second task is made.
- A manager can change a task's owner later. So when `differentReviewer` is on, go-svc also refuses an approval in the second task from someone who has an active approval on the same text from the first task (`approval_same_reviewer`).
- The template gallery gets a **Two-reviewer approval** template with the four steps above.

**Human Approval** is unchanged. Two sign-offs on a workflow decision are two Human Approval nodes in a row.

### Delivery

After the first review a translation is already `approved`, so exports, OTA and content sync, which read `status = 'approved'`, could ship text only one person reviewed. This design does not change them. The workflow gates delivery with **Check progress** and `minApprovals`. A project that delivers outside a workflow (for example OTA on every approval) gets one review's worth of protection, and the workflow editor warns when a project with OTA on approval uses a two-review template.

## Consequences

- One migration adds one table. Nothing changes for projects and workflows that do not use the new options.
- Approvals given before this change have no row. Their translations keep their status, show a count of 0 until approved again, and the audit trail starts from this change. A one-off backfill writes one row per currently approved translation from `reviewed_by_user_id` and `reviewed_at`, marked `actor_kind = 'backfill'`, so the count is not 0 on day one.
- Approving needs the current revision id. A translation written before revisions existed gets a revision the first time someone approves it.
- An edit in the second review clears the count for that text, as in Phrase. Whether the first reviewer then looks again is up to the workflow, for example a third proofread task when `approvalCounts` shows translations back at 1.
- Counting approvals adds a lookup to segment reads and a lateral count to the queue filter. The partial index keeps both small. The queue filter should be measured on large projects.
- `job_id` is a best guess when a reviewer has more than one open proofread task on the same file and language.

## Open questions

- Should the editor take the task id from the task's link (`?taskId=`), so `job_id` is exact instead of looked up?
- Should "not approved by me" become the default queue filter inside a proofread task?
