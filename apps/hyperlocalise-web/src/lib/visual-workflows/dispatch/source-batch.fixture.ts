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
import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";

type IngestState = (typeof schema.repositorySourceFileVersions.$inferSelect)["ingestState"];

export async function seedSourceBatchProject(input: {
  organizationId: string;
  userId?: string | null;
}): Promise<string> {
  const projectId = `vw-batch-${randomUUID().slice(0, 12)}`;
  await db.insert(schema.projects).values({
    id: projectId,
    identifier: uniqueTestProjectIdentifier(),
    organizationId: input.organizationId,
    createdByUserId: input.userId ?? null,
    name: "Batch Project",
    sourceLocale: "en-US",
    targetLocales: ["fr-FR", "de-DE"],
  });
  return projectId;
}

/** Stores one version of the file at `path`, making the file on its first version. */
export async function insertSourceVersion(input: {
  organizationId: string;
  projectId: string;
  path: string;
  workflowRunId?: string | null;
  ingestState?: IngestState;
  ingestError?: string | null;
  sourceHash?: string | null;
  uploadSurface?: string | null;
  commitSha?: string | null;
  createdAt?: Date;
}): Promise<{ versionId: string; storedFileId: string; repositorySourceFileId: string }> {
  const [existing] = await db
    .select({ id: schema.repositorySourceFiles.id })
    .from(schema.repositorySourceFiles)
    .where(
      and(
        eq(schema.repositorySourceFiles.projectId, input.projectId),
        eq(schema.repositorySourceFiles.sourcePath, input.path),
      ),
    )
    .limit(1);
  const [created] = existing
    ? [existing]
    : await db
        .insert(schema.repositorySourceFiles)
        .values({
          organizationId: input.organizationId,
          projectId: input.projectId,
          sourcePath: input.path,
        })
        .returning({ id: schema.repositorySourceFiles.id });
  const repositorySourceFileId = created!.id;

  const storedFileId = `file_${randomUUID()}`;
  const filename = input.path.split("/").pop() ?? "file";
  await db.insert(schema.storedFiles).values({
    id: storedFileId,
    organizationId: input.organizationId,
    projectId: input.projectId,
    role: "source",
    sourceKind: "repository_file",
    storageProvider: "vercel_blob",
    storageKey: `sources/${storedFileId}/${filename}`,
    storageUrl: `https://example.com/${storedFileId}/${filename}`,
    downloadUrl: `https://example.com/${storedFileId}/${filename}?download=1`,
    filename,
    contentType: "application/json",
    byteSize: 2,
    sha256: "44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a",
    metadata: {},
  });
  const [version] = await db
    .insert(schema.repositorySourceFileVersions)
    .values({
      repositorySourceFileId,
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath: input.path,
      storedFileId,
      workflowRunId: input.workflowRunId ?? null,
      ingestState: input.ingestState ?? "ingested",
      ingestError: input.ingestError ?? null,
      sourceHash: input.sourceHash ?? null,
      uploadSurface: input.uploadSurface ?? "api",
      commitSha: input.commitSha ?? null,
      ...(input.createdAt ? { createdAt: input.createdAt } : {}),
    })
    .returning({ id: schema.repositorySourceFileVersions.id });
  return { versionId: version!.id, storedFileId, repositorySourceFileId };
}
