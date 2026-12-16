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
import { normalizeSourcePath } from "@/lib/file-storage/records";
import { resolvedProjectBranchName } from "@/lib/projects/branches/project-branch-name";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import { tagSyncChanges } from "@/lib/sync/sync-changes";

export type DeleteRepositorySourceFileError = { code: "source_file_not_found" };

/**
 * Removes a native project file from one branch. Its versions, strings, translations, visual
 * context and image or video variants go with it through their cascading foreign keys, the
 * same way deleting a branch removes its files. Stored file bytes stay, like they do there.
 */
export async function deleteRepositorySourceFile(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  /** The file's branch; the default branch when left out. */
  branchName?: string | null;
  /** The person deleting the file; stored on the change-log rows of its strings. */
  actorUserId: string;
}): Promise<Result<{ repositorySourceFileId: string }, DeleteRepositorySourceFileError>> {
  const [deleted] = await db.transaction(async (tx) => {
    await tagSyncChanges(tx, { actor: { actorKind: "user", actorUserId: input.actorUserId } });
    return tx
      .delete(schema.repositorySourceFiles)
      .where(
        and(
          eq(schema.repositorySourceFiles.organizationId, input.organizationId),
          eq(schema.repositorySourceFiles.projectId, input.projectId),
          eq(schema.repositorySourceFiles.sourcePath, normalizeSourcePath(input.sourcePath)),
          eq(schema.repositorySourceFiles.branchName, resolvedProjectBranchName(input.branchName)),
        ),
      )
      .returning({ id: schema.repositorySourceFiles.id });
  });

  if (!deleted) {
    return err({ code: "source_file_not_found" });
  }

  return ok({ repositorySourceFileId: deleted.id });
}
