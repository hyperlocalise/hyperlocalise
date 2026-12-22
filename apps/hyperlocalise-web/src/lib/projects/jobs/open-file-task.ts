/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { and, eq, isNotNull, isNull, ne, notExists, or, sql, type SQL } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";

type OpenTaskInput = {
  organizationId: string;
  /** Also match a task that has not opened yet, because it comes after an unfinished job. */
  includeWaiting?: boolean;
};

/**
 * A translate, post-edit or proofread task for a person that is still open, on a file or on chosen
 * strings.
 *
 * Post-edit and proofread tasks are stored as proofread jobs. A translate task is stored as a
 * translation job with its step in its metadata, which any caller can set, so it only counts
 * while it waits for review: no AI translation job is ever in that status
 * (`organization-operation-budget.ts`). A translate task never waits for an earlier job.
 *
 * The Go service keeps the same rule in `FileTaskStepSQL`
 * (apps/go-svc/internal/taskaudience/taskaudience.go). Keep them in step.
 */
export function openPersonTaskWhere(input: OpenTaskInput): SQL {
  const open = eq(schema.jobs.status, "waiting_for_review");
  const openTranslateTask = and(
    eq(schema.jobs.kind, "translation"),
    open,
    sql`coalesce(${schema.jobs.inputPayload}->'metadata'->>'workflowTaskStep', '') = 'translate'`,
  );
  const reviewTask = and(
    eq(schema.jobs.kind, "proofread"),
    input.includeWaiting
      ? or(open, and(eq(schema.jobs.status, "queued"), isNotNull(schema.jobs.afterJobId)))
      : open,
  );
  return and(
    eq(schema.jobs.organizationId, input.organizationId),
    or(reviewTask, openTranslateTask),
    or(isNull(schema.jobs.assigneeType), ne(schema.jobs.assigneeType, "agent")),
    notExists(
      db
        .select({ jobId: schema.externalJobDetails.jobId })
        .from(schema.externalJobDetails)
        .where(eq(schema.externalJobDetails.jobId, schema.jobs.id)),
    ),
  )!;
}

/**
 * An open task for a person (`openPersonTaskWhere`) that is on a file: the one
 * rule for "someone has this file's work". Used for what a task's owner may reach
 * (`task-access.ts`) and for what a workflow should not hand out a second time (the List work to
 * review step, which adds one exception of its own: a task waiting behind a failed job).
 *
 * The Go service keeps the same rule in apps/go-svc/vendor-access.go. Keep them in step.
 */
export function openFileTaskWhere(input: OpenTaskInput): SQL {
  return and(
    openPersonTaskWhere(input),
    sql`coalesce(${schema.jobs.inputPayload}->>'sourceFileId', '') <> ''`,
  )!;
}
