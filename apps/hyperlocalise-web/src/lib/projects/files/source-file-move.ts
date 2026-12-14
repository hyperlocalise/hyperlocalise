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
import { inferSupportedSourceUploadFormat } from "@/lib/translation/file-formats";

export type MoveRepositorySourceFileError =
  | { code: "source_file_not_found" }
  | { code: "unsupported_file" }
  | { code: "source_path_format_mismatch" }
  | { code: "source_path_taken" };

const UNIQUE_VIOLATION = "23505";

function isUniqueViolation(error: unknown): boolean {
  for (let current = error; typeof current === "object" && current !== null;) {
    if ("code" in current && current.code === UNIQUE_VIOLATION) return true;
    current = "cause" in current ? current.cause : undefined;
  }
  return false;
}

class SourcePathTakenError extends Error {}

/**
 * Renames or moves a native project file on its branch. The file keeps its id, versions,
 * strings, translations, comments and image or video variants; only the path they are found at
 * changes, so later uploads at the new path are new versions of the same file. The public API's
 * moveSourceFile does the same.
 */
export async function moveRepositorySourceFile(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  newSourcePath: string;
  /** The file's branch; the default branch when left out. */
  branchName?: string | null;
}): Promise<
  Result<{ repositorySourceFileId: string; sourcePath: string }, MoveRepositorySourceFileError>
> {
  const from = normalizeSourcePath(input.sourcePath);
  const to = normalizeSourcePath(input.newSourcePath.trim());
  const branchName = resolvedProjectBranchName(input.branchName);
  const format = inferSupportedSourceUploadFormat(to);
  if (!format) {
    return err({ code: "unsupported_file" });
  }

  try {
    return await db.transaction(async (tx) => {
      const [file] = await tx
        .select({ id: schema.repositorySourceFiles.id })
        .from(schema.repositorySourceFiles)
        .where(
          and(
            eq(schema.repositorySourceFiles.organizationId, input.organizationId),
            eq(schema.repositorySourceFiles.projectId, input.projectId),
            eq(schema.repositorySourceFiles.sourcePath, from),
            eq(schema.repositorySourceFiles.branchName, branchName),
          ),
        )
        .for("update");
      if (!file) {
        return err({ code: "source_file_not_found" as const });
      }
      if (from === to) {
        return ok({ repositorySourceFileId: file.id, sourcePath: to });
      }
      if (inferSupportedSourceUploadFormat(from) !== format) {
        return err({ code: "source_path_format_mismatch" as const });
      }

      try {
        await tx
          .update(schema.repositorySourceFiles)
          .set({ sourcePath: to })
          .where(eq(schema.repositorySourceFiles.id, file.id));
        await tx
          .update(schema.repositorySourceFileVersions)
          .set({ sourcePath: to })
          .where(eq(schema.repositorySourceFileVersions.repositorySourceFileId, file.id));
        await tx
          .update(schema.projectImageVariants)
          .set({ sourcePath: to })
          .where(eq(schema.projectImageVariants.repositorySourceFileId, file.id));
        await tx
          .update(schema.projectVideoVariants)
          .set({ sourcePath: to })
          .where(eq(schema.projectVideoVariants.repositorySourceFileId, file.id));
      } catch (error) {
        if (isUniqueViolation(error)) throw new SourcePathTakenError();
        throw error;
      }

      const contexts = schema.projectFileStringRepositoryContexts;
      const onBranch = and(
        eq(contexts.organizationId, input.organizationId),
        eq(contexts.projectId, input.projectId),
        eq(contexts.branchName, branchName),
      );
      // Context looked up for a file that was at the new path before belongs to no file now.
      await tx.delete(contexts).where(and(onBranch, eq(contexts.sourcePath, to)));
      await tx
        .update(contexts)
        .set({ sourcePath: to })
        .where(and(onBranch, eq(contexts.sourcePath, from)));

      return ok({ repositorySourceFileId: file.id, sourcePath: to });
    });
  } catch (error) {
    if (error instanceof SourcePathTakenError) {
      return err({ code: "source_path_taken" });
    }
    throw error;
  }
}
