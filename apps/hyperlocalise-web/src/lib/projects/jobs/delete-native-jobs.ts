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
import { and, eq, inArray, ne, notExists, notInArray, type SQL } from "drizzle-orm";

import { db, schema, type DatabaseClient } from "@/lib/database/client";
import { updateJobs } from "@/lib/job-change-events/job-writes";

export type DeletedNativeJob = { id: string; kind: string; projectId: string | null };

/**
 * Deletes native jobs the caller can reach. A job that is running is left alone, so its workflow
 * never writes to a job that is gone; cancel it first. Provider mirrors are left alone too: the
 * next sync would bring them back, and the remote task would stay open.
 *
 * Rows that hang off a job (details, events, strings, task pricing) go with it or let it go
 * through their foreign keys; Reports already count a deleted task's work as it was.
 */
export async function deleteNativeJobs(input: {
  organizationId: string;
  jobIds: readonly string[];
  accessWhere: SQL | undefined;
  database?: DatabaseClient;
}): Promise<DeletedNativeJob[]> {
  if (input.jobIds.length === 0) {
    return [];
  }
  const database = input.database ?? db;

  return database.transaction(async (tx) => {
    const deletable = await tx
      .select({ id: schema.jobs.id })
      .from(schema.jobs)
      .where(
        and(
          inArray(schema.jobs.id, [...input.jobIds]),
          eq(schema.jobs.organizationId, input.organizationId),
          input.accessWhere,
          ne(schema.jobs.status, "running"),
          notExists(
            tx
              .select({ jobId: schema.externalJobDetails.jobId })
              .from(schema.externalJobDetails)
              .where(eq(schema.externalJobDetails.jobId, schema.jobs.id)),
          ),
        ),
      )
      .for("update", { of: schema.jobs });
    const ids = deletable.map((job) => job.id);
    if (ids.length === 0) {
      return [];
    }

    // A task waiting for one of these jobs opens now: deleting the job is how a manager moves
    // on without it (`waiting-task.ts`). Once the job is gone the task no longer points at it, so
    // the sweep that opens waiting tasks would leave it queued for good.
    await updateJobs(tx, {
      set: { status: "waiting_for_review", updatedAt: new Date() },
      where: and(
        inArray(schema.jobs.afterJobId, ids),
        notInArray(schema.jobs.id, ids),
        eq(schema.jobs.status, "queued"),
        eq(schema.jobs.kind, "proofread"),
      ),
    });

    return tx.delete(schema.jobs).where(inArray(schema.jobs.id, ids)).returning({
      id: schema.jobs.id,
      kind: schema.jobs.kind,
      projectId: schema.jobs.projectId,
    });
  });
}
