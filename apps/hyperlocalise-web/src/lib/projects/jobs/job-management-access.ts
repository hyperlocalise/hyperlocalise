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

import { isWorkspaceOperatorRole } from "@/api/auth/policy";
import { db, schema } from "@/lib/database/client";

/**
 * Who may reassign, re-date, retitle or cancel a job: admins and localization managers, or the
 * person who created it. Translators and reviewers work the tasks given to them (claim, release,
 * mark done) and do not manage them.
 */
export function canManageAnyJob(role: string): boolean {
  return isWorkspaceOperatorRole(role);
}

/**
 * Narrows a job update or cancel to the jobs this person may manage, as an extra `where` beside
 * the access filter. `undefined` for a manager; otherwise only jobs they created.
 */
export function jobManagementWhere(input: { role: string; userId: string }): SQL | undefined {
  return canManageAnyJob(input.role) ? undefined : eq(schema.jobs.createdByUserId, input.userId);
}

/**
 * After a managed update or cancel found no job: whether the person was refused because they may
 * not manage it, rather than because they cannot see it. A job they cannot see stays not found.
 */
export async function isJobManagementRefused(input: {
  role: string;
  jobId: string;
  accessWhere: SQL | undefined;
}): Promise<boolean> {
  if (canManageAnyJob(input.role)) return false;
  const [visible] = await db
    .select({ id: schema.jobs.id })
    .from(schema.jobs)
    .where(and(eq(schema.jobs.id, input.jobId), input.accessWhere))
    .limit(1);
  return Boolean(visible);
}
