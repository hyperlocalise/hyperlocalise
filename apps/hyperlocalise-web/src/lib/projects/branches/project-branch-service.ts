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
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";

import { db, schema, type DatabaseClient } from "@/lib/database/client";
import { ProjectServiceBase } from "@/lib/projects/project-service-base";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { foldTranslationSourceText } from "@/lib/translation/normalizeTranslationMemorySourceText";

import {
  projectTranslationRevisionColumns,
  recordProjectTranslationRevisions,
  writeProjectTranslations,
} from "@/lib/projects/translations/project-translation-revisions";

import { decideBranchValue, type BranchBase, type BranchValue } from "./branch-three-way";
import {
  DEFAULT_PROJECT_BRANCH_NAME,
  isValidProjectBranchName,
  normalizeProjectBranchName,
} from "./project-branch-name";
import {
  deleteBranchScreenshots,
  moveBranchScreenshots,
  type BranchScreenshotObject,
} from "./project-branch-screenshots";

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

export type ProjectBranchConflictStrategy = "use_branch" | "use_base";

/**
 * `added`: the target lacks the key. `changed`: only the source side changed what it writes.
 * `conflicted`: both sides changed a value differently, or the target removed a key the source
 * changed. `removed`: the source removed a key the target still has (hidden on the target only
 * when asked).
 */
export type ProjectBranchMergeChangeKind = "added" | "changed" | "conflicted" | "removed";

export type ProjectBranchMergeTranslation = {
  locale: string;
  text: string;
  status: string;
};

export type ProjectBranchMergeChange = {
  kind: ProjectBranchMergeChangeKind;
  sourcePath: string | null;
  key: string;
  sourceText: string;
  targetSourceText: string | null;
  /** The source text changed on the source side alone and is written. */
  sourceChanged: boolean;
  /** Both sides changed the source text; written only with `use_branch`. */
  sourceConflicted: boolean;
  /** Written: changed on the source side alone. */
  translations: ProjectBranchMergeTranslation[];
  /** Changed on both sides; written only with `use_branch`. */
  conflictedTranslations: ProjectBranchMergeTranslation[];
};

export type ProjectBranchErrorCode =
  | "invalid_branch_name"
  | "branch_not_found"
  | "branch_name_taken"
  | "default_branch_required"
  | "protected_branch"
  | "cannot_delete_default"
  | "cannot_delete_with_children"
  | "cannot_merge_into_self"
  | "cannot_merge_merged_branch"
  | "has_child_branches";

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

export class ProjectBranchService extends ProjectServiceBase {
  constructor(database: typeof db = db) {
    super(database, "project-branches");
  }

  /**
   * Screenshot images live in go-svc's object storage, which this app cannot delete from. The
   * rows are gone; the objects stay until storage lifecycle rules remove them.
   */
  private noteOrphanedScreenshotObjects(objects: BranchScreenshotObject[], projectId: string) {
    if (objects.length === 0) {
      return;
    }
    this.log.warn(
      { projectId, count: objects.length },
      "branch change left screenshot objects in storage",
    );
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

  async listActivePickerOptions(
    projectId: string,
  ): Promise<Array<{ name: string; title: string | null }>> {
    const rows = await this.list(projectId);
    return rows
      .filter((row) => row.status === "active")
      .map((row) => ({ name: row.name, title: row.title }));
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

  async remove(input: {
    projectId: string;
    name: string;
  }): Promise<Result<void, ProjectBranchErrorCode>> {
    const row = await this.findActiveByName(
      input.projectId,
      normalizeProjectBranchName(input.name),
    );
    if (!row) {
      return err("branch_not_found");
    }
    if (row.isDefault) {
      return err("cannot_delete_default");
    }

    const [child] = await this.database
      .select({ id: schema.projectBranches.id })
      .from(schema.projectBranches)
      .where(
        and(
          eq(schema.projectBranches.baseBranchId, row.id),
          eq(schema.projectBranches.status, "active"),
        ),
      )
      .limit(1);
    if (child) {
      return err("cannot_delete_with_children");
    }

    const removed = await this.database.transaction(async (tx) => {
      const screenshots = await deleteBranchScreenshots(tx, row.id);
      await tx
        .delete(schema.projectTranslationKeys)
        .where(
          and(
            eq(schema.projectTranslationKeys.projectId, input.projectId),
            eq(schema.projectTranslationKeys.branchName, row.name),
            isNull(schema.projectTranslationKeys.repositorySourceFileId),
          ),
        );
      await tx
        .delete(schema.repositorySourceFiles)
        .where(
          and(
            eq(schema.repositorySourceFiles.projectId, input.projectId),
            eq(schema.repositorySourceFiles.branchName, row.name),
          ),
        );
      await tx.delete(schema.projectBranches).where(eq(schema.projectBranches.id, row.id));
      return screenshots;
    });
    this.noteOrphanedScreenshotObjects(removed, input.projectId);
    return ok(undefined);
  }

  async previewMerge(input: {
    projectId: string;
    sourceName: string;
    targetName?: string | null;
  }): Promise<Result<{ changes: ProjectBranchMergeChange[] }, ProjectBranchErrorCode>> {
    const source = await this.findActiveByName(
      input.projectId,
      normalizeProjectBranchName(input.sourceName),
    );
    if (!source) {
      return err("branch_not_found");
    }
    const targetName = input.targetName
      ? normalizeProjectBranchName(input.targetName)
      : source.baseBranchId
        ? (await this.findById(source.baseBranchId))?.name
        : DEFAULT_PROJECT_BRANCH_NAME;
    if (!targetName) {
      return err("branch_not_found");
    }
    if (targetName === source.name) {
      return err("cannot_merge_into_self");
    }
    const target = await this.findActiveByName(input.projectId, targetName);
    if (!target) {
      return err("branch_not_found");
    }

    const changes = await diffBranchKeys(this.database, {
      projectId: input.projectId,
      fromBranchName: source.name,
      toBranchName: target.name,
      // A branch's recorded base is what it shares with its parent, so it holds only there.
      baseSide: source.baseBranchId === target.id ? "from" : "none",
      branch: source,
    });
    return ok({ changes });
  }

  async merge(input: {
    projectId: string;
    sourceName: string;
    targetName?: string | null;
    strategy: ProjectBranchConflictStrategy;
    deleteAfter?: boolean;
    /** Hide on the target the keys the branch removed. */
    propagateRemovals?: boolean;
    /** Recorded on the revisions the merge writes. */
    actorUserId?: string | null;
  }): Promise<Result<ProjectBranchRecord, ProjectBranchErrorCode>> {
    const preview = await this.previewMerge(input);
    if (isErr(preview)) {
      return err(preview.error);
    }

    const source = await this.findActiveByName(
      input.projectId,
      normalizeProjectBranchName(input.sourceName),
    );
    const targetName = input.targetName
      ? normalizeProjectBranchName(input.targetName)
      : source?.baseBranchId
        ? (await this.findById(source.baseBranchId))?.name
        : DEFAULT_PROJECT_BRANCH_NAME;
    if (!source || !targetName) {
      return err("branch_not_found");
    }
    const target = await this.findActiveByName(input.projectId, targetName);
    if (!target) {
      return err("branch_not_found");
    }

    const [child] = await this.database
      .select({ id: schema.projectBranches.id })
      .from(schema.projectBranches)
      .where(
        and(
          eq(schema.projectBranches.baseBranchId, source.id),
          eq(schema.projectBranches.status, "active"),
        ),
      )
      .limit(1);
    if (child) {
      return err("has_child_branches");
    }

    const replaced = await this.database.transaction(async (tx) => {
      await applyBranchChanges(tx, {
        organizationId: source.organizationId,
        projectId: input.projectId,
        sourceBranchName: source.name,
        targetBranchName: target.name,
        changes: preview.value.changes,
        strategy: input.strategy,
        propagateRemovals: input.propagateRemovals,
        actorUserId: input.actorUserId,
      });
      await moveBranchJobs(tx, {
        projectId: input.projectId,
        fromBranchName: source.name,
        toBranchName: target.name,
      });
      const screenshots = await moveBranchScreenshots(tx, {
        projectId: input.projectId,
        source,
        target,
      });
      await tx
        .update(schema.projectBranches)
        .set({
          status: "merged",
          mergedAt: new Date(),
          mergedIntoBranchId: target.id,
          isDefault: false,
          updatedAt: new Date(),
        })
        .where(eq(schema.projectBranches.id, source.id));
      if (input.deleteAfter !== false) {
        // Keeps the branch's string history: revisions and comments move to the target first.
        await moveBranchHistory(tx, {
          projectId: input.projectId,
          branchName: source.name,
          targetName: target.name,
        });
        await tx
          .delete(schema.projectTranslationKeys)
          .where(
            and(
              eq(schema.projectTranslationKeys.projectId, input.projectId),
              eq(schema.projectTranslationKeys.branchName, source.name),
              isNull(schema.projectTranslationKeys.repositorySourceFileId),
            ),
          );
        await tx
          .delete(schema.repositorySourceFiles)
          .where(
            and(
              eq(schema.repositorySourceFiles.projectId, input.projectId),
              eq(schema.repositorySourceFiles.branchName, source.name),
            ),
          );
      }
      return screenshots;
    });
    this.noteOrphanedScreenshotObjects(replaced, input.projectId);

    const counts = await this.countByBranchName(input.projectId, target.name);
    const refreshed = await this.findById(target.id);
    if (!refreshed) {
      return err("branch_not_found");
    }
    return ok(toRecord(refreshed, counts.get(target.name) ?? { fileCount: 0, keyCount: 0 }));
  }

  async sync(input: {
    projectId: string;
    name: string;
    strategy: ProjectBranchConflictStrategy;
  }): Promise<Result<ProjectBranchRecord, ProjectBranchErrorCode>> {
    const branch = await this.findActiveByName(
      input.projectId,
      normalizeProjectBranchName(input.name),
    );
    if (!branch) {
      return err("branch_not_found");
    }
    if (!branch.baseBranchId) {
      return err("branch_not_found");
    }
    const base = await this.findById(branch.baseBranchId);
    if (!base || base.status !== "active") {
      return err("branch_not_found");
    }

    // Brings the parent's changes since the last sync (or the branch point); a value the branch
    // changed too is kept as the branch has it unless the strategy is `use_branch`.
    const changes = await diffBranchKeys(this.database, {
      projectId: input.projectId,
      fromBranchName: base.name,
      toBranchName: branch.name,
      baseSide: "to",
      branch,
    });

    await this.database.transaction(async (tx) => {
      await applyBranchChanges(tx, {
        organizationId: branch.organizationId,
        projectId: input.projectId,
        sourceBranchName: base.name,
        targetBranchName: branch.name,
        changes,
        strategy: input.strategy,
      });
      await rebaseBranch(tx, {
        projectId: input.projectId,
        branchName: branch.name,
        parentName: base.name,
      });
      await tx
        .update(schema.projectBranches)
        .set({ lastSyncedAt: new Date(), updatedAt: new Date() })
        .where(eq(schema.projectBranches.id, branch.id));
    });

    const counts = await this.countByBranchName(input.projectId, branch.name);
    const refreshed = await this.findById(branch.id);
    if (!refreshed) {
      return err("branch_not_found");
    }
    return ok(toRecord(refreshed, counts.get(branch.name) ?? { fileCount: 0, keyCount: 0 }));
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

  private async findById(id: string): Promise<BranchRow | null> {
    const [row] = await this.database
      .select()
      .from(schema.projectBranches)
      .where(eq(schema.projectBranches.id, id))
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

type TranslationSnapshot = {
  locale: string;
  text: string;
  status: (typeof schema.projectTranslationStatusEnum.enumValues)[number];
  provenance: (typeof schema.projectTranslationProvenanceEnum.enumValues)[number];
  origin: (typeof schema.projectTranslationOriginEnum.enumValues)[number];
  reviewedByUserId: string | null;
  reviewedAt: Date | null;
  sourceOutdated: boolean;
  updatedAt: Date;
  baseText: string | null;
  baseStatus: string | null;
};

type KeySnapshot = {
  id: string;
  key: string;
  sourcePath: string | null;
  sourceText: string;
  context: string | null;
  type: string | null;
  maxLength: number | null;
  pluralCategory: string | null;
  pluralTargetOnly: boolean;
  tags: string[];
  isHidden: boolean;
  createdAt: Date;
  updatedAt: Date;
  baseSourceText: string | null;
  translations: TranslationSnapshot[];
};

async function loadKeySnapshots(
  database: DatabaseClient,
  projectId: string,
  branchName: string,
): Promise<KeySnapshot[]> {
  const keys = await database
    .select({
      id: schema.projectTranslationKeys.id,
      key: schema.projectTranslationKeys.key,
      sourceText: schema.projectTranslationKeys.sourceText,
      context: schema.projectTranslationKeys.context,
      type: schema.projectTranslationKeys.type,
      maxLength: schema.projectTranslationKeys.maxLength,
      pluralCategory: schema.projectTranslationKeys.pluralCategory,
      pluralTargetOnly: schema.projectTranslationKeys.pluralTargetOnly,
      tags: schema.projectTranslationKeys.tags,
      isHidden: schema.projectTranslationKeys.isHidden,
      createdAt: schema.projectTranslationKeys.createdAt,
      updatedAt: schema.projectTranslationKeys.updatedAt,
      baseSourceText: schema.projectTranslationKeys.branchBaseSourceText,
      sourcePath: schema.repositorySourceFiles.sourcePath,
    })
    .from(schema.projectTranslationKeys)
    .leftJoin(
      schema.repositorySourceFiles,
      eq(schema.repositorySourceFiles.id, schema.projectTranslationKeys.repositorySourceFileId),
    )
    .where(
      and(
        eq(schema.projectTranslationKeys.projectId, projectId),
        eq(schema.projectTranslationKeys.branchName, branchName),
      ),
    );

  if (keys.length === 0) {
    return [];
  }

  // Joined on the branch's keys rather than passing every key id: a large branch would exceed the
  // bind parameter limit, and the join reads translations through their key index.
  const translations = await database
    .select({
      translationKeyId: schema.projectTranslations.translationKeyId,
      locale: schema.projectTranslations.targetLocale,
      text: schema.projectTranslations.text,
      status: schema.projectTranslations.status,
      provenance: schema.projectTranslations.provenance,
      origin: schema.projectTranslations.origin,
      reviewedByUserId: schema.projectTranslations.reviewedByUserId,
      reviewedAt: schema.projectTranslations.reviewedAt,
      sourceOutdated: schema.projectTranslations.sourceOutdated,
      updatedAt: schema.projectTranslations.updatedAt,
      baseText: schema.projectTranslations.branchBaseText,
      baseStatus: schema.projectTranslations.branchBaseStatus,
    })
    .from(schema.projectTranslations)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslationKeys.id, schema.projectTranslations.translationKeyId),
    )
    .where(
      and(
        eq(schema.projectTranslationKeys.projectId, projectId),
        eq(schema.projectTranslationKeys.branchName, branchName),
      ),
    );

  const translationsByKey = new Map<string, TranslationSnapshot[]>();
  for (const { translationKeyId, ...translation } of translations) {
    const list = translationsByKey.get(translationKeyId) ?? [];
    list.push(translation);
    translationsByKey.set(translationKeyId, list);
  }

  return keys.map((key) => ({ ...key, translations: translationsByKey.get(key.id) ?? [] }));
}

function keyIdentity(snapshot: { sourcePath: string | null; key: string }) {
  return `${snapshot.sourcePath ?? ""}::${snapshot.key}`;
}

function mergeTranslation(translation: TranslationSnapshot): ProjectBranchMergeTranslation {
  return { locale: translation.locale, text: translation.text, status: translation.status };
}

/**
 * Which side of a comparison holds the recorded base: the branch's rows do, so a merge into the
 * parent reads it from the source (`from`) and a sync from the parent from the branch (`to`).
 */
type BranchBaseSide = "none" | "from" | "to";

/** When the branch last agreed with its parent: its last sync, or its creation. */
function branchCut(branch: BranchRow) {
  return branch.lastSyncedAt ?? branch.createdAt;
}

function translationValue(translation: TranslationSnapshot | undefined): BranchValue | null {
  return translation ? { text: translation.text, status: translation.status } : null;
}

function translationBase(baseKey: KeySnapshot | undefined, locale: string): BranchBase {
  if (!baseKey || baseKey.baseSourceText === null) {
    return { known: false, value: null };
  }
  const translation = baseKey.translations.find((item) => item.locale === locale);
  if (!translation || translation.baseText === null) {
    return { known: true, value: null };
  }
  return {
    known: true,
    value: { text: translation.baseText, status: translation.baseStatus ?? "" },
  };
}

/** Whether a key's source text or any translation differs from its recorded base. */
function keyChangedSinceBase(key: KeySnapshot) {
  return (
    key.baseSourceText !== key.sourceText ||
    key.translations.some(
      (translation) =>
        translation.baseText !== translation.text || translation.baseStatus !== translation.status,
    )
  );
}

/**
 * Lists what copying the from branch onto the to branch would write, comparing each value with
 * its base (see `decideBranchValue`). `branch` is the version branch of the pair; its cut stands
 * in for the base where none was recorded. Keep in step with `diffBranchKeys` in
 * internal/nativeproject/branches.go.
 */
async function diffBranchKeys(
  database: DatabaseClient,
  input: {
    projectId: string;
    fromBranchName: string;
    toBranchName: string;
    baseSide: BranchBaseSide;
    branch: BranchRow;
  },
): Promise<ProjectBranchMergeChange[]> {
  const [fromKeys, toKeys] = await Promise.all([
    loadKeySnapshots(database, input.projectId, input.fromBranchName),
    loadKeySnapshots(database, input.projectId, input.toBranchName),
  ]);
  const cut = branchCut(input.branch).getTime();
  const toByIdentity = new Map(toKeys.map((key) => [keyIdentity(key), key]));
  // A sync reads the base from the branch; one made without cloning, or before bases were
  // recorded, has none, and every parent key it lacks is new to it.
  const toRecordedBase = toKeys.some((key) => key.baseSourceText !== null);
  const fromIdentities = new Set<string>();
  let branchRecordedBase = false;
  const changes: ProjectBranchMergeChange[] = [];

  for (const from of fromKeys) {
    const identity = keyIdentity(from);
    fromIdentities.add(identity);
    if (input.baseSide === "from" && from.baseSourceText !== null) {
      branchRecordedBase = true;
    }
    const to = toByIdentity.get(identity);
    if (!to) {
      const change = missingTargetChange(from, input.baseSide, input.branch, toRecordedBase);
      if (change) {
        changes.push(change);
      }
      continue;
    }
    const baseKey = input.baseSide === "from" ? from : input.baseSide === "to" ? to : undefined;
    const sourceBase: BranchBase =
      baseKey && baseKey.baseSourceText !== null
        ? { known: true, value: { text: baseKey.baseSourceText, status: "" } }
        : { known: false, value: null };
    const change: ProjectBranchMergeChange = {
      kind: "changed",
      sourcePath: from.sourcePath,
      key: from.key,
      sourceText: from.sourceText,
      targetSourceText: to.sourceText,
      sourceChanged: false,
      sourceConflicted: false,
      translations: [],
      conflictedTranslations: [],
    };
    const sourceDecision = decideBranchValue(
      sourceBase,
      {
        value: { text: from.sourceText, status: "" },
        updatedAfterCut: from.updatedAt.getTime() > cut,
      },
      { value: { text: to.sourceText, status: "" }, updatedAfterCut: to.updatedAt.getTime() > cut },
    );
    change.sourceChanged = sourceDecision === "apply";
    change.sourceConflicted = sourceDecision === "conflict";
    for (const translation of from.translations) {
      const target = to.translations.find((item) => item.locale === translation.locale);
      const decision = decideBranchValue(
        translationBase(baseKey, translation.locale),
        {
          value: translationValue(translation),
          updatedAfterCut: translation.updatedAt.getTime() > cut,
        },
        {
          value: translationValue(target),
          updatedAfterCut: target ? target.updatedAt.getTime() > cut : false,
        },
      );
      if (decision === "apply") {
        change.translations.push(mergeTranslation(translation));
      } else if (decision === "conflict") {
        change.conflictedTranslations.push(mergeTranslation(translation));
      }
    }
    if (
      !change.sourceChanged &&
      !change.sourceConflicted &&
      change.translations.length === 0 &&
      change.conflictedTranslations.length === 0
    ) {
      continue;
    }
    if (change.sourceConflicted || change.conflictedTranslations.length > 0) {
      change.kind = "conflicted";
    }
    changes.push(change);
  }

  // Keys the branch removed: only a branch that recorded its base can tell a removal from a key
  // it never had.
  if (input.baseSide === "from" && branchRecordedBase) {
    for (const to of toKeys) {
      if (
        fromIdentities.has(keyIdentity(to)) ||
        to.isHidden ||
        to.createdAt.getTime() > input.branch.createdAt.getTime()
      ) {
        continue;
      }
      changes.push({
        kind: "removed",
        sourcePath: to.sourcePath,
        key: to.key,
        sourceText: to.sourceText,
        targetSourceText: to.sourceText,
        sourceChanged: false,
        sourceConflicted: false,
        translations: [],
        conflictedTranslations: [],
      });
    }
  }

  return changes;
}

/** The change for a key the receiving side lacks, or null when there is nothing to bring. */
function missingTargetChange(
  from: KeySnapshot,
  baseSide: BranchBaseSide,
  branch: BranchRow,
  toRecordedBase: boolean,
): ProjectBranchMergeChange | null {
  const translations = from.translations.map(mergeTranslation);
  const added: ProjectBranchMergeChange = {
    kind: "added",
    sourcePath: from.sourcePath,
    key: from.key,
    sourceText: from.sourceText,
    targetSourceText: null,
    sourceChanged: true,
    sourceConflicted: false,
    translations,
    conflictedTranslations: [],
  };
  if (baseSide === "from") {
    if (from.baseSourceText === null) {
      // Added on the branch (or a branch without a recorded base).
      return added;
    }
    // The key was there at the branch point and the target removed it since: bringing it back
    // is a conflict, and only worth raising if the branch changed it.
    if (!keyChangedSinceBase(from)) {
      return null;
    }
    return {
      ...added,
      kind: "conflicted",
      sourceChanged: false,
      sourceConflicted: true,
      translations: [],
      conflictedTranslations: translations,
    };
  }
  if (baseSide === "to") {
    // Syncing from the parent: a key older than the branch's cut is one the branch removed.
    if (toRecordedBase && from.createdAt.getTime() <= branchCut(branch).getTime()) {
      return null;
    }
  }
  return added;
}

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
        type: key.type,
        pluralCategory: key.pluralCategory,
        pluralTargetOnly: key.pluralTargetOnly,
        maxLength: key.maxLength,
        tags: key.tags,
        designUrl: key.designUrl,
        isHidden: key.isHidden,
        metadata: key.metadata,
        branchBaseSourceText: key.sourceText,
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

/**
 * Moves the jobs on a merged branch to the branch it merged into, so they open the same files and
 * strings there once the merged branch's content is gone. A file job moves to the latest upload
 * of the file at the same path; a key job to the string with the same key in the same file. A
 * file or string the target lacks stays where it was. Keep in step with `moveBranchJobs` in
 * internal/nativeproject/branches.go.
 */
async function moveBranchJobs(
  tx: DatabaseClient,
  input: { projectId: string; fromBranchName: string; toBranchName: string },
) {
  await tx.execute(sql`
    update translation_job_details tjd
    set source_file_version_id = latest.id
    from repository_source_file_versions v
    join repository_source_files sf on sf.id = v.repository_source_file_id
    join repository_source_files tf on tf.project_id = sf.project_id
      and tf.branch_name = ${input.toBranchName} and tf.source_path = sf.source_path
    join lateral (
      select id from repository_source_file_versions
      where repository_source_file_id = tf.id
      order by created_at desc, id desc
      limit 1
    ) latest on true
    where tjd.source_file_version_id = v.id
      and sf.project_id = ${input.projectId} and sf.branch_name = ${input.fromBranchName}
  `);
  await tx.execute(sql`
    with moved as (
      select jk.job_id, jk.translation_key_id as from_id, tk.id as to_id
      from translation_job_keys jk
      join project_translation_keys sk on sk.id = jk.translation_key_id
      left join repository_source_files sf on sf.id = sk.repository_source_file_id
      join project_translation_keys tk on tk.project_id = sk.project_id
        and tk.branch_name = ${input.toBranchName} and tk.key = sk.key
      left join repository_source_files tf on tf.id = tk.repository_source_file_id
      where sk.project_id = ${input.projectId} and sk.branch_name = ${input.fromBranchName}
        and sf.source_path is not distinct from tf.source_path
    ), linked as (
      insert into translation_job_keys (job_id, translation_key_id)
      select job_id, to_id from moved
      on conflict do nothing
    )
    delete from translation_job_keys d
    using moved m
    where d.job_id = m.job_id and d.translation_key_id = m.from_id
  `);
  // The branch a job names opens the editor there and finds an upload saved without its file.
  await tx.execute(sql`
    update jobs
    set input_payload = jsonb_set(input_payload, '{branch}', to_jsonb(${input.toBranchName}::text)),
      updated_at = now()
    where project_id = ${input.projectId} and input_payload->>'branch' = ${input.fromBranchName}
  `);
}

async function applyBranchChanges(
  tx: DatabaseClient,
  input: {
    organizationId: string;
    projectId: string;
    sourceBranchName: string;
    targetBranchName: string;
    changes: readonly ProjectBranchMergeChange[];
    strategy: ProjectBranchConflictStrategy;
    /** Hide on the target the keys a merge's source removed. */
    propagateRemovals?: boolean;
    /** Recorded on the revisions; omitted records the system. */
    actorUserId?: string | null;
  },
) {
  const useBranch = input.strategy === "use_branch";
  const writesSource = (change: ProjectBranchMergeChange) =>
    change.sourceChanged || (change.sourceConflicted && useBranch);
  const writtenTranslations = (change: ProjectBranchMergeChange) =>
    useBranch ? [...change.translations, ...change.conflictedTranslations] : change.translations;

  if (input.propagateRemovals) {
    for (const change of input.changes) {
      if (change.kind === "removed") {
        await hideRemovedKey(tx, {
          projectId: input.projectId,
          branchName: input.targetBranchName,
          change,
        });
      }
    }
  }
  const accepted = input.changes.filter(
    (change) =>
      change.kind !== "removed" && (writesSource(change) || writtenTranslations(change).length > 0),
  );
  if (accepted.length === 0) {
    return;
  }

  const sourceKeys = await loadKeySnapshots(tx, input.projectId, input.sourceBranchName);
  const sourceByIdentity = new Map(sourceKeys.map((key) => [keyIdentity(key), key]));

  const files = await tx
    .select()
    .from(schema.repositorySourceFiles)
    .where(
      and(
        eq(schema.repositorySourceFiles.projectId, input.projectId),
        eq(schema.repositorySourceFiles.branchName, input.targetBranchName),
      ),
    );
  const fileIdByPath = new Map(files.map((file) => [file.sourcePath, file.id]));

  // Files are created first (few per merge); the keys and translations are then written in batches,
  // not one statement per key and locale, so a large merge does not hold its locks for long.
  const pending = new Map<
    string,
    { snapshot: KeySnapshot; fileId: string | null; change: ProjectBranchMergeChange }
  >();
  for (const change of accepted) {
    const snapshot = sourceByIdentity.get(keyIdentity(change));
    if (!snapshot) {
      continue;
    }
    let fileId: string | null = null;
    if (change.sourcePath) {
      fileId = fileIdByPath.get(change.sourcePath) ?? null;
      if (!fileId) {
        fileId = await copySourceFileToBranch(tx, {
          organizationId: input.organizationId,
          projectId: input.projectId,
          sourcePath: change.sourcePath,
          sourceBranchName: input.sourceBranchName,
          targetBranchName: input.targetBranchName,
        });
        if (fileId) {
          fileIdByPath.set(change.sourcePath, fileId);
        }
      }
    }

    pending.set(targetKeyIdentity(fileId, snapshot.key), { snapshot, fileId, change });
  }
  if (pending.size === 0) {
    return;
  }

  const keyIdByIdentity = new Map<string, string>();
  const pendingKeys = [...new Set([...pending.values()].map((entry) => entry.snapshot.key))];
  for (const keys of chunkItems(pendingKeys, BRANCH_MERGE_WRITE_BATCH_SIZE)) {
    const existing = await tx
      .select({
        id: schema.projectTranslationKeys.id,
        key: schema.projectTranslationKeys.key,
        repositorySourceFileId: schema.projectTranslationKeys.repositorySourceFileId,
      })
      .from(schema.projectTranslationKeys)
      .where(
        and(
          eq(schema.projectTranslationKeys.projectId, input.projectId),
          eq(schema.projectTranslationKeys.branchName, input.targetBranchName),
          inArray(schema.projectTranslationKeys.key, keys),
        ),
      );
    for (const row of existing) {
      const identity = targetKeyIdentity(row.repositorySourceFileId, row.key);
      // The first match wins, as the single-row lookup this replaces did.
      if (!keyIdByIdentity.has(identity)) {
        keyIdByIdentity.set(identity, row.id);
      }
    }
  }

  const toInsert: Array<{ identity: string; snapshot: KeySnapshot; fileId: string | null }> = [];
  const toUpdate: Array<{ id: string; snapshot: KeySnapshot }> = [];
  for (const [identity, entry] of pending) {
    const id = keyIdByIdentity.get(identity);
    if (!id) {
      toInsert.push({ identity, snapshot: entry.snapshot, fileId: entry.fileId });
    } else if (writesSource(entry.change)) {
      toUpdate.push({ id, snapshot: entry.snapshot });
    }
  }

  for (const batch of chunkItems(toInsert, BRANCH_MERGE_WRITE_BATCH_SIZE)) {
    const created = await tx
      .insert(schema.projectTranslationKeys)
      .values(
        batch.map(({ snapshot, fileId }) => ({
          organizationId: input.organizationId,
          projectId: input.projectId,
          repositorySourceFileId: fileId,
          key: snapshot.key,
          branchName: input.targetBranchName,
          sourceText: snapshot.sourceText,
          normalizedSourceText: foldTranslationSourceText(snapshot.sourceText),
          context: snapshot.context,
          type: snapshot.type,
          pluralCategory: snapshot.pluralCategory,
          pluralTargetOnly: snapshot.pluralTargetOnly,
          maxLength: snapshot.maxLength,
          tags: snapshot.tags,
          isHidden: snapshot.isHidden,
        })),
      )
      .returning({
        id: schema.projectTranslationKeys.id,
        key: schema.projectTranslationKeys.key,
        repositorySourceFileId: schema.projectTranslationKeys.repositorySourceFileId,
      });
    for (const row of created) {
      keyIdByIdentity.set(targetKeyIdentity(row.repositorySourceFileId, row.key), row.id);
    }
  }

  for (const batch of chunkItems(toUpdate, BRANCH_MERGE_WRITE_BATCH_SIZE)) {
    const rows = batch.map(({ id, snapshot }) => ({
      id,
      source_text: snapshot.sourceText,
      normalized_source_text: foldTranslationSourceText(snapshot.sourceText),
      context: snapshot.context,
      type: snapshot.type,
      max_length: snapshot.maxLength,
      tags: snapshot.tags,
      is_hidden: snapshot.isHidden,
      plural_category: snapshot.pluralCategory,
      plural_target_only: snapshot.pluralTargetOnly,
    }));
    // The target's translations were written for its old source, as when any source writer
    // changes it; the ones this merge carries over take the branch's flag below.
    await tx.execute(sql`
      update ${schema.projectTranslations} t
      set source_outdated = true
      from ${schema.projectTranslationKeys} k,
        jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) as v(id uuid, source_text text)
      where k.id = v.id and t.translation_key_id = k.id
        and k.source_text is distinct from v.source_text
        and not t.source_outdated and t.text <> ''
    `);
    await tx.execute(sql`
      update ${schema.projectTranslationKeys} k
      set source_text = v.source_text,
        normalized_source_text = v.normalized_source_text,
        context = v.context,
        type = v.type,
        max_length = v.max_length,
        tags = v.tags,
        is_hidden = v.is_hidden,
        plural_category = v.plural_category,
        plural_target_only = v.plural_target_only,
        updated_at = now()
      from jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) as v(
        id uuid, source_text text, normalized_source_text text, context text, type text,
        max_length integer, tags text[], is_hidden boolean, plural_category text,
        plural_target_only boolean
      )
      where k.id = v.id
    `);
  }

  // One row per key and locale: a statement cannot upsert the same row twice.
  const translationRows = new Map<string, typeof schema.projectTranslations.$inferInsert>();
  for (const [identity, { snapshot, change }] of pending) {
    const keyId = keyIdByIdentity.get(identity);
    if (!keyId) {
      continue;
    }
    for (const written of writtenTranslations(change)) {
      const translation = snapshot.translations.find((item) => item.locale === written.locale);
      if (!translation) {
        continue;
      }
      translationRows.set(`${keyId}:${translation.locale}`, {
        organizationId: input.organizationId,
        projectId: input.projectId,
        translationKeyId: keyId,
        targetLocale: translation.locale,
        text: translation.text,
        status: translation.status,
        provenance: translation.provenance,
        origin: translation.origin,
        reviewedByUserId: translation.reviewedByUserId,
        reviewedAt: translation.reviewedAt,
        sourceOutdated: translation.sourceOutdated,
      });
    }
  }
  const actor = input.actorUserId
    ? { actorKind: "user" as const, actorUserId: input.actorUserId }
    : { actorKind: "system" as const, actorUserId: null };
  for (const batch of chunkItems([...translationRows.values()], BRANCH_MERGE_WRITE_BATCH_SIZE)) {
    // Through the shared writer, so every merge or sync write appears in string history.
    await writeProjectTranslations(
      tx,
      {
        organizationId: input.organizationId,
        translationKeyIds: batch.map((row) => row.translationKeyId),
        targetLocales: batch.map((row) => row.targetLocale),
      },
      async (inner, before) => {
        const saved = await inner
          .insert(schema.projectTranslations)
          .values(batch)
          .onConflictDoUpdate({
            target: [
              schema.projectTranslations.translationKeyId,
              schema.projectTranslations.targetLocale,
            ],
            set: {
              text: sql`excluded.text`,
              status: sql`excluded.status`,
              provenance: sql`excluded.provenance`,
              origin: sql`excluded.origin`,
              reviewedByUserId: sql`excluded.reviewed_by_user_id`,
              reviewedAt: sql`excluded.reviewed_at`,
              sourceOutdated: sql`excluded.source_outdated`,
              updatedAt: new Date(),
            },
          })
          .returning(projectTranslationRevisionColumns);
        await recordProjectTranslationRevisions(inner, { before, saved, actor });
      },
    );
    // New text lets the clear_project_translation_source_outdated trigger drop the flag; an
    // outdated translation on the branch stays outdated here. Text is unchanged in this write.
    const outdated = batch.filter((row) => row.sourceOutdated);
    if (outdated.length > 0) {
      await tx.execute(sql`
        update ${schema.projectTranslations} t
        set source_outdated = true
        from jsonb_to_recordset(${JSON.stringify(
          outdated.map((row) => ({ key_id: row.translationKeyId, locale: row.targetLocale })),
        )}::jsonb) as v(key_id uuid, locale text)
        where t.translation_key_id = v.key_id and t.target_locale = v.locale
          and not t.source_outdated
      `);
    }
  }
}

/** Creates the target branch's copy of a source file, with its latest upload. */
async function copySourceFileToBranch(
  tx: DatabaseClient,
  input: {
    organizationId: string;
    projectId: string;
    sourcePath: string;
    sourceBranchName: string;
    targetBranchName: string;
  },
): Promise<string | null> {
  const [sourceFile] = await tx
    .select({
      id: schema.repositorySourceFiles.id,
      segmentationSettings: schema.repositorySourceFiles.segmentationSettings,
      messageFormat: schema.repositorySourceFiles.messageFormat,
      placeholderPatterns: schema.repositorySourceFiles.placeholderPatterns,
      importSettings: schema.repositorySourceFiles.importSettings,
      reconciledSourceFileVersionId: schema.repositorySourceFiles.reconciledSourceFileVersionId,
    })
    .from(schema.repositorySourceFiles)
    .where(
      and(
        eq(schema.repositorySourceFiles.projectId, input.projectId),
        eq(schema.repositorySourceFiles.branchName, input.sourceBranchName),
        eq(schema.repositorySourceFiles.sourcePath, input.sourcePath),
      ),
    )
    .limit(1);
  const [createdFile] = await tx
    .insert(schema.repositorySourceFiles)
    .values({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath: input.sourcePath,
      branchName: input.targetBranchName,
      ...(sourceFile
        ? {
            segmentationSettings: sourceFile.segmentationSettings,
            messageFormat: sourceFile.messageFormat,
            placeholderPatterns: sourceFile.placeholderPatterns,
            importSettings: sourceFile.importSettings,
          }
        : {}),
    })
    .returning({ id: schema.repositorySourceFiles.id });
  if (!createdFile) {
    return null;
  }
  if (sourceFile) {
    const [latest] = await tx
      .select()
      .from(schema.repositorySourceFileVersions)
      .where(eq(schema.repositorySourceFileVersions.repositorySourceFileId, sourceFile.id))
      .orderBy(desc(schema.repositorySourceFileVersions.createdAt))
      .limit(1);
    if (latest) {
      const [copied] = await tx
        .insert(schema.repositorySourceFileVersions)
        .values({
          repositorySourceFileId: createdFile.id,
          organizationId: latest.organizationId,
          projectId: latest.projectId,
          sourcePath: latest.sourcePath,
          storedFileId: latest.storedFileId,
          sourceHash: latest.sourceHash,
          ingestState: latest.ingestState,
        })
        .returning({ id: schema.repositorySourceFileVersions.id });
      if (copied && sourceFile.reconciledSourceFileVersionId === latest.id) {
        await tx
          .update(schema.repositorySourceFiles)
          .set({ reconciledSourceFileVersionId: copied.id })
          .where(eq(schema.repositorySourceFiles.id, createdFile.id));
      }
    }
  }
  return createdFile.id;
}

/** Hides on the target a key the merged branch removed. */
async function hideRemovedKey(
  tx: DatabaseClient,
  input: { projectId: string; branchName: string; change: ProjectBranchMergeChange },
) {
  await tx.execute(sql`
    update ${schema.projectTranslationKeys} k
    set is_hidden = true, updated_at = now()
    where k.project_id = ${input.projectId}
      and k.branch_name = ${input.branchName}
      and k.key = ${input.change.key}
      and (select f.source_path from ${schema.repositorySourceFiles} f
        where f.id = k.repository_source_file_id) is not distinct from ${input.change.sourcePath}::text
  `);
}

/** Pairs each key on one branch with the key of the same file path and key on another. */
function branchKeyPairs(input: {
  projectId: string;
  fromBranchName: string;
  toBranchName: string;
}) {
  return sql`
    select fk.id as from_key_id, tk.id as to_key_id
    from ${schema.projectTranslationKeys} fk
    left join ${schema.repositorySourceFiles} ff on ff.id = fk.repository_source_file_id
    join ${schema.projectTranslationKeys} tk on tk.project_id = fk.project_id
      and tk.branch_name = ${input.toBranchName} and tk.key = fk.key
    left join ${schema.repositorySourceFiles} tf on tf.id = tk.repository_source_file_id
    where fk.project_id = ${input.projectId} and fk.branch_name = ${input.fromBranchName}
      and ff.source_path is not distinct from tf.source_path`;
}

/**
 * Records the parent's current values as the branch's base after a sync, so the next merge or
 * sync compares against what both sides now share. Keep in step with `rebaseBranch` in
 * internal/nativeproject/branches.go.
 */
async function rebaseBranch(
  tx: DatabaseClient,
  input: { projectId: string; branchName: string; parentName: string },
) {
  const pairs = branchKeyPairs({
    projectId: input.projectId,
    fromBranchName: input.branchName,
    toBranchName: input.parentName,
  });
  await tx.execute(sql`
    with pairs as (${pairs})
    update ${schema.projectTranslationKeys} bk
    set branch_base_source_text = pk.source_text
    from pairs p
    join ${schema.projectTranslationKeys} pk on pk.id = p.to_key_id
    where bk.id = p.from_key_id
  `);
  await tx.execute(sql`
    with pairs as (${pairs})
    update ${schema.projectTranslations} bt
    set (branch_base_text, branch_base_status) = (
      select pt.text, pt.status from ${schema.projectTranslations} pt
      where pt.translation_key_id = p.to_key_id and pt.target_locale = bt.target_locale
    )
    from pairs p
    where bt.translation_key_id = p.from_key_id
  `);
}

/**
 * Moves a merged branch's revisions and comments onto the matching strings of the target before
 * the branch's content is deleted, so its history stays readable there. Keep in step with
 * `moveBranchHistory` in internal/nativeproject/branches.go.
 */
async function moveBranchHistory(
  tx: DatabaseClient,
  input: { projectId: string; branchName: string; targetName: string },
) {
  const pairs = branchKeyPairs({
    projectId: input.projectId,
    fromBranchName: input.branchName,
    toBranchName: input.targetName,
  });
  await tx.execute(sql`
    with pairs as (${pairs})
    update ${schema.projectTranslationRevisions} r
    set translation_id = tt.id, translation_key_id = tt.translation_key_id
    from pairs p
    join ${schema.projectTranslations} bt on bt.translation_key_id = p.from_key_id
    join ${schema.projectTranslations} tt on tt.translation_key_id = p.to_key_id
      and tt.target_locale = bt.target_locale
    where r.translation_id = bt.id
  `);
  await tx.execute(sql`
    with pairs as (${pairs})
    update ${schema.projectTranslationComments} c
    set translation_key_id = p.to_key_id
    from pairs p
    where c.translation_key_id = p.from_key_id
  `);
}

const BRANCH_MERGE_WRITE_BATCH_SIZE = 500;

function targetKeyIdentity(fileId: string | null, key: string) {
  return `${fileId ?? ""}::${key}`;
}

function chunkItems<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}
