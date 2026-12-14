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
import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { getLatestRepositorySourceFileVersion } from "@/lib/file-storage/records";

import type { TranslationFileImportState } from "./translation-file-import-state-schema";

export type { TranslationFileImportState };

/** Writes the import state onto the stored file, keeping its other metadata. */
export async function recordTranslationFileImportState(input: {
  organizationId: string;
  storedFileId: string;
  state: TranslationFileImportState;
}) {
  await db
    .update(schema.storedFiles)
    .set({
      metadata: sql`jsonb_set(coalesce(${schema.storedFiles.metadata}, '{}'::jsonb), '{translationImport}', ${JSON.stringify(input.state)}::jsonb)`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.storedFiles.id, input.storedFileId),
        eq(schema.storedFiles.organizationId, input.organizationId),
      ),
    );
}

export type SourceIngestReadiness = "ready" | "waiting" | "failed";

/**
 * Says whether the source file's latest upload has its keys, so an import does not match
 * against keys that are still being read. A file with no version yet reads as ready: the
 * import then reports every entry as unmatched, as it did before.
 */
export async function getSourceIngestReadiness(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  branchName?: string | null;
}): Promise<SourceIngestReadiness> {
  const version = await getLatestRepositorySourceFileVersion(input);
  if (!version) return "ready";
  switch (version.ingestState) {
    case "pending":
    case "ingesting":
      return "waiting";
    case "failed":
      return "failed";
    case "ingested":
    case "skipped":
      return "ready";
  }
}
