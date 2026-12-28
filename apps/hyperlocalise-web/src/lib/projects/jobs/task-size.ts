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
import { and, eq, inArray, or, sql } from "drizzle-orm";

import { schema, type DatabaseClient } from "@/lib/database/client";
import { excludeMarkdownCalloutFenceKeys } from "@/lib/projects/translations/project-translation-service";
import { keyWordsSql } from "@/lib/visual-workflows/runtime/work-scope";

import { taskFileVersionIdSql } from "./task-access";

/**
 * The source words of a job's strings, each string once whatever the number of languages: the
 * strings it was given or, without any, those of its file. Hidden strings are not part of the
 * work. Null for a job whose strings are not known here, such as an image or another TMS's job.
 */
export async function countTaskWords(
  job: { id: string; organizationId: string },
  database: DatabaseClient,
): Promise<number | null> {
  const keys = schema.projectTranslationKeys;
  const given = database
    .select({ id: schema.translationJobKeys.translationKeyId })
    .from(schema.translationJobKeys)
    .where(eq(schema.translationJobKeys.jobId, job.id));
  const file = database
    .select({ id: schema.repositorySourceFileVersions.repositorySourceFileId })
    .from(schema.jobs)
    .leftJoin(schema.translationJobDetails, eq(schema.translationJobDetails.jobId, schema.jobs.id))
    .innerJoin(
      schema.repositorySourceFileVersions,
      and(
        eq(schema.repositorySourceFileVersions.id, taskFileVersionIdSql()),
        eq(schema.repositorySourceFileVersions.organizationId, schema.jobs.organizationId),
        eq(schema.repositorySourceFileVersions.projectId, schema.jobs.projectId),
      ),
    )
    .where(
      and(
        eq(schema.jobs.id, job.id),
        eq(schema.jobs.organizationId, job.organizationId),
        sql`not exists ${given}`,
      ),
    );
  const [total] = await database
    .select({
      strings: sql<number>`count(*)::int`,
      words: sql<number>`coalesce(sum(${keyWordsSql()}), 0)::int`,
    })
    .from(keys)
    .where(
      and(
        eq(keys.organizationId, job.organizationId),
        or(inArray(keys.id, given), inArray(keys.repositorySourceFileId, file)),
        eq(keys.isHidden, false),
        excludeMarkdownCalloutFenceKeys(),
      ),
    );
  return total && total.strings > 0 ? total.words : null;
}
