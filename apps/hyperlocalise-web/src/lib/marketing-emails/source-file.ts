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

import { and, eq, isNull } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { getLatestRepositorySourceFileVersion } from "@/lib/file-storage/records";
import { waitForSourceFileVersionIngest } from "@/lib/intercom/wait-for-source-file-ingest";
import { uploadSourceFile } from "@/lib/projects/files/source-file-upload-service";

type UploadSurface = Parameters<typeof uploadSourceFile>[0]["uploadSurface"];

/** Saves what an email service has as a file of the project, and waits until its strings are there. */
export async function saveEmailSourceFile(input: {
  organizationId: string;
  project: { id: string };
  sourcePath: string;
  content: string;
  contentType: "text/html" | "application/json";
  uploadSurface: UploadSurface;
  hash: string;
  sourceLocale: string;
  workflowRunId?: string | null;
}): Promise<string | null> {
  const latest = await getLatestRepositorySourceFileVersion({
    organizationId: input.organizationId,
    projectId: input.project.id,
    sourcePath: input.sourcePath,
  });
  if (latest?.sourceHash === input.hash && latest.storedFileId) {
    if (latest.ingestState === "ingested") {
      return latest.storedFileId;
    }
    if (latest.ingestState != null && latest.ingestState !== "failed") {
      const ingest = await waitForSourceFileVersionIngest({
        organizationId: input.organizationId,
        sourceFileVersionId: latest.id,
      });
      if (ingest === "ingested") {
        return latest.storedFileId;
      }
    }
  }

  const [project] = await db
    .select()
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, input.project.id),
        eq(schema.projects.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  if (!project) {
    return null;
  }

  const uploaded = await uploadSourceFile({
    organizationId: input.organizationId,
    project,
    sourcePath: input.sourcePath,
    sourceHash: input.hash,
    sourceLocale: input.sourceLocale,
    uploadSurface: input.uploadSurface,
    workflowRunId: input.workflowRunId,
    file: {
      filename: input.sourcePath.split("/").pop() ?? "content",
      contentType: input.contentType,
      content: new TextEncoder().encode(input.content),
    },
  });
  if (!uploaded.ok || uploaded.value.destination !== "native") {
    return null;
  }
  const ingest = await waitForSourceFileVersionIngest({
    organizationId: input.organizationId,
    sourceFileVersionId: uploaded.value.file.sourceFileVersionId,
  });
  if (ingest !== "ingested") {
    return null;
  }
  return uploaded.value.file.id;
}

/** Makes a translation that loses a personalization tag a mistake, unless people chose the file's own rules. */
export async function protectPersonalizationTags(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  /** Finds one tag. */
  pattern: string;
}): Promise<void> {
  const [project] = await db
    .select({ patterns: schema.projects.placeholderPatterns })
    .from(schema.projects)
    .where(eq(schema.projects.id, input.projectId))
    .limit(1);
  await db
    .update(schema.repositorySourceFiles)
    .set({
      placeholderPatterns: [...new Set([...(project?.patterns ?? []), input.pattern])],
    })
    .where(
      and(
        eq(schema.repositorySourceFiles.organizationId, input.organizationId),
        eq(schema.repositorySourceFiles.projectId, input.projectId),
        eq(schema.repositorySourceFiles.sourcePath, input.sourcePath),
        isNull(schema.repositorySourceFiles.placeholderPatterns),
      ),
    );
}
