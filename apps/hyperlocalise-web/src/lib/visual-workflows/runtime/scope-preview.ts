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
import { and, desc, eq, or } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";

import type { VisualWorkScope } from "../schema/types";
import { resolveWorkScope, type ResolvedWork, type ResolveWorkScopeError } from "./work-scope";

/** How many of the scope's files a preview lists; its counts cover all of them. */
export const SCOPE_PREVIEW_FILE_LIMIT = 50;

/** A step's files cannot be known before the run; the editor sends that step's scope. */
export const STEP_SCOPE_ERROR = {
  code: "scope_step_not_supported",
  message: "Send the scope of the step the files come from.",
} as const;

export type WorkScopePreview = {
  counts: ResolvedWork["counts"];
  languages: ResolvedWork["languages"];
  files: { path: string; name: string }[];
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * The trigger payload a run for one sync or upload would carry, as far as a scope reads it: the
 * batch's files and branch. A batch is the file versions sharing a `workflow_run_id`, or one
 * version alone when it has none. Without `batchId` the project's most recent batch is used.
 */
async function batchTriggerPayload(input: {
  organizationId: string;
  projectId: string;
  batchId?: string;
}): Promise<Record<string, unknown>> {
  const versions = schema.repositorySourceFileVersions;
  const files = schema.repositorySourceFiles;
  const inProject = and(
    eq(versions.organizationId, input.organizationId),
    eq(versions.projectId, input.projectId),
  );
  let batchId = input.batchId;
  if (!batchId) {
    const [latest] = await db
      .select({ id: versions.id, workflowRunId: versions.workflowRunId })
      .from(versions)
      .where(inProject)
      .orderBy(desc(versions.createdAt), desc(versions.id))
      .limit(1);
    if (!latest) return {};
    batchId = latest.workflowRunId ?? latest.id;
  }
  const rows = await db
    .select({
      sourceFileId: versions.storedFileId,
      sourceFileVersionId: versions.id,
      repositorySourceFileId: versions.repositorySourceFileId,
      path: versions.sourcePath,
      branch: files.branchName,
    })
    .from(versions)
    .innerJoin(files, eq(files.id, versions.repositorySourceFileId))
    .where(
      and(
        inProject,
        UUID_PATTERN.test(batchId)
          ? or(eq(versions.workflowRunId, batchId), eq(versions.id, batchId))
          : eq(versions.workflowRunId, batchId),
      ),
    )
    .orderBy(versions.sourcePath, versions.id);
  if (rows.length === 0) return {};
  return {
    projectId: input.projectId,
    batch: { id: batchId, branch: rows[0]!.branch },
    files: rows.map(({ branch: _branch, ...file }) => file),
    count: rows.length,
  };
}

/**
 * What a step's scope covers in a project right now. The caller checks that the person may open the
 * project.
 */
export async function previewWorkScope(input: {
  organizationId: string;
  projectId: string;
  scope: VisualWorkScope;
  batchId?: string;
}): Promise<Result<WorkScopePreview, ResolveWorkScopeError | typeof STEP_SCOPE_ERROR>> {
  const { organizationId, projectId, scope, batchId } = input;
  if (scope.files.mode === "step") return err(STEP_SCOPE_ERROR);

  const readsBatch = scope.files.mode === "trigger" || scope.strings.changedInBatch === true;
  const resolved = await resolveWorkScope({
    countOnly: true,
    organizationId,
    projectId,
    scope,
    trigger: readsBatch ? await batchTriggerPayload({ organizationId, projectId, batchId }) : {},
    nodes: {},
  });
  if (isErr(resolved)) return resolved;
  const work = resolved.value;
  return ok({
    counts: work.counts,
    languages: work.languages,
    files: work.files
      .slice(0, SCOPE_PREVIEW_FILE_LIMIT)
      .map((file) => ({ path: file.path, name: file.name })),
  });
}
