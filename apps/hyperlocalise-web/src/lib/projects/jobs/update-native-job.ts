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
import { and, eq, type SQL } from "drizzle-orm";

import { db, schema, type DatabaseClient } from "@/lib/database/client";
import { updateJobs } from "@/lib/job-change-events/job-writes";
import { assertAssignableIssueAssignee } from "@/lib/projects/issue-sheet/issue-sheet-assignee";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";

import {
  canOwnFileTaskOutsideTeam,
  isFileTaskForPeople,
  readJobSourceFileId,
  refuseVendorOwnerUnlessFileTask,
} from "./job-owner";
import { isAssignableVendorTeam } from "./team-task";

export type UpdateNativeJobInput = {
  title?: string;
  description?: string | null;
  ownerWorkosUserId?: string | null;
  /**
   * Gives the task to a vendor team instead of a person; its managers hand it on
   * (`team-task.ts`). Setting `ownerWorkosUserId` takes it from the team.
   */
  ownerTeamId?: string;
  /** An ISO date; null clears the due date. */
  dueAt?: string | null;
};

export type UpdateNativeJobError =
  | { code: "job_not_found" }
  | { code: "provider_job_not_updatable"; message: string }
  | { code: "owner_not_found"; message: string }
  | { code: "assignee_not_assignable"; message: string }
  | { code: "vendor_owner_not_allowed"; message: string }
  | { code: "team_not_assignable"; message: string }
  | { code: "project_required"; message: string };

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function readMetadata(inputPayload: unknown): Record<string, string> {
  if (!isPlainRecord(inputPayload)) {
    return {};
  }
  const metadata = inputPayload.metadata;
  if (!isPlainRecord(metadata)) {
    return {};
  }
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (typeof value === "string") {
      next[key] = value;
    }
  }
  return next;
}

async function resolveOwnerUserId(input: {
  organizationId: string;
  workosUserId: string;
  database: DatabaseClient;
}): Promise<string | null> {
  const [owner] = await input.database
    .select({ id: schema.users.id })
    .from(schema.users)
    .innerJoin(
      schema.organizationMemberships,
      eq(schema.organizationMemberships.userId, schema.users.id),
    )
    .where(
      and(
        eq(schema.users.workosUserId, input.workosUserId),
        eq(schema.organizationMemberships.organizationId, input.organizationId),
      ),
    )
    .limit(1);

  return owner?.id ?? null;
}

/** Updates native job title, description, owner, and/or due date. Rejects provider-backed jobs. */
export async function updateNativeJob(input: {
  organizationId: string;
  jobId: string;
  body: UpdateNativeJobInput;
  accessWhere: SQL;
  /** The person making the change; recorded so they are not told about their own assignment. */
  actorUserId?: string;
  database?: DatabaseClient;
}): Promise<Result<{ id: string; kind: string; projectId: string | null }, UpdateNativeJobError>> {
  const database = input.database ?? db;
  const ownerChanging = Object.hasOwn(input.body, "ownerWorkosUserId");
  const titleChanging = input.body.title !== undefined;
  const descriptionChanging = Object.hasOwn(input.body, "description");

  return database.transaction(async (tx) => {
    const [existing] = await tx
      .select({
        id: schema.jobs.id,
        projectId: schema.jobs.projectId,
        kind: schema.jobs.kind,
        status: schema.jobs.status,
        afterJobId: schema.jobs.afterJobId,
        inputPayload: schema.jobs.inputPayload,
        ownerUserId: schema.jobs.ownerUserId,
        externalProviderKind: schema.externalJobDetails.providerKind,
      })
      .from(schema.jobs)
      .leftJoin(schema.externalJobDetails, eq(schema.externalJobDetails.jobId, schema.jobs.id))
      .where(and(eq(schema.jobs.id, input.jobId), input.accessWhere))
      .limit(1)
      .for("update", { of: schema.jobs });

    if (!existing) {
      return err({ code: "job_not_found" as const });
    }

    if (existing.externalProviderKind) {
      return err({
        code: "provider_job_not_updatable" as const,
        message: "Use the TMS provider job update endpoint for provider-backed jobs",
      });
    }

    if (!existing.projectId) {
      return err({
        code: "project_required" as const,
        message: "Job must belong to a project to update owner or metadata",
      });
    }

    const updates: {
      assigneeType?: "user" | "agent" | null;
      ownerUserId?: string | null;
      ownerTeamId?: string | null;
      inputPayload?: Record<string, unknown>;
      dueAt?: Date | null;
      updatedAt: Date;
    } = {
      updatedAt: new Date(),
    };

    if (input.body.dueAt !== undefined) {
      updates.dueAt = input.body.dueAt === null ? null : new Date(input.body.dueAt);
    }

    const fileTask = isFileTaskForPeople({
      kind: existing.kind,
      status: existing.status,
      afterJobId: existing.afterJobId,
      sourceFileId: readJobSourceFileId(existing.inputPayload),
    });

    if (input.body.ownerTeamId !== undefined) {
      const vendorTeam =
        fileTask &&
        (await isAssignableVendorTeam({
          organizationId: input.organizationId,
          teamId: input.body.ownerTeamId,
          database: tx,
        }));
      if (!vendorTeam) {
        return err({
          code: "team_not_assignable" as const,
          message:
            "Only an open or waiting post-edit or proofread task on a file can be given to a vendor team, and only to one with a manager who works on jobs",
        });
      }
      // With the team and no one on it yet, for its managers to hand out, even when it was with
      // the team already: that takes it back from the person it was handed to.
      updates.ownerTeamId = input.body.ownerTeamId;
      updates.ownerUserId = null;
      updates.assigneeType = null;
    } else if (ownerChanging) {
      // Choosing anyone but the task's current owner takes it from the team it was given to.
      updates.ownerTeamId = null;
      if (input.body.ownerWorkosUserId == null) {
        updates.ownerUserId = null;
        updates.assigneeType = null;
      } else {
        const resolvedOwnerId = await resolveOwnerUserId({
          organizationId: input.organizationId,
          workosUserId: input.body.ownerWorkosUserId,
          database: tx,
        });
        if (!resolvedOwnerId) {
          return err({
            code: "owner_not_found" as const,
            message: "Assigned owner must be an organization member",
          });
        }

        // An open task on a file can go to a vendor or to any member who works on jobs,
        // whatever the project's team; anyone who can open the project can be given any job,
        // as before; a vendor is given nothing else (`job-owner.ts`).
        const vendorAllowed = await refuseVendorOwnerUnlessFileTask({
          organizationId: input.organizationId,
          ownerUserId: resolvedOwnerId,
          fileTask,
          database: tx,
        });
        if (isErr(vendorAllowed)) {
          return err(vendorAllowed.error);
        }
        const assignable =
          (fileTask &&
            (await canOwnFileTaskOutsideTeam({
              organizationId: input.organizationId,
              userId: resolvedOwnerId,
              database: tx,
            }))) ||
          !isErr(
            await assertAssignableIssueAssignee({
              organizationId: input.organizationId,
              projectId: existing.projectId,
              assigneeUserId: resolvedOwnerId,
              database: tx,
            }),
          );
        if (!assignable) {
          return err({
            code: "assignee_not_assignable" as const,
            message: "Assigned owner must be an active member with project access",
          });
        }
        updates.ownerUserId = resolvedOwnerId;
        updates.assigneeType = "user";
        if (resolvedOwnerId === existing.ownerUserId) {
          delete updates.ownerTeamId;
        }
      }
    }

    if (titleChanging || descriptionChanging) {
      const currentPayload = isPlainRecord(existing.inputPayload) ? existing.inputPayload : {};
      const metadata = readMetadata(existing.inputPayload);

      if (titleChanging) {
        metadata.title = input.body.title!;
      }

      if (descriptionChanging) {
        if (input.body.description == null || input.body.description.trim().length === 0) {
          delete metadata.description;
        } else {
          metadata.description = input.body.description.trim();
        }
      }

      updates.inputPayload = {
        ...currentPayload,
        metadata,
      };
    }

    const [updated] = await updateJobs(tx, {
      actorUserId: input.actorUserId,
      set: updates,
      where: and(
        eq(schema.jobs.id, input.jobId),
        eq(schema.jobs.organizationId, input.organizationId),
      ),
      returning: { id: schema.jobs.id },
    });

    if (!updated) {
      return err({ code: "job_not_found" as const });
    }

    // Callers log job_updated after the transaction commits, so they need the job's kind.
    return ok({ id: updated.id, kind: existing.kind, projectId: existing.projectId });
  });
}
