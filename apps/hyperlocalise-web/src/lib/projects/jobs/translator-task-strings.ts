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
import { and, eq, exists, or, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";

import { openPersonTaskWhere } from "./open-file-task";
import { taskFileVersionIdSql } from "./task-access";

/**
 * Whether the person's tasks let them change this string in this language. Someone whose workspace
 * role is translator may only change a string that an open task they own covers in the language: a
 * task on a file covers every string of the file, a task on chosen strings covers those strings.
 * Other roles are not held to tasks.
 *
 * It says nothing of project or language access, which callers check first. The Go
 * services keep the same rule in `OwnedTaskKeysSQL` (internal/taskaudience/taskaudience.go). Keep
 * them in step.
 */
export async function taskRuleAllowsStringWrite(input: {
  organizationId: string;
  projectId: string;
  userId: string;
  role: OrganizationMembershipRole;
  translationKeyId: string;
  targetLocale: string;
}): Promise<boolean> {
  if (input.role !== "translator") {
    return true;
  }

  const coversLocale = sql`exists (
    select 1
    from jsonb_array_elements_text(coalesce(${schema.jobs.inputPayload}->'targetLocales', '[]'::jsonb)) tl(locale)
    where lower(replace(btrim(tl.locale), '_', '-')) = lower(replace(btrim(${input.targetLocale}::text), '_', '-'))
  )`;
  const namesString = exists(
    db
      .select({ jobId: schema.translationJobKeys.jobId })
      .from(schema.translationJobKeys)
      .where(
        and(
          eq(schema.translationJobKeys.jobId, schema.jobs.id),
          eq(schema.translationJobKeys.translationKeyId, input.translationKeyId),
        ),
      ),
  );
  const isOnFileOfString = and(
    sql`coalesce(${schema.jobs.inputPayload}->>'sourceFileId', '') <> ''`,
    exists(
      db
        .select({ id: schema.projectTranslationKeys.id })
        .from(schema.repositorySourceFileVersions)
        .innerJoin(
          schema.projectTranslationKeys,
          eq(
            schema.projectTranslationKeys.repositorySourceFileId,
            schema.repositorySourceFileVersions.repositorySourceFileId,
          ),
        )
        .where(
          and(
            eq(schema.repositorySourceFileVersions.id, taskFileVersionIdSql()),
            eq(schema.repositorySourceFileVersions.organizationId, schema.jobs.organizationId),
            eq(schema.repositorySourceFileVersions.projectId, schema.jobs.projectId),
            eq(schema.projectTranslationKeys.id, input.translationKeyId),
          ),
        ),
    ),
  );

  const [task] = await db
    .select({ id: schema.jobs.id })
    .from(schema.jobs)
    .leftJoin(schema.translationJobDetails, eq(schema.translationJobDetails.jobId, schema.jobs.id))
    .where(
      and(
        openPersonTaskWhere(input),
        eq(schema.jobs.projectId, input.projectId),
        eq(schema.jobs.ownerUserId, input.userId),
        coversLocale,
        or(namesString, isOnFileOfString),
      ),
    )
    .limit(1);
  return task !== undefined;
}
