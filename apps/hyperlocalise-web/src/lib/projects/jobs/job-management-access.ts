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
import { eq, type SQL } from "drizzle-orm";

import { isWorkspaceOperatorRole } from "@/api/auth/policy";
import { schema } from "@/lib/database/client";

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
