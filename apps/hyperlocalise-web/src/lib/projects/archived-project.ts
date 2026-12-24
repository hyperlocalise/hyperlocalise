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
import { and, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";

/** The error of an upload or a new job refused because its project is archived. */
export const PROJECT_ARCHIVED_ERROR = {
  code: "project_archived",
  message: "This project is archived. Restore it to upload files or create jobs.",
} as const;

/**
 * Whether a native project is archived: it keeps everything in it, but takes no uploads and no new
 * jobs until it is restored. A project of another TMS is inactive for that TMS's own reasons, so
 * it never counts.
 *
 * Keep in step with `AssertNotArchived` in internal/nativeproject/archived.go.
 */
export async function projectIsArchived(projectId: string): Promise<boolean> {
  const [archived] = await db
    .select({ id: schema.projects.id })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, projectId),
        eq(schema.projects.source, "native"),
        eq(schema.projects.isActive, false),
      ),
    )
    .limit(1);
  return archived !== undefined;
}
