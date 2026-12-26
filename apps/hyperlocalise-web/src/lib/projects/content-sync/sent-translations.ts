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

import { db, schema } from "@/lib/database/client";

import type { SentTranslations } from "./sync-push";

/** What a text without fields of its own is stored under. Contentful stores one hash per field. */
const WHOLE_TEXT = "text";

/**
 * What a sync last sent for each file and language, for a service that doesn't keep it itself. Text in
 * the service with another hash was changed by someone.
 */
export async function loadSentTranslations(sync: {
  syncId: string;
  organizationId: string;
  projectId: string;
}): Promise<SentTranslations> {
  const entries = schema.projectContentSyncEntries;
  const rows = await db
    .select({ sourcePath: entries.sourcePath, known: entries.knownTranslations })
    .from(entries)
    .where(eq(entries.syncId, sync.syncId));
  const sent = new Map(rows.map(({ sourcePath, known }) => [sourcePath, known]));
  return {
    hashOf: (sourcePath, locale) => sent.get(sourcePath)?.[locale]?.[WHOLE_TEXT],
    remember: async (sourcePath, locale, hash) => {
      if (sent.get(sourcePath)?.[locale]?.[WHOLE_TEXT] === hash) {
        return;
      }
      const knownTranslations = { ...sent.get(sourcePath), [locale]: { [WHOLE_TEXT]: hash } };
      sent.set(sourcePath, knownTranslations);
      await db
        .insert(entries)
        .values({ ...sync, entryId: sourcePath, sourcePath, knownTranslations })
        .onConflictDoUpdate({
          target: [entries.syncId, entries.entryId],
          set: { knownTranslations, updatedAt: new Date() },
        });
    },
  };
}
