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
import { and, eq, inArray, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";

import type { VisualWorkflowSourceUploadTriggerConfig } from "../schema/types";
import { sourcePathMatches } from "./source-path-filter";

/** One file of a Source upload run, as `{{ trigger.files }}` gives it. */
export type SourceUploadTriggerFile = {
  /** The stored file id, the id steps take as `sourceFileId`. */
  sourceFileId: string;
  sourceFileVersionId: string;
  repositorySourceFileId: string;
  path: string;
  name: string;
  extension: string;
  isNew: boolean;
};

export type SourceUploadTriggerBatch = {
  id: string;
  /** The versions' `upload_surface`. */
  source: string | null;
  commit: string | null;
  branch: string;
  /** Whether the run is for one file or for a whole batch (`file` when the payload is older). */
  startRun: "file" | "batch";
  /**
   * The claim whose files a per-batch run is for. Files of the batch that arrived later get
   * their own claim and run. Null for a per-file run and for a try against a past batch.
   */
  claimId: string | null;
};

/** What a Source upload run is started with, whether it is for one file or for a batch. */
export type SourceUploadTriggerPayload = {
  projectId: string;
  batch: SourceUploadTriggerBatch;
  files: SourceUploadTriggerFile[];
  count: number;
  newCount: number;
  changedCount: number;
  failedFiles: Array<{ path: string; reason: string }>;
  sourceLocale?: string;
  targetLocales: string[];
  // Kept for workflows made when a run was always for one file; taken from the first file.
  sourceFileId: string;
  sourcePath: string;
  fileName: string;
  fileExtension: string;
  branchName: string;
  isNewFile: boolean;
};

export type SourceUploadProjectFields = { sourceLocale?: string; targetLocales: string[] };

/** A stored version of a source file, with what a Source upload trigger asks about it. */
export type SourceBatchVersion = {
  versionId: string;
  storedFileId: string;
  repositorySourceFileId: string;
  sourcePath: string;
  branchName: string;
  uploadSurface: string | null;
  commitSha: string | null;
  workflowRunId: string | null;
  ingestState: (typeof schema.repositorySourceFileVersions.$inferSelect)["ingestState"];
  ingestError: string | null;
  createdAt: Date;
  /** No version of the file was stored before this one (outside its own batch). */
  isNew: boolean;
  /** The bytes are those of the file's version before this one. */
  unchanged: boolean;
};

const VERSION_LOAD_CHUNK = 500;

/**
 * Reads the versions with their file's branch and how each compares with the version before it.
 * `batchRunId` is the `workflow_run_id` the versions share: earlier versions with that id belong
 * to the same batch, so they do not make a file "updated". Leave it null for a single version.
 */
export async function loadSourceBatchVersions(input: {
  organizationId: string;
  versionIds: string[];
  batchRunId: string | null;
}): Promise<SourceBatchVersion[]> {
  const versions = schema.repositorySourceFileVersions;
  const earlier = sql`
    p.repository_source_file_id = ${versions.repositorySourceFileId}
    and p.created_at < ${versions.createdAt}
    and (${input.batchRunId}::text is null or p.workflow_run_id is distinct from ${input.batchRunId}::text)`;
  const rows: SourceBatchVersion[] = [];
  for (let start = 0; start < input.versionIds.length; start += VERSION_LOAD_CHUNK) {
    const chunk = input.versionIds.slice(start, start + VERSION_LOAD_CHUNK);
    rows.push(
      ...(await db
        .select({
          versionId: versions.id,
          storedFileId: versions.storedFileId,
          repositorySourceFileId: versions.repositorySourceFileId,
          sourcePath: versions.sourcePath,
          branchName: schema.repositorySourceFiles.branchName,
          uploadSurface: versions.uploadSurface,
          commitSha: versions.commitSha,
          workflowRunId: versions.workflowRunId,
          ingestState: versions.ingestState,
          ingestError: versions.ingestError,
          createdAt: versions.createdAt,
          isNew: sql<boolean>`not exists (
            select 1 from repository_source_file_versions p where ${earlier})`,
          // A version whose ingest failed was never the file's content, so it is passed over.
          unchanged: sql<boolean>`coalesce((
            select p.source_hash = ${versions.sourceHash}
            from repository_source_file_versions p
            where ${earlier} and p.ingest_state <> 'failed'
            order by p.created_at desc
            limit 1), false)`,
        })
        .from(versions)
        .innerJoin(
          schema.repositorySourceFiles,
          eq(schema.repositorySourceFiles.id, versions.repositorySourceFileId),
        )
        .where(
          and(eq(versions.organizationId, input.organizationId), inArray(versions.id, chunk)),
        )),
    );
  }
  return rows;
}

export async function readSourceUploadProjectFields(input: {
  organizationId: string;
  projectId: string;
}): Promise<SourceUploadProjectFields> {
  const [project] = await db
    .select({
      sourceLocale: schema.projects.sourceLocale,
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.organizationId, input.organizationId),
        eq(schema.projects.id, input.projectId),
      ),
    )
    .limit(1);
  return {
    ...(project?.sourceLocale ? { sourceLocale: project.sourceLocale } : {}),
    targetLocales: project?.targetLocales ?? [],
  };
}

export function sourceUploadTriggerFile(input: {
  sourceFileId: string;
  sourceFileVersionId: string;
  repositorySourceFileId: string;
  path: string;
  isNew: boolean;
}): SourceUploadTriggerFile {
  const name = input.path.split("/").pop() ?? "";
  const extensionAt = name.lastIndexOf(".");
  return {
    sourceFileId: input.sourceFileId,
    sourceFileVersionId: input.sourceFileVersionId,
    repositorySourceFileId: input.repositorySourceFileId,
    path: input.path,
    name,
    extension: extensionAt > 0 ? name.slice(extensionAt + 1).toLowerCase() : "",
    isNew: input.isNew,
  };
}

export function buildSourceUploadTriggerPayload(input: {
  projectId: string;
  batch: SourceUploadTriggerBatch;
  files: SourceUploadTriggerFile[];
  failedFiles?: Array<{ path: string; reason: string }>;
  project: SourceUploadProjectFields;
}): SourceUploadTriggerPayload {
  const first = input.files[0];
  const newCount = input.files.filter((file) => file.isNew).length;
  return {
    projectId: input.projectId,
    batch: input.batch,
    files: input.files,
    count: input.files.length,
    newCount,
    changedCount: input.files.length - newCount,
    failedFiles: input.failedFiles ?? [],
    ...(input.project.sourceLocale ? { sourceLocale: input.project.sourceLocale } : {}),
    targetLocales: input.project.targetLocales,
    sourceFileId: first?.sourceFileId ?? "",
    sourcePath: first?.path ?? "",
    fileName: first?.name ?? "",
    fileExtension: first?.extension ?? "",
    branchName: input.batch.branch,
    isNewFile: first?.isNew ?? true,
  };
}

/** Whether the trigger starts one run for a whole batch, not one per file. */
export function sourceUploadTriggerStartsPerBatch(
  config: VisualWorkflowSourceUploadTriggerConfig,
): boolean {
  return config.startRun === "batch";
}

/**
 * A batch as one trigger sees it: the versions that were read, one per file (the newest), less
 * the ones its settings leave out, and the versions that could not be read, by name.
 */
export function buildSourceBatchTriggerPayload(input: {
  projectId: string;
  batchId: string;
  /** The claim the run is started for; null when trying a workflow against a past batch. */
  claimId: string | null;
  /** Every version to describe: read ones become files, failed ones are named. */
  versions: SourceBatchVersion[];
  project: SourceUploadProjectFields;
  /** Leave out to take every file, as when no workflow is chosen. */
  trigger?: VisualWorkflowSourceUploadTriggerConfig;
}): SourceUploadTriggerPayload {
  const newestByFile = new Map<string, SourceBatchVersion>();
  for (const version of input.versions) {
    if (version.ingestState !== "ingested") {
      continue;
    }
    const newest = newestByFile.get(version.repositorySourceFileId);
    if (!newest || newest.createdAt < version.createdAt) {
      newestByFile.set(version.repositorySourceFileId, version);
    }
  }
  const trigger = input.trigger;
  const kept = [...newestByFile.values()]
    .filter((version) => {
      if (!trigger) {
        return true;
      }
      if (trigger.uploads === "new" && !version.isNew) {
        return false;
      }
      if (trigger.skipUnchanged && version.unchanged) {
        return false;
      }
      return sourcePathMatches(version.sourcePath, {
        syntax: trigger.pathSyntax,
        patterns: trigger.pathPatterns,
      });
    })
    .sort((left, right) => left.sourcePath.localeCompare(right.sourcePath));

  const newestFirst = [...input.versions].sort(
    (left, right) => right.createdAt.getTime() - left.createdAt.getTime(),
  );
  const head = kept[0] ?? newestFirst[0];
  return buildSourceUploadTriggerPayload({
    projectId: input.projectId,
    batch: {
      id: input.batchId,
      source: head?.uploadSurface ?? null,
      commit: newestFirst.find((version) => version.commitSha)?.commitSha ?? null,
      branch: head?.branchName ?? "main",
      startRun: "batch",
      claimId: input.claimId,
    },
    files: kept.map((version) =>
      sourceUploadTriggerFile({
        sourceFileId: version.storedFileId,
        sourceFileVersionId: version.versionId,
        repositorySourceFileId: version.repositorySourceFileId,
        path: version.sourcePath,
        isNew: version.isNew,
      }),
    ),
    failedFiles: input.versions
      // A failed version the batch itself replaced with one that was read is not a failure.
      .filter(
        (version) =>
          version.ingestState === "failed" && !newestByFile.has(version.repositorySourceFileId),
      )
      .map((version) => ({
        path: version.sourcePath,
        reason: version.ingestError ?? "The file could not be read.",
      }))
      .sort((left, right) => left.path.localeCompare(right.path)),
    project: input.project,
  });
}
