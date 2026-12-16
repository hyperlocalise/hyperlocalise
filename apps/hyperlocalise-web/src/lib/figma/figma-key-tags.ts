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
import { chunkItems } from "@/lib/spellcheck-dictionary/normalize-word";

import { parseFigmaKeyMetadata, type FigmaKeyMetadata } from "./figma-key-metadata";
import { tagSyncChanges } from "@/lib/sync/sync-changes";

const TAG_WRITE_BATCH = 1_000;

/** The Figma metadata saved with an uploaded file, or null for other files. */
export async function loadFigmaKeyMetadata(input: {
  storedFileId: string;
  organizationId: string;
}): Promise<FigmaKeyMetadata | null> {
  const [file] = await db
    .select({ metadata: schema.storedFiles.metadata })
    .from(schema.storedFiles)
    .where(
      and(
        eq(schema.storedFiles.id, input.storedFileId),
        eq(schema.storedFiles.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  return parseFigmaKeyMetadata(file?.metadata);
}

/**
 * Adds labels to the file's keys. Labels only grow: tags set in the editor stay, and taking
 * a label out of the plugin does not remove it from strings uploaded with it.
 */
export async function addTagsToFigmaKeys(input: {
  organizationId: string;
  projectId: string;
  repositorySourceFileId: string;
  keys: readonly string[];
  tags: readonly string[];
}): Promise<number> {
  if (input.tags.length === 0 || input.keys.length === 0) {
    return 0;
  }
  const tagArray = sql`array[${sql.join(
    input.tags.map((tag) => sql`${tag}`),
    sql`, `,
  )}]::text[]`;
  let updated = 0;
  for (const keys of chunkItems([...new Set(input.keys)], TAG_WRITE_BATCH)) {
    const rows = await db.transaction(async (tx) => {
      // Tags from the Figma plugin's upload, applied by ingest.
      await tagSyncChanges(tx, { actor: { actorKind: "system" } });
      return tx
        .update(schema.projectTranslationKeys)
        .set({
          tags: sql`array(select distinct unnest(${schema.projectTranslationKeys.tags} || ${tagArray}) order by 1)`,
        })
        .where(
          and(
            eq(schema.projectTranslationKeys.organizationId, input.organizationId),
            eq(schema.projectTranslationKeys.projectId, input.projectId),
            eq(schema.projectTranslationKeys.repositorySourceFileId, input.repositorySourceFileId),
            inArray(schema.projectTranslationKeys.key, keys),
            sql`not (${schema.projectTranslationKeys.tags} @> ${tagArray})`,
          ),
        )
        .returning({ id: schema.projectTranslationKeys.id });
    });
    updated += rows.length;
  }
  return updated;
}
