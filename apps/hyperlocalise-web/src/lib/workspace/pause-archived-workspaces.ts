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
import { and, eq, inArray } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";

/**
 * Pauses whatever is still active in an archived workspace, including the public chat pages, which
 * are automations too. Archiving does this itself (go-svc, archiveWorkspace), but it did not always,
 * and nobody can open an archived workspace to do it by hand.
 */
export async function pauseArchivedWorkspaces() {
  const archived = db
    .select({ id: schema.organizations.id })
    .from(schema.organizations)
    .where(eq(schema.organizations.lifecycleStatus, "archived"));

  const automations = await db
    .update(schema.workspaceAutomations)
    .set({ status: "paused" })
    .where(
      and(
        eq(schema.workspaceAutomations.status, "active"),
        inArray(schema.workspaceAutomations.organizationId, archived),
      ),
    )
    .returning({ id: schema.workspaceAutomations.id });
  const workflows = await db
    .update(schema.visualWorkflows)
    .set({ status: "paused" })
    .where(
      and(
        eq(schema.visualWorkflows.status, "active"),
        inArray(schema.visualWorkflows.organizationId, archived),
      ),
    )
    .returning({ id: schema.visualWorkflows.id });

  return { automations: automations.length, workflows: workflows.length };
}
