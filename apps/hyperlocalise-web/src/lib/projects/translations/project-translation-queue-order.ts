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
import { asc, desc, sql, type SQL } from "drizzle-orm";

import { nativeInlineTagCountSql } from "@/lib/projects/content-editor/native-content-editor-queue-filter";
import type { ProjectFileContentEditorQueueSort } from "@/lib/projects/content-editor/queue-filter-schema";
import * as schema from "@/lib/database/schema";

/**
 * The collations that fit a language, best first, as go-svc's `editorCatCollationNames` lists them.
 * PostgreSQL names them after ICU's locales, which spell out the script where a language has
 * several: zh-TW is zh-Hant-TW there. The last one is for languages with no order of their own.
 */
export function queueCollationNames(locale: string): string[] {
  const names: string[] = [];
  try {
    const written = new Intl.Locale(locale.replaceAll("_", "-"));
    const { language, script, region } = written.maximize();
    if (!written.script) names.push(`${language}-${region}`);
    names.push(`${language}-${script}-${region}`, `${language}-${script}`, language);
  } catch {
    // Not a language tag, so no language's own order fits.
  }
  return [...names, "und"].map((name) => `${name}-x-icu`);
}

/** Which language's alphabet a sort follows. Null when it is not by a text. */
export function queueSortAlphabet(
  queueSort: ProjectFileContentEditorQueueSort | undefined,
): "source" | "target" | null {
  if (queueSort === "source_text_asc" || queueSort === "source_text_desc") return "source";
  if (queueSort === "target_text_asc" || queueSort === "target_text_desc") return "target";
  return null;
}

export function translationKeysQueueOrderBy(input: {
  organizationId: string;
  projectId: string;
  targetLocale?: string;
  queueSort?: ProjectFileContentEditorQueueSort;
  includeSourcePath?: boolean;
  /** The PostgreSQL collation a sort by text follows. Without one, capitals only are ignored. */
  textCollation?: string | null;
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

  const alphabetical = (text: SQL) =>
    input.textCollation
      ? sql`${text} collate ${sql.identifier(input.textCollation)}`
      : sql`lower(${text})`;
  // Null for a string with no translation, which these sorts put last in both directions.
  const targetText = sql`(
    select ${schema.projectTranslations.text}
    from ${schema.projectTranslations}
    where ${schema.projectTranslations.translationKeyId} = ${schema.projectTranslationKeys.id}
      and ${schema.projectTranslations.organizationId} = ${input.organizationId}
      and ${schema.projectTranslations.projectId} = ${input.projectId}
      and ${schema.projectTranslations.targetLocale} = ${input.targetLocale}
      and trim(${schema.projectTranslations.text}) != ''
  )`;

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
    case "source_text_asc":
      return [
        sql`${alphabetical(sql`${schema.projectTranslationKeys.sourceText}`)} asc`,
        ...fileOrder,
      ];
    case "source_text_desc":
      return [
        sql`${alphabetical(sql`${schema.projectTranslationKeys.sourceText}`)} desc`,
        ...fileOrder,
      ];
    case "target_text_asc":
    case "target_text_desc":
    case "target_length_asc":
    case "target_length_desc": {
      if (!input.targetLocale) {
        return fileOrder;
      }
      const value =
        queueSortAlphabet(sort) === "target"
          ? alphabetical(targetText)
          : sql`char_length(${targetText})`;
      const direction = sort.endsWith("_desc") ? sql`desc` : sql`asc`;
      return [sql`${value} ${direction} nulls last`, ...fileOrder];
    }
    case "inline_tags_desc":
      return [sql`${nativeInlineTagCountSql()} desc`, ...fileOrder];
    case "inline_tags_asc":
      return [sql`${nativeInlineTagCountSql()} asc`, ...fileOrder];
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
