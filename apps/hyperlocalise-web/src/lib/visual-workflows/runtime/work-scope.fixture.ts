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
import { eq } from "drizzle-orm";

import { insertStoredSourceFile } from "@/api/routes/public-jobs/public-jobs.fixture";
import { db, schema } from "@/lib/database/client";

type ProjectRef = { id: string; organizationId: string };

export async function setProjectTargetLocales(project: ProjectRef, targetLocales: string[]) {
  await db.update(schema.projects).set({ targetLocales }).where(eq(schema.projects.id, project.id));
}

/**
 * A project file with one uploaded version, as an ingested upload leaves it. With `versionOf`, a
 * newer version of that file instead.
 */
export async function insertWorkFile(
  project: ProjectRef,
  path: string,
  options: {
    branch?: string;
    workflowRunId?: string;
    versionOf?: { repositorySourceFileId: string };
  } = {},
) {
  const stored = await insertStoredSourceFile({
    organizationId: project.organizationId,
    projectId: project.id,
    filename: path.split("/").at(-1) ?? path,
    contentType: "application/json",
    sourceKind: "repository_file",
    metadata: { sourcePath: path },
  });
  let repositorySourceFileId = options.versionOf?.repositorySourceFileId;
  if (!repositorySourceFileId) {
    const [file] = await db
      .insert(schema.repositorySourceFiles)
      .values({
        organizationId: project.organizationId,
        projectId: project.id,
        sourcePath: path,
        ...(options.branch ? { branchName: options.branch } : {}),
      })
      .returning({ id: schema.repositorySourceFiles.id });
    repositorySourceFileId = file!.id;
  }
  const [version] = await db
    .insert(schema.repositorySourceFileVersions)
    .values({
      repositorySourceFileId,
      organizationId: project.organizationId,
      projectId: project.id,
      sourcePath: path,
      storedFileId: stored.id,
      workflowRunId: options.workflowRunId ?? null,
      ingestState: "ingested",
    })
    .returning({ id: schema.repositorySourceFileVersions.id });
  return {
    sourceFileId: stored.id,
    repositorySourceFileId,
    sourceFileVersionId: version!.id,
    path,
    name: path.split("/").at(-1) ?? path,
  };
}

export type WorkFileFixture = Awaited<ReturnType<typeof insertWorkFile>>;

export async function insertWorkKey(
  project: ProjectRef,
  file: Pick<WorkFileFixture, "repositorySourceFileId">,
  key: string,
  options: {
    text?: string;
    tags?: string[];
    isHidden?: boolean;
    sourceChangedVersionId?: string;
    words?: number;
    branch?: string;
  } = {},
) {
  const text = options.text ?? key;
  const [row] = await db
    .insert(schema.projectTranslationKeys)
    .values({
      organizationId: project.organizationId,
      projectId: project.id,
      repositorySourceFileId: file.repositorySourceFileId,
      key,
      sourceText: text,
      normalizedSourceText: text,
      tags: options.tags ?? [],
      isHidden: options.isHidden ?? false,
      sourceChangedVersionId: options.sourceChangedVersionId ?? null,
      sourceWordCount: options.words ?? null,
      ...(options.branch ? { branchName: options.branch } : {}),
    })
    .returning({ id: schema.projectTranslationKeys.id });
  return row!.id;
}

export async function insertWorkTranslation(
  project: ProjectRef,
  keyId: string,
  targetLocale: string,
  status: "draft" | "needs_review" | "approved" | "rejected" = "approved",
  text = "translated",
) {
  await db.insert(schema.projectTranslations).values({
    organizationId: project.organizationId,
    projectId: project.id,
    translationKeyId: keyId,
    targetLocale,
    text,
    status,
  });
}
