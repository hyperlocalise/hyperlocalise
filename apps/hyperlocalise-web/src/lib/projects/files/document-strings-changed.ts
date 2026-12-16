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
import { and, eq, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import {
  inferSupportedTranslationFileFormat,
  isDocumentTranslationFileFormat,
} from "@/lib/translation/file-formats";

/**
 * Whether a translation of the document in the locale was written, edited or reviewed after
 * `since`. Documents without keyed strings have none.
 */
export async function documentStringsChangedSince(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  repositorySourceFileId: string;
  targetLocale: string;
  since: Date;
}): Promise<boolean> {
  const format = inferSupportedTranslationFileFormat(input.sourcePath);
  if (!format || !isDocumentTranslationFileFormat(format)) {
    return false;
  }
  const [row] = await db
    .select({ id: schema.projectTranslations.id })
    .from(schema.projectTranslations)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslationKeys.id, schema.projectTranslations.translationKeyId),
    )
    .where(
      and(
        eq(schema.projectTranslations.organizationId, input.organizationId),
        eq(schema.projectTranslations.projectId, input.projectId),
        eq(schema.projectTranslations.targetLocale, input.targetLocale),
        eq(schema.projectTranslationKeys.repositorySourceFileId, input.repositorySourceFileId),
        // `since` was read back as a Date, which keeps milliseconds only.
        sql`date_trunc('milliseconds', ${schema.projectTranslations.updatedAt}) > ${input.since}`,
      ),
    )
    .limit(1);
  return Boolean(row);
}

/**
 * Whether the document's strings translate every one of its strings in the locale, so a page
 * written from them is a whole translation. A file translated as a whole (regenerated, or
 * imported before its strings) leaves strings untranslated: a page written from them would put
 * the source back in those places, so the saved file is the better translation. Hidden strings
 * are left out: jobs skip them, and they keep their source in either file.
 */
export async function documentStringsCoverDocument(input: {
  organizationId: string;
  projectId: string;
  repositorySourceFileId: string;
  targetLocale: string;
  approvedTranslationsOnly: boolean;
}): Promise<boolean> {
  const keys = schema.projectTranslationKeys;
  const translations = schema.projectTranslations;
  // A translation the page writer uses: text that is not rejected (`shouldPrefillTranslation`),
  // and approved when only approved translations count.
  const usable = and(
    sql`btrim(${translations.text}) <> ''`,
    sql`${translations.status} is distinct from 'rejected'`,
    input.approvedTranslationsOnly ? eq(translations.status, "approved") : undefined,
  );
  const [row] = await db
    .select({
      keyCount: sql<number>`count(*)::int`,
      translatedCount: sql<number>`count(${translations.id})::int`,
    })
    .from(keys)
    .leftJoin(
      translations,
      and(
        eq(translations.translationKeyId, keys.id),
        eq(translations.organizationId, input.organizationId),
        eq(translations.projectId, input.projectId),
        eq(translations.targetLocale, input.targetLocale),
        usable,
      ),
    )
    .where(
      and(
        eq(keys.organizationId, input.organizationId),
        eq(keys.projectId, input.projectId),
        eq(keys.repositorySourceFileId, input.repositorySourceFileId),
        eq(keys.isHidden, false),
      ),
    );
  return Boolean(row && row.keyCount > 0 && row.translatedCount === row.keyCount);
}
