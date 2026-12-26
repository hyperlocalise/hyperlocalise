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
import { asc, desc, sql } from "drizzle-orm";

import type { ProjectFileContentEditorQueueSort } from "@/lib/projects/content-editor/queue-filter-schema";
import * as schema from "@/lib/database/schema";

export function translationKeysQueueOrderBy(input: {
  organizationId: string;
  projectId: string;
  targetLocale?: string;
  queueSort?: ProjectFileContentEditorQueueSort;
  includeSourcePath?: boolean;
}) {
  // Keys in their file's order; keys whose format reports none (null sorts last) by key.
  const keyOrder = [
    asc(schema.projectTranslationKeys.position),
    asc(schema.projectTranslationKeys.key),
    asc(schema.projectTranslationKeys.id),
  ];
  const fileOrder = input.includeSourcePath
    ? [asc(schema.repositorySourceFiles.sourcePath), ...keyOrder]
    : keyOrder;

  const sort = input.queueSort ?? "file_order";

  switch (sort) {
    case "file_order":
      return fileOrder;
    case "file_order_desc": {
      const reverseKeyOrder = [
        sql`${schema.projectTranslationKeys.position} desc nulls first`,
        desc(schema.projectTranslationKeys.key),
        desc(schema.projectTranslationKeys.id),
      ];
      return input.includeSourcePath
        ? [desc(schema.repositorySourceFiles.sourcePath), ...reverseKeyOrder]
        : reverseKeyOrder;
    }
    case "key_asc":
      return [
        sql`lower(${schema.projectTranslationKeys.key}) asc`,
        asc(schema.projectTranslationKeys.key),
        asc(schema.projectTranslationKeys.id),
      ];
    case "key_desc":
      return [
        sql`lower(${schema.projectTranslationKeys.key}) desc`,
        desc(schema.projectTranslationKeys.key),
        desc(schema.projectTranslationKeys.id),
      ];
    case "source_length_asc":
      return [sql`char_length(${schema.projectTranslationKeys.sourceText}) asc`, ...fileOrder];
    case "source_length_desc":
      return [sql`char_length(${schema.projectTranslationKeys.sourceText}) desc`, ...fileOrder];
    case "created_desc":
      return [desc(schema.projectTranslationKeys.createdAt), ...fileOrder];
    case "created_asc":
      return [asc(schema.projectTranslationKeys.createdAt), ...fileOrder];
    case "untranslated_first": {
      if (!input.targetLocale) {
        return fileOrder;
      }
      const translationMatch = sql`
        ${schema.projectTranslations.translationKeyId} = ${schema.projectTranslationKeys.id}
        and ${schema.projectTranslations.organizationId} = ${input.organizationId}
        and ${schema.projectTranslations.projectId} = ${input.projectId}
        and ${schema.projectTranslations.targetLocale} = ${input.targetLocale}
      `;
      const untranslatedFirstRank = sql`case
        when ${schema.projectTranslationKeys.isHidden} then 3
        when not exists (
          select 1
          from ${schema.projectTranslations}
          where ${translationMatch}
            and trim(${schema.projectTranslations.text}) != ''
        ) then 0
        when exists (
          select 1
          from ${schema.projectTranslations}
          where ${translationMatch}
            and trim(${schema.projectTranslations.text}) != ''
            and ${schema.projectTranslations.status} != 'approved'
        ) then 1
        else 2
      end`;
      return [untranslatedFirstRank, ...fileOrder];
    }
    case "updated_desc":
    case "updated_asc": {
      const updatedExpr = input.targetLocale
        ? sql`greatest(${schema.projectTranslationKeys.updatedAt}, coalesce((
            select ${schema.projectTranslations.updatedAt}
            from ${schema.projectTranslations}
            where ${schema.projectTranslations.translationKeyId} = ${schema.projectTranslationKeys.id}
              and ${schema.projectTranslations.organizationId} = ${input.organizationId}
              and ${schema.projectTranslations.projectId} = ${input.projectId}
              and ${schema.projectTranslations.targetLocale} = ${input.targetLocale}
          ), ${schema.projectTranslationKeys.updatedAt}))`
        : sql`${schema.projectTranslationKeys.updatedAt}`;
      return [
        sort === "updated_desc" ? sql`${updatedExpr} desc` : sql`${updatedExpr} asc`,
        ...fileOrder,
      ];
    }
    case "qa_issues_desc": {
      if (!input.targetLocale) {
        return fileOrder;
      }
      const qaCount = sql`(
        select count(*)
        from ${schema.translationQaFindings}
        where ${schema.translationQaFindings.translationKeyId} = ${schema.projectTranslationKeys.id}
          and ${schema.translationQaFindings.organizationId} = ${input.organizationId}
          and ${schema.translationQaFindings.projectId} = ${input.projectId}
          and ${schema.translationQaFindings.targetLocale} = ${input.targetLocale}
          and ${schema.translationQaFindings.status} = 'open'
          and ${schema.translationQaFindings.runId} = (
            select r.id
            from ${schema.translationQaRuns} r
            where r.organization_id = ${input.organizationId}
              and r.project_id = ${input.projectId}
              and r.status = 'succeeded'
              and not (r.summary ? 'scope')
            order by r.completed_at desc nulls last, r.created_at desc
            limit 1
          )
      ) desc`;
      return [qaCount, ...fileOrder];
    }
  }
}
