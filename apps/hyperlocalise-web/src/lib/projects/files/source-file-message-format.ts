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
import { type MessageFormat, normalizeMessageFormat } from "@/lib/i18n/message-format";
import {
  normalizePlaceholderPatterns,
  resolvePlaceholderPatterns,
} from "@/lib/i18n/placeholder-patterns";
import { resolvedProjectBranchName } from "@/lib/projects/branches/project-branch-name";

export interface RepositorySourceFilePlaceholderSettings {
  messageFormat: MessageFormat;
  /** The patterns the file uses: its own, or the project's when it has none. */
  placeholderPatterns: string[];
  /** The file's own patterns; null when it uses the project's. */
  filePlaceholderPatterns: string[] | null;
  /** The project's default patterns. */
  projectPlaceholderPatterns: string[];
}

function placeholderSettings(row: {
  messageFormat: string;
  placeholderPatterns: unknown;
  projectPlaceholderPatterns: unknown;
}): RepositorySourceFilePlaceholderSettings {
  return {
    messageFormat: normalizeMessageFormat(row.messageFormat),
    placeholderPatterns: resolvePlaceholderPatterns(
      row.placeholderPatterns,
      row.projectPlaceholderPatterns,
    ),
    filePlaceholderPatterns:
      row.placeholderPatterns === null
        ? null
        : normalizePlaceholderPatterns(row.placeholderPatterns),
    projectPlaceholderPatterns: normalizePlaceholderPatterns(row.projectPlaceholderPatterns),
  };
}

const placeholderSettingsColumns = {
  messageFormat: schema.repositorySourceFiles.messageFormat,
  placeholderPatterns: schema.repositorySourceFiles.placeholderPatterns,
  projectPlaceholderPatterns: schema.projects.placeholderPatterns,
};

function sourceFileWhere(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  branchName?: string | null;
}) {
  return and(
    eq(schema.repositorySourceFiles.organizationId, input.organizationId),
    eq(schema.repositorySourceFiles.projectId, input.projectId),
    eq(schema.repositorySourceFiles.sourcePath, normalizeSourcePath(input.sourcePath)),
    eq(schema.repositorySourceFiles.branchName, resolvedProjectBranchName(input.branchName)),
  );
}

export async function getRepositorySourceFileMessageFormat(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  /** The file's branch; the default branch when left out. */
  branchName?: string | null;
}): Promise<MessageFormat | null> {
  const [row] = await db
    .select({ messageFormat: schema.repositorySourceFiles.messageFormat })
    .from(schema.repositorySourceFiles)
    .where(sourceFileWhere(input))
    .limit(1);

  return row ? normalizeMessageFormat(row.messageFormat) : null;
}

export async function getRepositorySourceFilePlaceholderSettings(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  /** The file's branch; the default branch when left out. */
  branchName?: string | null;
}): Promise<RepositorySourceFilePlaceholderSettings | null> {
  const [row] = await db
    .select(placeholderSettingsColumns)
    .from(schema.repositorySourceFiles)
    .innerJoin(schema.projects, eq(schema.projects.id, schema.repositorySourceFiles.projectId))
    .where(sourceFileWhere(input))
    .limit(1);

  return row ? placeholderSettings(row) : null;
}

/**
 * Validation-only settings: changing them does not re-ingest the file.
 * Omitted `placeholderPatterns` keeps the file's patterns; null makes the file use the project's.
 */
export async function updateRepositorySourceFilePlaceholderSettings(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  messageFormat: MessageFormat;
  placeholderPatterns?: string[] | null;
  /** The file's branch; the default branch when left out. */
  branchName?: string | null;
}): Promise<RepositorySourceFilePlaceholderSettings | null> {
  const [file] = await db
    .select({ id: schema.repositorySourceFiles.id })
    .from(schema.repositorySourceFiles)
    .where(sourceFileWhere(input))
    .limit(1);
  if (!file) {
    return null;
  }

  await db
    .update(schema.repositorySourceFiles)
    .set({
      messageFormat: input.messageFormat,
      ...(input.placeholderPatterns === undefined
        ? {}
        : {
            placeholderPatterns:
              input.placeholderPatterns === null
                ? null
                : normalizePlaceholderPatterns(input.placeholderPatterns),
          }),
    })
    .where(eq(schema.repositorySourceFiles.id, file.id));

  return getRepositorySourceFilePlaceholderSettings(input);
}

/** The project's default custom placeholder patterns; null when the project is not found. */
export async function getProjectPlaceholderPatterns(input: {
  organizationId: string;
  projectId: string;
}): Promise<string[] | null> {
  const [row] = await db
    .select({ placeholderPatterns: schema.projects.placeholderPatterns })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.organizationId, input.organizationId),
        eq(schema.projects.id, input.projectId),
      ),
    )
    .limit(1);
  return row ? normalizePlaceholderPatterns(row.placeholderPatterns) : null;
}

/**
 * Sets the project's default custom placeholder patterns. Every file without its own patterns
 * uses them from its next read. Null when the project is not found.
 */
export async function updateProjectPlaceholderPatterns(input: {
  organizationId: string;
  projectId: string;
  placeholderPatterns: string[];
}): Promise<string[] | null> {
  const [row] = await db
    .update(schema.projects)
    .set({ placeholderPatterns: normalizePlaceholderPatterns(input.placeholderPatterns) })
    .where(
      and(
        eq(schema.projects.organizationId, input.organizationId),
        eq(schema.projects.id, input.projectId),
      ),
    )
    .returning({ placeholderPatterns: schema.projects.placeholderPatterns });
  return row ? normalizePlaceholderPatterns(row.placeholderPatterns) : null;
}
