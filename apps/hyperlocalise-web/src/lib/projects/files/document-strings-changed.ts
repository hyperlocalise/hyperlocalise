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
