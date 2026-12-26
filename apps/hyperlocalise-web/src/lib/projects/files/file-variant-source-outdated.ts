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
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";

const VARIANT_TABLES = {
  image: schema.projectImageVariants,
  video: schema.projectVideoVariants,
} as const;

/**
 * Flags the translated images or videos of a source file outdated when a new version of it holds
 * other bytes than the version before, and sends approved ones back to review, as a changed source
 * text does for its translations. An upload that keeps approved translations, and a lock, leave
 * them approved. A database trigger clears the flag when the translated file is replaced or
 * approved again. Returns how many were flagged.
 */
export async function markFileVariantsSourceOutdated(input: {
  kind: keyof typeof VARIANT_TABLES;
  organizationId: string;
  projectId: string;
  sourcePath: string;
  repositorySourceFileId: string;
  sourceFileVersionId: string;
}): Promise<number> {
  const versions = schema.repositorySourceFileVersions;
  const [latest, previous] = await db
    .select({
      id: versions.id,
      sha256: schema.storedFiles.sha256,
      keepApproved: versions.keepApprovedTranslations,
    })
    .from(versions)
    .innerJoin(schema.storedFiles, eq(schema.storedFiles.id, versions.storedFileId))
    .where(
      and(
        eq(versions.organizationId, input.organizationId),
        eq(versions.projectId, input.projectId),
        eq(versions.repositorySourceFileId, input.repositorySourceFileId),
      ),
    )
    .orderBy(desc(versions.createdAt), desc(versions.id))
    .limit(2);
  // A newer upload compares itself with this one when it is read.
  if (!latest || latest.id !== input.sourceFileVersionId) return 0;
  if (!previous || previous.sha256 === latest.sha256) return 0;

  const variants = VARIANT_TABLES[input.kind];
  const locks = schema.projectContentEditorSegmentLocks;
  const locked = sql`exists (
    select 1 from ${locks}
    where ${locks.organizationId} = ${variants.organizationId}
      and ${locks.projectId} = ${variants.projectId}
      and ${locks.targetLocale} = ${variants.targetLocale}
      and ${locks.externalStringId} in (
        ${input.repositorySourceFileId}, ${`binary:${input.sourcePath}`},
        ${`image:${input.sourcePath}`}, ${`video:${input.sourcePath}`}
      )
  )`;
  const ofThisFile = and(
    eq(variants.organizationId, input.organizationId),
    eq(variants.projectId, input.projectId),
    eq(variants.sourcePath, input.sourcePath),
    eq(variants.repositorySourceFileId, input.repositorySourceFileId),
    isNotNull(variants.storedFileId),
  );

  return db.transaction(async (tx) => {
    const flagged = await tx
      .update(variants)
      .set({ sourceOutdated: true })
      .where(ofThisFile)
      .returning({ id: variants.id });
    if (!latest.keepApproved && flagged.length > 0) {
      await tx
        .update(variants)
        .set({ status: "needs_review", reviewedByUserId: null, reviewedAt: null })
        .where(and(ofThisFile, eq(variants.status, "approved"), sql`not ${locked}`));
    }
    return flagged.length;
  });
}
