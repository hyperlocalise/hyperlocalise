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
import { and, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";

import { hashSanityTranslationMap } from "./document-json";
import type { SanityLocaleTranslationPresence } from "./existing-translation-policy";

/** What the project already has for one document in one language. */
export async function loadSanityTranslationPresence(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
}): Promise<SanityLocaleTranslationPresence> {
  const translations = await db
    .select({
      key: schema.projectTranslationKeys.key,
      text: schema.projectTranslations.text,
      status: schema.projectTranslations.status,
      provenance: schema.projectTranslations.provenance,
    })
    .from(schema.projectTranslations)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslationKeys.id, schema.projectTranslations.translationKeyId),
    )
    .innerJoin(
      schema.repositorySourceFiles,
      eq(schema.repositorySourceFiles.id, schema.projectTranslationKeys.repositorySourceFileId),
    )
    .where(
      and(
        eq(schema.projectTranslations.organizationId, input.organizationId),
        eq(schema.projectTranslations.projectId, input.projectId),
        eq(schema.projectTranslations.targetLocale, input.targetLocale),
        eq(schema.repositorySourceFiles.sourcePath, input.sourcePath),
      ),
    );

  const approved = translations.filter((row) => row.status === "approved");
  return {
    pushReady: approved.length > 0,
    hasExistingTranslation: translations.length > 0,
    // Drafts count too: they hold what somebody is working on.
    importProvenanceOnly:
      translations.length > 0 && translations.every((row) => row.provenance === "import"),
    contentHash:
      approved.length > 0
        ? hashSanityTranslationMap(Object.fromEntries(approved.map((row) => [row.key, row.text])))
        : null,
  };
}
