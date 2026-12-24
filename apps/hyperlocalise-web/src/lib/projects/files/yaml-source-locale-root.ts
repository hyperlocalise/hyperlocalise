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
import { and, eq, isNull, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { resolvedProjectBranchName } from "@/lib/projects/branches/project-branch-name";

import { yamlRootNamesLocale } from "./yaml-locale-root";

/**
 * The top-level key of a Rails-style YAML source file, read from its saved strings: the only one
 * the file has, naming the project's source locale. Null for any other file.
 */
export async function loadYamlSourceLocaleRoot(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  /** The file's branch; the default branch when left out. */
  branchName?: string | null;
}): Promise<string | null> {
  const rows = await db
    .selectDistinct({
      root: sql<string>`split_part(${schema.projectTranslationKeys.key}, '.', 1)`,
      sourceLocale: schema.projects.sourceLocale,
    })
    .from(schema.projectTranslationKeys)
    .innerJoin(
      schema.repositorySourceFiles,
      eq(schema.repositorySourceFiles.id, schema.projectTranslationKeys.repositorySourceFileId),
    )
    .innerJoin(schema.projects, eq(schema.projects.id, schema.repositorySourceFiles.projectId))
    .where(
      and(
        eq(schema.repositorySourceFiles.organizationId, input.organizationId),
        eq(schema.repositorySourceFiles.projectId, input.projectId),
        eq(schema.repositorySourceFiles.sourcePath, input.sourcePath),
        eq(schema.repositorySourceFiles.branchName, resolvedProjectBranchName(input.branchName)),
        // Strings a sync dropped are not in the file any more.
        isNull(schema.projectTranslationKeys.hiddenBySyncAt),
      ),
    )
    .limit(2);
  const [only] = rows;
  if (rows.length !== 1 || !only?.sourceLocale) {
    return null;
  }
  return yamlRootNamesLocale(only.root, only.sourceLocale) ? only.root : null;
}
