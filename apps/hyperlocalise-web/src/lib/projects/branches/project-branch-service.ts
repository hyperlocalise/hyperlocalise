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
import { and, desc, eq, inArray, sql } from "drizzle-orm";

import { db, schema, type DatabaseClient } from "@/lib/database/client";
import { ProjectServiceBase } from "@/lib/projects/project-service-base";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import { tagSyncChanges, userOrSystemSyncActor } from "@/lib/sync/sync-changes";

import {
  DEFAULT_PROJECT_BRANCH_NAME,
  isValidProjectBranchName,
  normalizeProjectBranchName,
} from "./project-branch-name";

export type ProjectBranchStatus = "active" | "merged";

export type ProjectBranchRecord = {
  id: string;
  projectId: string;
  name: string;
  title: string | null;
  baseBranchId: string | null;
  isDefault: boolean;
  isProtected: boolean;
  status: ProjectBranchStatus;
  lastSyncedAt: string | null;
  createdByUserId: string | null;
  mergedAt: string | null;
  mergedIntoBranchId: string | null;
  createdAt: string;
  updatedAt: string;
  fileCount: number;
  keyCount: number;
};

export type ProjectBranchErrorCode =
  | "invalid_branch_name"
  | "branch_not_found"
  | "branch_name_taken"
  | "protected_branch";

type BranchRow = typeof schema.projectBranches.$inferSelect;

function toIso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function toRecord(
  row: BranchRow,
  counts: { fileCount: number; keyCount: number },
): ProjectBranchRecord {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    title: row.title,
    baseBranchId: row.baseBranchId,
    isDefault: row.isDefault,
    isProtected: row.isProtected,
    status: row.status,
    lastSyncedAt: toIso(row.lastSyncedAt),
    createdByUserId: row.createdByUserId,
    mergedAt: toIso(row.mergedAt),
    mergedIntoBranchId: row.mergedIntoBranchId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    fileCount: counts.fileCount,
    keyCount: counts.keyCount,
  };
}

/**
 * Branch reads and write checks for the Hono routes that still take uploads and imports. The
 * Branches page and the branch pickers call go-svc, which owns creating, renaming, merging,
 * syncing and deleting branches (internal/nativeproject/branches.go). `create` and `update` stay
 * here for route tests that set up a branch.
 */
export class ProjectBranchService extends ProjectServiceBase {
  constructor(database: typeof db = db) {
    super(database, "project-branches");
  }

  async ensureDefaultBranch(input: {
    organizationId: string;
    projectId: string;
    createdByUserId?: string | null;
  }): Promise<BranchRow> {
    const existing = await this.findActiveByName(input.projectId, DEFAULT_PROJECT_BRANCH_NAME);
    if (existing) {
      return existing;
    }

    const [created] = await this.database
      .insert(schema.projectBranches)
      .values({
        organizationId: input.organizationId,
        projectId: input.projectId,
        name: DEFAULT_PROJECT_BRANCH_NAME,
        isDefault: true,
        createdByUserId: input.createdByUserId ?? null,
      })
      .onConflictDoNothing()
      .returning();

    if (created) {
      return created;
    }

    const retry = await this.findActiveByName(input.projectId, DEFAULT_PROJECT_BRANCH_NAME);
    if (!retry) {
      throw new Error("Failed to ensure the default project branch.");
    }
    return retry;
  }

  async list(projectId: string): Promise<ProjectBranchRecord[]> {
    const rows = await this.database
      .select()
      .from(schema.projectBranches)
      .where(eq(schema.projectBranches.projectId, projectId))
      .orderBy(desc(schema.projectBranches.isDefault), schema.projectBranches.name);

    if (rows.length === 0) {
      return [];
    }

    const counts = await this.countByBranchName(projectId);
    return rows.map((row) => toRecord(row, counts.get(row.name) ?? { fileCount: 0, keyCount: 0 }));
  }

  async getByName(
    projectId: string,
    name: string,
  ): Promise<Result<ProjectBranchRecord, ProjectBranchErrorCode>> {
    const normalized = normalizeProjectBranchName(name);
    const row = await this.findActiveByName(projectId, normalized);
    if (!row) {
      return err("branch_not_found");
    }
    const counts = await this.countByBranchName(projectId, normalized);
    return ok(toRecord(row, counts.get(normalized) ?? { fileCount: 0, keyCount: 0 }));
  }

  async create(input: {
    organizationId: string;
    projectId: string;
    name: string;
    title?: string | null;
    baseBranchName?: string | null;
    createdByUserId?: string | null;
    clone?: boolean;
  }): Promise<Result<ProjectBranchRecord, ProjectBranchErrorCode>> {
    const name = normalizeProjectBranchName(input.name);
    if (!isValidProjectBranchName(name)) {
      return err("invalid_branch_name");
    }

    const taken = await this.findActiveByName(input.projectId, name);
    if (taken) {
      return err("branch_name_taken");
    }

    const base = await this.resolveBaseBranch(input.projectId, input.baseBranchName);
    if (!base) {
      return err("branch_not_found");
    }

    const created = await this.database.transaction(async (tx) => {
      const [row] = await tx
        .insert(schema.projectBranches)
        .values({
          organizationId: input.organizationId,
          projectId: input.projectId,
          name,
          title: input.title?.trim() || null,
          baseBranchId: base.id,
          createdByUserId: input.createdByUserId ?? null,
        })
        .returning();
      if (!row) {
        throw new Error("Failed to create project branch.");
      }
      if (input.clone !== false) {
        await tagSyncChanges(tx, { actor: userOrSystemSyncActor(input.createdByUserId) });
        await copyBranchContent(tx, {
          organizationId: input.organizationId,
          projectId: input.projectId,
          fromBranchName: base.name,
          toBranchName: name,
        });
      }
      return row;
    });

    const counts = await this.countByBranchName(input.projectId, name);
    return ok(toRecord(created, counts.get(name) ?? { fileCount: 0, keyCount: 0 }));
  }

  async update(input: {
    projectId: string;
    name: string;
    title?: string | null;
    isProtected?: boolean;
  }): Promise<Result<ProjectBranchRecord, ProjectBranchErrorCode>> {
    const row = await this.findActiveByName(
      input.projectId,
      normalizeProjectBranchName(input.name),
    );
    if (!row) {
      return err("branch_not_found");
    }

    const [updated] = await this.database
      .update(schema.projectBranches)
      .set({
        title: input.title === undefined ? row.title : input.title?.trim() || null,
        isProtected: input.isProtected ?? row.isProtected,
        updatedAt: new Date(),
      })
      .where(eq(schema.projectBranches.id, row.id))
      .returning();
    if (!updated) {
      return err("branch_not_found");
    }
    const counts = await this.countByBranchName(input.projectId, updated.name);
    return ok(toRecord(updated, counts.get(updated.name) ?? { fileCount: 0, keyCount: 0 }));
  }

  async assertWritable(input: {
    projectId: string;
    branchName?: string | null;
  }): Promise<Result<string, ProjectBranchErrorCode>> {
    const name = normalizeProjectBranchName(input.branchName || DEFAULT_PROJECT_BRANCH_NAME);
    const row = await this.findActiveByName(input.projectId, name);
    if (!row) {
      return err("branch_not_found");
    }
    if (row.isProtected) {
      return err("protected_branch");
    }
    return ok(row.name);
  }

  private async findActiveByName(projectId: string, name: string): Promise<BranchRow | null> {
    const [row] = await this.database
      .select()
      .from(schema.projectBranches)
      .where(
        and(
          eq(schema.projectBranches.projectId, projectId),
          eq(schema.projectBranches.name, name),
          eq(schema.projectBranches.status, "active"),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  private async resolveBaseBranch(
    projectId: string,
    name?: string | null,
  ): Promise<BranchRow | null> {
    if (name?.trim()) {
      return this.findActiveByName(projectId, normalizeProjectBranchName(name));
    }
    const [defaultRow] = await this.database
      .select()
      .from(schema.projectBranches)
      .where(
        and(
          eq(schema.projectBranches.projectId, projectId),
          eq(schema.projectBranches.isDefault, true),
          eq(schema.projectBranches.status, "active"),
        ),
      )
      .limit(1);
    if (defaultRow) {
      return defaultRow;
    }
    return this.findActiveByName(projectId, DEFAULT_PROJECT_BRANCH_NAME);
  }

  private async countByBranchName(
    projectId: string,
    branchName?: string,
  ): Promise<Map<string, { fileCount: number; keyCount: number }>> {
    const fileRows = await this.database
      .select({
        branchName: schema.repositorySourceFiles.branchName,
        fileCount: sql<number>`count(*)::int`,
      })
      .from(schema.repositorySourceFiles)
      .where(
        branchName
          ? and(
              eq(schema.repositorySourceFiles.projectId, projectId),
              eq(schema.repositorySourceFiles.branchName, branchName),
            )
          : eq(schema.repositorySourceFiles.projectId, projectId),
      )
      .groupBy(schema.repositorySourceFiles.branchName);

    const keyRows = await this.database
      .select({
        branchName: schema.projectTranslationKeys.branchName,
        keyCount: sql<number>`count(*)::int`,
      })
      .from(schema.projectTranslationKeys)
      .where(
        branchName
          ? and(
              eq(schema.projectTranslationKeys.projectId, projectId),
              eq(schema.projectTranslationKeys.branchName, branchName),
            )
          : eq(schema.projectTranslationKeys.projectId, projectId),
      )
      .groupBy(schema.projectTranslationKeys.branchName);

    const counts = new Map<string, { fileCount: number; keyCount: number }>();
    for (const row of fileRows) {
      counts.set(row.branchName, { fileCount: Number(row.fileCount), keyCount: 0 });
    }
    for (const row of keyRows) {
      const current = counts.get(row.branchName) ?? { fileCount: 0, keyCount: 0 };
      current.keyCount = Number(row.keyCount);
      counts.set(row.branchName, current);
    }
    return counts;
  }
}

export const projectBranchService = new ProjectBranchService();

async function copyBranchContent(
  tx: DatabaseClient,
  input: {
    organizationId: string;
    projectId: string;
    fromBranchName: string;
    toBranchName: string;
  },
) {
  const files = await tx
    .select()
    .from(schema.repositorySourceFiles)
    .where(
      and(
        eq(schema.repositorySourceFiles.projectId, input.projectId),
        eq(schema.repositorySourceFiles.branchName, input.fromBranchName),
      ),
    );

  const fileIdBySource = new Map<string, string>();
  if (files.length > 0) {
    const inserted = await tx
      .insert(schema.repositorySourceFiles)
      .values(
        files.map((file) => ({
          organizationId: file.organizationId,
          projectId: file.projectId,
          sourcePath: file.sourcePath,
          branchName: input.toBranchName,
          segmentationSettings: file.segmentationSettings,
          messageFormat: file.messageFormat,
          placeholderPatterns: file.placeholderPatterns,
          importSettings: file.importSettings,
        })),
      )
      .returning({
        id: schema.repositorySourceFiles.id,
        sourcePath: schema.repositorySourceFiles.sourcePath,
      });

    for (const file of inserted) {
      fileIdBySource.set(file.sourcePath, file.id);
    }

    const sourceFileIds = files.map((file) => file.id);
    const versions = await tx
      .select()
      .from(schema.repositorySourceFileVersions)
      .where(inArray(schema.repositorySourceFileVersions.repositorySourceFileId, sourceFileIds))
      .orderBy(desc(schema.repositorySourceFileVersions.createdAt));

    const latestByFile = new Map<string, (typeof versions)[number]>();
    for (const version of versions) {
      if (!latestByFile.has(version.repositorySourceFileId)) {
        latestByFile.set(version.repositorySourceFileId, version);
      }
    }

    const versionRows = files.flatMap((file) => {
      const latest = latestByFile.get(file.id);
      const clonedFileId = fileIdBySource.get(file.sourcePath);
      if (!latest || !clonedFileId) {
        return [];
      }
      return [
        {
          repositorySourceFileId: clonedFileId,
          organizationId: latest.organizationId,
          projectId: latest.projectId,
          sourcePath: latest.sourcePath,
          storedFileId: latest.storedFileId,
          sourceHash: latest.sourceHash,
          commitSha: latest.commitSha,
          workflowRunId: latest.workflowRunId,
          ingestState: latest.ingestState,
          ingestError: latest.ingestError,
          ingestedAt: latest.ingestedAt,
          keepApprovedTranslations: latest.keepApprovedTranslations,
          deleteMissingKeys: latest.deleteMissingKeys,
          uploadSurface: latest.uploadSurface,
        },
      ];
    });
    if (versionRows.length > 0) {
      const insertedVersions = await tx
        .insert(schema.repositorySourceFileVersions)
        .values(versionRows)
        .returning({
          id: schema.repositorySourceFileVersions.id,
          repositorySourceFileId: schema.repositorySourceFileVersions.repositorySourceFileId,
        });
      const versionIdByFile = new Map(
        insertedVersions.map((version) => [version.repositorySourceFileId, version.id]),
      );
      for (const file of files) {
        const latest = latestByFile.get(file.id);
        const clonedFileId = fileIdBySource.get(file.sourcePath);
        const clonedVersionId = clonedFileId ? versionIdByFile.get(clonedFileId) : undefined;
        if (
          !latest ||
          !clonedFileId ||
          !clonedVersionId ||
          file.reconciledSourceFileVersionId !== latest.id
        ) {
          continue;
        }
        await tx
          .update(schema.repositorySourceFiles)
          .set({ reconciledSourceFileVersionId: clonedVersionId })
          .where(eq(schema.repositorySourceFiles.id, clonedFileId));
      }
    }
  }

  const keys = await tx
    .select()
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.projectId, input.projectId),
        eq(schema.projectTranslationKeys.branchName, input.fromBranchName),
      ),
    );
  if (keys.length === 0) {
    return;
  }

  const pathByFileId = new Map(files.map((file) => [file.id, file.sourcePath]));
  const insertedKeys = await tx
    .insert(schema.projectTranslationKeys)
    .values(
      keys.map((key) => ({
        organizationId: key.organizationId,
        projectId: key.projectId,
        repositorySourceFileId: key.repositorySourceFileId
          ? (fileIdBySource.get(pathByFileId.get(key.repositorySourceFileId) ?? "") ?? null)
          : null,
        key: key.key,
        branchName: input.toBranchName,
        sourceText: key.sourceText,
        normalizedSourceText: key.normalizedSourceText,
        importedSourceText: key.importedSourceText,
        context: key.context,
        contextEditedAt: key.contextEditedAt,
        type: key.type,
        pluralCategory: key.pluralCategory,
        pluralTargetOnly: key.pluralTargetOnly,
        maxLength: key.maxLength,
        tags: key.tags,
        designUrl: key.designUrl,
        isHidden: key.isHidden,
        metadata: key.metadata,
        branchBaseSourceText: key.sourceText,
        sourceApprovedAt: key.sourceApprovedAt,
        sourceApprovedByUserId: key.sourceApprovedByUserId,
      })),
    )
    .returning({
      id: schema.projectTranslationKeys.id,
      key: schema.projectTranslationKeys.key,
      repositorySourceFileId: schema.projectTranslationKeys.repositorySourceFileId,
    });

  const newKeyByIdentity = new Map(
    insertedKeys.map((key) => [`${key.repositorySourceFileId ?? ""}::${key.key}`, key.id]),
  );
  const oldToNewKey = new Map<string, string>();
  for (const key of keys) {
    const mapped = newKeyByIdentity.get(
      `${key.repositorySourceFileId ? (fileIdBySource.get(pathByFileId.get(key.repositorySourceFileId) ?? "") ?? "") : ""}::${key.key}`,
    );
    if (mapped) {
      oldToNewKey.set(key.id, mapped);
    }
  }

  const translations = await tx
    .select()
    .from(schema.projectTranslations)
    .where(
      inArray(
        schema.projectTranslations.translationKeyId,
        keys.map((key) => key.id),
      ),
    );
  const translationRows = translations.flatMap((translation) => {
    const translationKeyId = oldToNewKey.get(translation.translationKeyId);
    if (!translationKeyId) {
      return [];
    }
    return [
      {
        organizationId: translation.organizationId,
        projectId: translation.projectId,
        translationKeyId,
        targetLocale: translation.targetLocale,
        text: translation.text,
        status: translation.status,
        provenance: translation.provenance,
        origin: translation.origin,
        metadata: translation.metadata,
        sourceOutdated: translation.sourceOutdated,
        branchBaseText: translation.text,
        branchBaseStatus: translation.status,
      },
    ];
  });
  if (translationRows.length > 0) {
    await tx.insert(schema.projectTranslations).values(translationRows);
  }
}
