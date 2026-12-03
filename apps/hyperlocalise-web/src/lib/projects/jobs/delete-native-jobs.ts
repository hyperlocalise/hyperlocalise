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
import { and, eq, inArray, ne, notExists, type SQL } from "drizzle-orm";

import { db, schema, type DatabaseClient } from "@/lib/database/client";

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

  return database
    .delete(schema.jobs)
    .where(
      and(
        inArray(schema.jobs.id, [...input.jobIds]),
        eq(schema.jobs.organizationId, input.organizationId),
        input.accessWhere,
        ne(schema.jobs.status, "running"),
        notExists(
          database
            .select({ jobId: schema.externalJobDetails.jobId })
            .from(schema.externalJobDetails)
            .where(eq(schema.externalJobDetails.jobId, schema.jobs.id)),
        ),
      ),
    )
    .returning({
      id: schema.jobs.id,
      kind: schema.jobs.kind,
      projectId: schema.jobs.projectId,
    });
}
