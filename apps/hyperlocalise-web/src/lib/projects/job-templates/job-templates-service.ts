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
import { and, asc, eq, isNull } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { resolveWorkflowTaskAudience } from "@/lib/projects/jobs/create-workflow-task-job";

import {
  JOB_TEMPLATE_STEP_ORDER_ERROR_CODE,
  jobTemplateStepOrderError,
  type JobTemplateAssignment,
  type JobTemplateBody,
  type JobTemplateHead,
  type JobTemplateRecord,
  type JobTemplateStep,
} from "./job-template-types";

export type JobTemplateError = {
  code:
    | "job_template_not_found"
    | "job_template_name_taken"
    | "job_template_revision_conflict"
    | "job_template_archived"
    | "assignee_not_found"
    | "invalid_task_audience"
    | (string & {});
  message: string;
  details?: Record<string, unknown>;
};

type JobTemplateRow = typeof schema.jobTemplates.$inferSelect;

export function toJobTemplateRecord(row: JobTemplateRow): JobTemplateRecord {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    revision: row.revision,
    head: row.head,
    steps: row.steps,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function isUniqueViolation(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if ("code" in error && error.code === "23505") return true;
  const cause = "cause" in error ? error.cause : undefined;
  return typeof cause === "object" && cause !== null && "code" in cause && cause.code === "23505";
}

const nameTaken: JobTemplateError = {
  code: "job_template_name_taken",
  message: "Another job template has this name.",
};
const notFound: JobTemplateError = {
  code: "job_template_not_found",
  message: "Job template not found.",
};

/**
 * Checks that everyone a step names is a member and every team is the organization's, as a
 * task made from the step would. Applying checks again: people leave.
 */
export async function checkJobTemplateAssignment(input: {
  organizationId: string;
  assignment: JobTemplateAssignment;
}): Promise<Result<void, JobTemplateError>> {
  const { assignment } = input;
  if (assignment.mode === "claim" || assignment.mode === "auto") {
    const resolved = await resolveWorkflowTaskAudience({
      organizationId: input.organizationId,
      audience: {
        mode: assignment.mode,
        entries: assignment.audience,
        excludeWorkosUserIds: [],
      },
    });
    if (isErr(resolved)) return err(resolved.error);
    return ok(undefined);
  }
  if (assignment.mode === "direct") {
    const [member] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .innerJoin(
        schema.organizationMemberships,
        eq(schema.organizationMemberships.userId, schema.users.id),
      )
      .where(
        and(
          eq(schema.users.workosUserId, assignment.workosUserId),
          eq(schema.organizationMemberships.organizationId, input.organizationId),
        ),
      )
      .limit(1);
    if (!member) {
      return err({
        code: "assignee_not_found",
        message: "The assignee must be a member of this organization.",
      });
    }
  }
  return ok(undefined);
}

/** Refuses steps that cannot go in this order after this head (`jobTemplateStepOrderError`). */
function checkStepOrder(
  head: JobTemplateHead,
  steps: JobTemplateStep[],
): Result<void, JobTemplateError> {
  const message = jobTemplateStepOrderError(head, steps);
  return message ? err({ code: JOB_TEMPLATE_STEP_ORDER_ERROR_CODE, message }) : ok(undefined);
}

async function checkSteps(
  organizationId: string,
  steps: JobTemplateStep[],
): Promise<Result<void, JobTemplateError>> {
  for (const step of steps) {
    const checked = await checkJobTemplateAssignment({
      organizationId,
      assignment: step.assignment,
    });
    if (isErr(checked)) {
      return err({ ...checked.error, details: { ...checked.error.details, stepId: step.id } });
    }
  }
  return ok(undefined);
}

export async function listJobTemplates(input: {
  organizationId: string;
  includeArchived?: boolean;
}): Promise<JobTemplateRecord[]> {
  const rows = await db
    .select()
    .from(schema.jobTemplates)
    .where(
      and(
        eq(schema.jobTemplates.organizationId, input.organizationId),
        input.includeArchived ? undefined : isNull(schema.jobTemplates.archivedAt),
      ),
    )
    .orderBy(asc(schema.jobTemplates.name));
  return rows.map(toJobTemplateRecord);
}

export async function getJobTemplate(input: {
  organizationId: string;
  templateId: string;
}): Promise<Result<JobTemplateRecord, JobTemplateError>> {
  const [row] = await db
    .select()
    .from(schema.jobTemplates)
    .where(
      and(
        eq(schema.jobTemplates.organizationId, input.organizationId),
        eq(schema.jobTemplates.id, input.templateId),
      ),
    )
    .limit(1);
  return row ? ok(toJobTemplateRecord(row)) : err(notFound);
}

export async function createJobTemplate(input: {
  organizationId: string;
  userId: string | null;
  body: JobTemplateBody;
}): Promise<Result<JobTemplateRecord, JobTemplateError>> {
  const ordered = checkStepOrder(input.body.head, input.body.steps);
  if (isErr(ordered)) return ordered;
  const checked = await checkSteps(input.organizationId, input.body.steps);
  if (isErr(checked)) return checked;
  try {
    const [row] = await db
      .insert(schema.jobTemplates)
      .values({
        organizationId: input.organizationId,
        createdByUserId: input.userId,
        updatedByUserId: input.userId,
        name: input.body.name,
        description: input.body.description,
        head: input.body.head,
        steps: input.body.steps,
      })
      .returning();
    return ok(toJobTemplateRecord(row));
  } catch (error) {
    if (isUniqueViolation(error)) return err(nameTaken);
    throw error;
  }
}

/**
 * Saves a new revision. `expectedRevision` is the one the edit started from: if someone saved
 * since, nothing changes and the caller gets the current revision to start again from.
 */
export async function updateJobTemplate(input: {
  organizationId: string;
  templateId: string;
  userId: string | null;
  expectedRevision: number;
  changes: Partial<JobTemplateBody>;
}): Promise<Result<JobTemplateRecord, JobTemplateError>> {
  const current = await getJobTemplate(input);
  if (isErr(current)) return current;
  if (current.value.archivedAt) {
    return err({ code: "job_template_archived", message: "Restore the template to edit it." });
  }
  if (current.value.revision !== input.expectedRevision) {
    return err(revisionConflict(current.value.revision));
  }
  // The head and steps that will be saved, from the changes or as saved now.
  const ordered = checkStepOrder(
    input.changes.head ?? current.value.head,
    input.changes.steps ?? current.value.steps,
  );
  if (isErr(ordered)) return ordered;
  if (input.changes.steps) {
    const checked = await checkSteps(input.organizationId, input.changes.steps);
    if (isErr(checked)) return checked;
  }
  try {
    const [row] = await db
      .update(schema.jobTemplates)
      .set({
        ...(input.changes.name !== undefined ? { name: input.changes.name } : {}),
        ...(input.changes.description !== undefined
          ? { description: input.changes.description }
          : {}),
        ...(input.changes.head !== undefined ? { head: input.changes.head } : {}),
        ...(input.changes.steps !== undefined ? { steps: input.changes.steps } : {}),
        revision: input.expectedRevision + 1,
        updatedByUserId: input.userId,
      })
      .where(
        and(
          eq(schema.jobTemplates.organizationId, input.organizationId),
          eq(schema.jobTemplates.id, input.templateId),
          eq(schema.jobTemplates.revision, input.expectedRevision),
        ),
      )
      .returning();
    if (!row) {
      const latest = await getJobTemplate(input);
      if (isErr(latest)) return latest;
      return err(revisionConflict(latest.value.revision));
    }
    return ok(toJobTemplateRecord(row));
  } catch (error) {
    if (isUniqueViolation(error)) return err(nameTaken);
    throw error;
  }
}

function revisionConflict(revision: number): JobTemplateError {
  return {
    code: "job_template_revision_conflict",
    message: "Someone saved this template since you opened it. Reload it and try again.",
    details: { revision },
  };
}

/** Archives or restores a template. Archiving keeps it readable for the jobs it made. */
export async function setJobTemplateArchived(input: {
  organizationId: string;
  templateId: string;
  userId: string | null;
  archived: boolean;
}): Promise<Result<JobTemplateRecord, JobTemplateError>> {
  try {
    const [row] = await db
      .update(schema.jobTemplates)
      .set({ archivedAt: input.archived ? new Date() : null, updatedByUserId: input.userId })
      .where(
        and(
          eq(schema.jobTemplates.organizationId, input.organizationId),
          eq(schema.jobTemplates.id, input.templateId),
        ),
      )
      .returning();
    return row ? ok(toJobTemplateRecord(row)) : err(notFound);
  } catch (error) {
    if (isUniqueViolation(error)) return err(nameTaken);
    throw error;
  }
}
