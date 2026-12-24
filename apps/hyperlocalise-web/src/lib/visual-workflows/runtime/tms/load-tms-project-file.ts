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
import { getRepositorySourceFileVersionForStoredFile } from "@/lib/file-storage/records";

export type TmsProjectFile = {
  projectId: string;
  sourcePath: string;
  branchName: string;
  sourceLocale: string | null;
  targetLocales: string[];
};

/** The project file that an uploaded source file is a version of. */
export async function loadTmsProjectFile(
  organizationId: string,
  storedFileId: string,
): Promise<TmsProjectFile | null> {
  if (!storedFileId) return null;
  const version = await getRepositorySourceFileVersionForStoredFile({
    organizationId,
    fileId: storedFileId,
  });
  if (!version) return null;
  const [file] = await db
    .select({
      projectId: schema.repositorySourceFiles.projectId,
      sourcePath: schema.repositorySourceFiles.sourcePath,
      branchName: schema.repositorySourceFiles.branchName,
      sourceLocale: schema.projects.sourceLocale,
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.repositorySourceFiles)
    .innerJoin(schema.projects, eq(schema.projects.id, schema.repositorySourceFiles.projectId))
    .where(
      and(
        eq(schema.repositorySourceFiles.id, version.repositorySourceFileId),
        eq(schema.repositorySourceFiles.organizationId, organizationId),
        eq(schema.projects.source, "native"),
      ),
    )
    .limit(1);
  return file ?? null;
}
