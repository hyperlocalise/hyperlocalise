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
import "server-only";

import { eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";

/**
 * Whether the workspace already has a project. Setup starts by creating one, so a workspace
 * with a project is past setup and must not run it again.
 */
export async function workspaceHasProject(organizationId: string): Promise<boolean> {
  const [project] = await db
    .select({ id: schema.projects.id })
    .from(schema.projects)
    .where(eq(schema.projects.organizationId, organizationId))
    .limit(1);
  return Boolean(project);
}
