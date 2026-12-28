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
import { queriesInLanguages } from "@/lib/projects/issue-sheet/query-languages";
import { awaitsSourceReviewSql, isMediaKeySql } from "@/lib/projects/source-review/source-review";
import { and, or, sql, type SQL } from "drizzle-orm";

import type { ProjectFileContentEditorQueueFilter } from "@/lib/projects/content-editor/queue-filter-schema";
import { schema } from "@/lib/database/client";
import {
  ANY_QUEUE_FILTER_QUALIFIER,
  type ContentEditorAdvancedQueueFilter,
  type ContentEditorScreenshotFilter,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import { isTranslationOrigin } from "@/lib/projects/translations/translation-origin-rule";
import { parseTranslatedByQualifier } from "@/lib/projects/translations/translated-by-qualifier";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { IN_CONTEXT_MEMORY_MATCH_SCORE } from "@/lib/translation/memory-match-score";
import { translationQaScanCheckTypes } from "@/packages/qa/setting-checks/qa-check";

const nativeMachineTranslationProvenances = ["translation_job", "agent", "import"] as const;

function translationMatchSql(input: {
  organizationId: string;
  projectId: string;
  targetLocale: string;
}) {
  return sql`
    ${schema.projectTranslations.translationKeyId} = ${schema.projectTranslationKeys.id}
    and ${schema.projectTranslations.organizationId} = ${input.organizationId}
    and ${schema.projectTranslations.projectId} = ${input.projectId}
    and ${schema.projectTranslations.targetLocale} = ${input.targetLocale}
  `;
}

/**
 * The strings the last content sync of each repository or the last upload added or changed,
 * whichever is later. go-svc's
 * `sourceChangeVersionsSQL` (project-source-changes.go) picks the same versions and says why.
 * `branch` is a name, or a query for one.
 */
export function changedSinceSyncSql(input: {
  organizationId: string;
  projectId: string;
  branch: string | SQL;
}) {
  const versions = sql`from repository_source_file_versions v
    join repository_source_files vf on vf.id = v.repository_source_file_id
    where v.organization_id = ${input.organizationId}
      and v.project_id = ${input.projectId}
      and vf.branch_name = ${input.branch}`;
  return sql`${schema.projectTranslationKeys.sourceChangedVersionId} in (
    with sync_runs as (
      select r.id::text as id, r.sync_id, r.status, r.started_at, r.completed_at
      from project_content_sync_runs r
      where r.organization_id = ${input.organizationId}
        and r.project_id = ${input.projectId}
        and ${DEFAULT_PROJECT_BRANCH_NAME} = ${input.branch}
    ), last_sync as (
      select distinct on (r.sync_id) r.sync_id, r.started_at,
        coalesce(r.completed_at, r.started_at) as completed_at,
        (
          select max(p.started_at) from sync_runs p
          where p.sync_id = r.sync_id and p.status = 'succeeded' and p.started_at < r.started_at
        ) as previous_started_at
      from sync_runs r
      where r.status = 'succeeded'
      order by r.sync_id, r.started_at desc
    ), uploads as (
      select v.id, v.workflow_run_id, v.created_at
      ${versions} and not exists (
        select 1 from last_sync s
        where v.created_at <= s.completed_at or v.workflow_run_id in (select id from sync_runs)
      )
    ), last_upload as (
      select id, workflow_run_id, created_at from uploads
      order by created_at desc, id desc
      limit 1
    ), unbatched as (
      select id, created_at, created_at - lag(created_at) over (order by created_at) as gap
      from uploads
      where workflow_run_id is null
    )
    select v.id
    ${versions} and (
      exists (
        select 1 from last_upload u
        where v.id = u.id or v.workflow_run_id = u.workflow_run_id or v.created_at > u.created_at
          or u.workflow_run_id is null and v.id in (
            select b.id from unbatched b
            where b.created_at >= (
              select max(s.created_at) from unbatched s
              where s.gap is null or s.gap > interval '1 minute'
            )
          )
      )
      or not exists (select 1 from last_upload) and exists (
        select 1 from last_sync s
        where v.created_at >= (select max(started_at) from last_sync) or v.workflow_run_id in (
          select r.id from sync_runs r
          where r.sync_id = s.sync_id
            and (s.previous_started_at is null or r.started_at > s.previous_started_at)
        )
      )
    )
  )`;
}

function latestQaRunSql(input: { organizationId: string; projectId: string }) {
  return sql`
    select ${schema.translationQaRuns.id}
    from ${schema.translationQaRuns}
    where ${schema.translationQaRuns.organizationId} = ${input.organizationId}
      and ${schema.translationQaRuns.projectId} = ${input.projectId}
      and ${schema.translationQaRuns.status} = 'succeeded'
    order by ${schema.translationQaRuns.completedAt} desc nulls last,
      ${schema.translationQaRuns.createdAt} desc
    limit 1
  `;
}

function nativeQaIssuesSql(
  input: { organizationId: string; projectId: string; targetLocale: string },
  checkType?: string,
) {
  const checkTypeSql =
    checkType && (translationQaScanCheckTypes as readonly string[]).includes(checkType)
      ? sql`and ${schema.translationQaFindings.checkType} = ${checkType}`
      : sql``;

  return sql`exists (
    select 1
    from ${schema.translationQaFindings}
    where ${schema.translationQaFindings.translationKeyId} = ${schema.projectTranslationKeys.id}
      and ${schema.translationQaFindings.organizationId} = ${input.organizationId}
      and ${schema.translationQaFindings.projectId} = ${input.projectId}
      and ${schema.translationQaFindings.targetLocale} = ${input.targetLocale}
      and ${schema.translationQaFindings.status} = 'open'
      ${checkTypeSql}
      and ${schema.translationQaFindings.runId} = (${latestQaRunSql(input)})
  )`;
}

function nativeCommentsSql(
  input: { organizationId: string; projectId: string; targetLocale: string },
  presence: "with" | "without",
) {
  const existsSql = sql`exists (
    select 1
    from ${schema.projectTranslationComments}
    where ${schema.projectTranslationComments.translationKeyId} = ${schema.projectTranslationKeys.id}
      and ${schema.projectTranslationComments.organizationId} = ${input.organizationId}
      and ${schema.projectTranslationComments.projectId} = ${input.projectId}
      and ${schema.projectTranslationComments.targetLocale} = ${input.targetLocale}
  )`;
  return presence === "without" ? sql`not ${existsSql}` : existsSql;
}

/**
 * Keeps the keys with a comment that contains the text. Mirrors go-svc `searchEditorCatComments`,
 * so a comment that became a query is left out, and so are the addresses of pictures and mentions,
 * which nobody sees in the comment.
 */
function nativeCommentTextSql(
  input: { organizationId: string; projectId: string; targetLocale: string },
  text: string,
) {
  const pattern = `%${text.normalize("NFC").replace(/[\\%_]/g, "\\$&")}%`;
  const words = sql`regexp_replace(${schema.projectTranslationComments.text}, ${"\\]\\((mention:|/api/orgs/)[^)]*\\)"}, ']', 'g')`;
  return sql`${schema.projectTranslationKeys.id} in (
    select ${schema.projectTranslationComments.translationKeyId}
    from ${schema.projectTranslationComments}
    where ${schema.projectTranslationComments.organizationId} = ${input.organizationId}
      and ${schema.projectTranslationComments.projectId} = ${input.projectId}
      and ${schema.projectTranslationComments.targetLocale} = ${input.targetLocale}
      and normalize(${words}, NFC) ilike ${pattern}
      and (
        ${schema.projectTranslationComments.type} = 'comment'
        or not exists (
          select 1
          from ${schema.issueSheetIssues}
          where ${schema.issueSheetIssues.linkedCommentId} = ${schema.projectTranslationComments.id}
        )
      )
  )`;
}

/**
 * Keeps the keys in one visual context coverage state. A manual binding covers a key
 * (accepting an automatic match makes it manual); a key with only automatic bindings waits
 * for review. Mirrors go-svc `editorCatScreenshotsSQL`.
 */
function nativeScreenshotsSql(
  input: { organizationId: string; projectId: string },
  state: ContentEditorScreenshotFilter,
) {
  const bindings = schema.projectVisualContextBindings;
  const binding = (source?: "manual" | "auto") => sql`exists (
    select 1
    from ${bindings}
    where ${bindings.organizationId} = ${input.organizationId}
      and ${bindings.projectId} = ${input.projectId}
      and ${bindings.translationKeyId} = ${schema.projectTranslationKeys.id}
      ${source ? sql`and ${bindings.source} = ${source}` : sql``}
  )`;
  switch (state) {
    case "with":
      return binding("manual");
    case "without":
      return sql`not ${binding()}`;
    case "auto_only":
      return sql`${binding("auto")} and not ${binding("manual")}`;
    default:
      return assertNever(state);
  }
}

function nativeHasIssuesSql(
  input: { organizationId: string; projectId: string; targetLocale: string },
  issueType?: string,
) {
  const issueTypeSql = issueType
    ? sql`and ${schema.issueSheetIssues.issueType} = ${issueType}`
    : sql``;
  const commentIssueTypeSql = issueType
    ? sql`and ${schema.projectTranslationComments.issueType} = ${issueType}`
    : sql``;

  return sql`(
    exists (
      select 1
      from ${schema.issueSheetIssues}
      where ${schema.issueSheetIssues.translationKeyId} = ${schema.projectTranslationKeys.id}
        and ${schema.issueSheetIssues.organizationId} = ${input.organizationId}
        and ${schema.issueSheetIssues.projectId} = ${input.projectId}
        and ${queriesInLanguages([input.targetLocale])}
        and ${schema.issueSheetIssues.status} in ('open', 'in_progress')
        ${issueTypeSql}
    )
    or exists (
      select 1
      from ${schema.projectTranslationComments}
      where ${schema.projectTranslationComments.translationKeyId} = ${schema.projectTranslationKeys.id}
        and ${schema.projectTranslationComments.organizationId} = ${input.organizationId}
        and ${schema.projectTranslationComments.projectId} = ${input.projectId}
        and ${schema.projectTranslationComments.targetLocale} = ${input.targetLocale}
        and ${schema.projectTranslationComments.type} = 'issue'
        and ${schema.projectTranslationComments.status} = 'unresolved'
        ${commentIssueTypeSql}
        and not exists (
          select 1
          from ${schema.issueSheetIssues}
          where ${schema.issueSheetIssues.linkedCommentId} = ${schema.projectTranslationComments.id}
        )
    )
  )`;
}

function nativeMachineTranslatedSql(
  input: { organizationId: string; projectId: string; targetLocale: string },
  qualifier?: string,
) {
  const provenances =
    qualifier && (nativeMachineTranslationProvenances as readonly string[]).includes(qualifier)
      ? [qualifier]
      : [...nativeMachineTranslationProvenances];

  return sql`exists (
    select 1
    from ${schema.projectTranslations}
    where ${translationMatchSql(input)}
      and trim(${schema.projectTranslations.text}) != ''
      and ${schema.projectTranslations.provenance} in (${sql.join(
        provenances.map((value) => sql`${value}`),
        sql`, `,
      )})
  )`;
}

function nativeOriginSql(
  input: { organizationId: string; projectId: string; targetLocale: string },
  qualifier?: string,
) {
  return sql`exists (
    select 1
    from ${schema.projectTranslations}
    where ${translationMatchSql(input)}
      and trim(${schema.projectTranslations.text}) != ''
      ${isTranslationOrigin(qualifier) ? sql`and ${schema.projectTranslations.origin} = ${qualifier}` : sql``}
  )`;
}

/**
 * Strings whose current text the author in `qualifier` wrote. The author is the revision that
 * introduced the current text, so an approval without an edit keeps it; translations with no
 * revisions fall back to their own provenance and job. Mirrors `editor-cat-translated-by.go`.
 */
function nativeTranslatedBySql(
  input: { organizationId: string; projectId: string; targetLocale: string },
  qualifier?: string,
) {
  const author = parseTranslatedByQualifier(qualifier);
  if (!author) {
    return sql`exists (
      select 1
      from ${schema.projectTranslations}
      where ${translationMatchSql(input)}
        and trim(${schema.projectTranslations.text}) != ''
    )`;
  }
  let authorSql: SQL;
  switch (author.kind) {
    case "agent":
      authorSql = sql`(case when a.actor_kind is null
        then ${schema.projectTranslations.provenance}::text in ('agent', 'translation_job')
        else a.actor_kind = 'agent' or (a.actor_kind <> 'user' and a.provenance in ('agent', 'translation_job')) end)`;
      break;
    case "member":
      authorSql = sql`a.actor_kind = 'user' and a.actor_user_id = ${author.userId}::uuid`;
      break;
    case "job":
      authorSql = sql`(case when a.actor_kind is null
        then ${schema.projectTranslations.sourceJobId} = ${author.jobId}
        else a.actor_kind <> 'user' and a.source_job_id = ${author.jobId} end)`;
      break;
    default:
      assertNever(author);
  }
  return sql`exists (
    select 1
    from ${schema.projectTranslations}
    left join lateral (
      select r.actor_kind, r.actor_user_id, r.provenance::text as provenance, r.source_job_id
      from project_translation_revisions r
      where r.translation_id = ${schema.projectTranslations.id}
        and r.text = ${schema.projectTranslations.text}
        and r.created_at > coalesce((
          select max(p.created_at) from project_translation_revisions p
          where p.translation_id = ${schema.projectTranslations.id}
            and p.text <> ${schema.projectTranslations.text}
        ), '-infinity'::timestamptz)
      order by r.created_at asc, r.id asc
      limit 1
    ) a on true
    where ${translationMatchSql(input)}
      and trim(${schema.projectTranslations.text}) != ''
      and ${authorSql}
  )`;
}

/**
 * Whether a translation counts as one for the Untranslated, Translated and Partially translated
 * filters. A rejected text does not, as in file progress and jobs on untranslated strings, so a
 * translator finds the strings a reviewer sent back. Go keeps the same rule in
 * `editorCatTranslatedSQL`.
 */
const translatedSql = sql`trim(${schema.projectTranslations.text}) != '' and ${schema.projectTranslations.status} != 'rejected'`;

/**
 * Keeps the keys that are translated (or approved) in some of the project's target languages but
 * not all. A plural form the source lacks only counts in the languages that use it.
 */
function nativePartialStatusSql(
  input: { organizationId: string; projectId: string },
  approved: boolean,
) {
  const translations = schema.projectTranslations;
  const keys = schema.projectTranslationKeys;
  const state = approved ? sql`${translations.status} = 'approved'` : translatedSql;
  return sql`(
    select count(*) filter (where exists (
      select 1 from ${translations}
      where ${translations.translationKeyId} = ${keys.id}
        and ${translations.organizationId} = ${input.organizationId}
        and ${translations.projectId} = ${input.projectId}
        and ${translations.targetLocale} = l.locale
        and ${state}
    )) between 1 and count(*) - 1
    from ${schema.projects} p, jsonb_array_elements_text(p.target_locales) as l(locale)
    where p.id = ${input.projectId}
      and (not ${keys.pluralTargetOnly} or plural_category_used(${keys.pluralCategory}, l.locale))
  )`;
}

/** The days from..to, both included, as counted in timeZone (UTC when not given). */
function nativeDateBoundSql(
  column:
    | typeof schema.projectTranslationKeys.createdAt
    | typeof schema.projectTranslationKeys.updatedAt,
  from: string | undefined,
  to: string | undefined,
  timeZone: string,
) {
  const parts: SQL[] = [];
  if (from) {
    parts.push(sql`${column} >= (CAST(${from} AS date)::timestamp AT TIME ZONE ${timeZone}::text)`);
  }
  if (to) {
    parts.push(
      sql`${column} < ((CAST(${to} AS date) + 1)::timestamp AT TIME ZONE ${timeZone}::text)`,
    );
  }
  if (parts.length === 0) {
    return undefined;
  }
  return sql.join(parts, sql` and `);
}

/**
 * JSON and other key-value files keep a plural inside one ICU message, and their ingestion
 * stores every entry as type "string". So a string is also a plural, or an ICU message, when its
 * source text has such an argument: "{count, plural, ...}" or "{gender, select, ...}". A simple
 * "{name}" placeholder does not make a string ICU. go-svc's `editorCatStringTypeSQL` uses the
 * same patterns.
 */
const ICU_PLURAL_SOURCE_PATTERN = String.raw`\{\s*[^[:space:],{}]+\s*,\s*(plural|selectordinal)\s*,`;
const ICU_MESSAGE_SOURCE_PATTERN = String.raw`\{\s*[^[:space:],{}]+\s*,\s*(plural|selectordinal|select|number|date|time)\s*[,}]`;

function nativeStringTypeSql(stringType: ContentEditorAdvancedQueueFilter["stringType"]) {
  const sourceText = schema.projectTranslationKeys.sourceText;
  if (stringType === "plain") {
    // Native JSON/JSONC ingestion stores ordinary entries as type "string".
    return sql`(
      ${schema.projectTranslationKeys.type} is null
      or ${schema.projectTranslationKeys.type} = ''
      or ${schema.projectTranslationKeys.type} in ('text', 'plain', 'string')
    ) and not ${sourceText} ~* ${ICU_MESSAGE_SOURCE_PATTERN}`;
  }
  if (stringType === "plural") {
    return sql`(${schema.projectTranslationKeys.type} = 'plural' or ${sourceText} ~* ${ICU_PLURAL_SOURCE_PATTERN})`;
  }
  if (stringType === "icu") {
    return sql`(${schema.projectTranslationKeys.type} = 'icu' or ${sourceText} ~* ${ICU_MESSAGE_SOURCE_PATTERN})`;
  }
  if (stringType === "asset") {
    return sql`${schema.projectTranslationKeys.type} in ('asset', 'image', 'video')`;
  }
  return undefined;
}

/**
 * Keeps the strings whose source text is there more than once in the list's file, or in the branch's
 * files. Media strings never repeat, and Office strings compare their inline tags too. Mirrors go-svc
 * `searchEditorCatRepetitions` and `GroupIdentitySQL`.
 */
function nativeRepeatedSql(input: NativeQueueFilterInput) {
  const keys = schema.projectTranslationKeys;
  const files = schema.repositorySourceFiles;
  const inFiles = input.repositorySourceFileId
    ? sql`${keys.repositorySourceFileId} = ${input.repositorySourceFileId}`
    : sql`${keys.branchName} = ${input.branch ?? DEFAULT_PROJECT_BRANCH_NAME}
        and exists (
          select 1 from ${files}
          where ${files.id} = ${keys.repositorySourceFileId} and not ${files.isHidden}
        )`;
  return sql`${keys.id} in (
    select unnest(array_agg(${keys.id}))
    from ${keys}
    where ${keys.organizationId} = ${input.organizationId}
      and ${keys.projectId} = ${input.projectId}
      and ${inFiles}
      and ${keys.hiddenBySyncAt} is null
      and (not ${keys.pluralTargetOnly} or plural_category_used(${keys.pluralCategory}, ${input.targetLocale}))
      and not ${isMediaKeySql()}
    group by ${keys.sourceText},
      case when strpos(${keys.sourceText}, chr(30) || 'HLOXPH_') > 0 then ${keys.inlineTags}::text end
    having count(*) > 1
  )`;
}

const NUMBER_DIGITS = String.raw`0-9\u0660-\u0669\u06f0-\u06f9\u0966-\u096f\u09e6-\u09ef\u0e50-\u0e59\uff10-\uff19`;
const NUMBER_PART_PATTERN =
  "[\\s!-/:-@[-`|~\\u00a0-\\u00a9\\u00ab-\\u00b4\\u00b6-\\u00b9\\u00bb-\\u00bf\\u00d7\\u00f7\\u060c\\u061c\\u066a-\\u066d\\u2000-\\u2070\\u2074-\\u207e\\u2080-\\u208e\\u20a0-\\u20cf\\u2116\\u2150-\\u215f\\u2190-\\u27bf\\u3000-\\u3003\\u3008-\\u3011\\ufe0f\\uff01-\\uff0f\\uff1a-\\uff20\\uff3b-\\uff40\\uff5b-\\uff65]|\\u001eHL(MD|HT|OX)PH_[A-Za-z0-9]+_[0-9]+\\u001f|</?[A-Za-z][^<>]*>";
/**
 * A source text with a digit and no letter, such as "1,200.50" or "25%". go-svc's
 * `editorCatNumbersOnlySQL` has the same pattern and says what it holds.
 */
const NUMBERS_ONLY_PATTERN = `^(${NUMBER_PART_PATTERN})*[${NUMBER_DIGITS}](${NUMBER_PART_PATTERN}|[${NUMBER_DIGITS}])*$`;

function nativeNumbersSql(numbers: ContentEditorAdvancedQueueFilter["numbers"]) {
  if (!numbers) return undefined;
  const onlyNumbers = sql`${schema.projectTranslationKeys.sourceText} ~ ${NUMBERS_ONLY_PATTERN}`;
  return numbers === "only" ? onlyNumbers : sql`not ${onlyNumbers}`;
}

/**
 * One tag in a text, such as `<b>`, `</b>` or hidden formatting. go-svc's `editorCatInlineTagPattern`
 * is the same pattern and says what it holds.
 */
const INLINE_TAG_PATTERN = String.raw`\u001eHL(?:AD|HT|LQ|MD|OX|UE)PH_[A-Za-z0-9_]+_[0-9]+\u001f|</?[A-Za-z][A-Za-z0-9:._-]*(?:(?=[\s=])(?:[^<>=]|=(?!\s*["'])|=\s*"[^"]*"|=\s*'[^']*')*)?/?>|</?[0-9]+/?>`;

function nativeInlineTagsSql(inlineTags: ContentEditorAdvancedQueueFilter["inlineTags"]) {
  if (!inlineTags) return undefined;
  const hasTag = sql`${schema.projectTranslationKeys.sourceText} ~ ${INLINE_TAG_PATTERN}`;
  return inlineTags === "with" ? hasTag : sql`not ${hasTag}`;
}

/** The number of tags in a string's source text. */
export function nativeInlineTagCountSql() {
  return sql<number>`regexp_count(${schema.projectTranslationKeys.sourceText}, ${INLINE_TAG_PATTERN})`;
}

/** A valid IANA zone, or UTC. */
export function nativeQueueFilterTimeZone(value: string | undefined) {
  if (!value) {
    return "UTC";
  }
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return "UTC";
  }
}

/**
 * Keeps the strings that a job filled from the translation memory with a match of these scores.
 * Mirrors go-svc `searchEditorCatMemoryMatches`, which says when a score still counts.
 */
function nativeMemoryMatchSql(
  input: NativeQueueFilterInput,
  { from = 1, to = IN_CONTEXT_MEMORY_MATCH_SCORE }: { from?: number; to?: number },
) {
  const keys = schema.projectTranslationKeys;
  const translations = schema.projectTranslations;
  return sql`exists (
    select 1 from ${translations}
    left join lateral (
      select r.origin, r.source_job_id from project_translation_revisions r
      where r.translation_id = ${translations.id} and r.origin <> 'human'
      order by r.created_at desc, r.id desc
      limit 1
    ) made on true
    left join file_translation_segments s
      on s.job_id = coalesce(made.source_job_id, ${translations.sourceJobId})
      and s.locale = ${translations.targetLocale} and s.key = ${keys.key}
    left join translation_job_key_inputs i
      on i.job_id = coalesce(made.source_job_id, ${translations.sourceJobId})
      and i.translation_key_id = ${keys.id} and i.target_locale = ${translations.targetLocale}
    where ${translationMatchSql(input)}
      and ${translations.origin} in ('memory', 'human') and trim(${translations.text}) != ''
      and coalesce(made.origin, ${translations.origin}) = 'memory'
      and coalesce(s.tm_score, (i.input->>'memoryMatchScore')::int) between ${from} and ${to}
  )`;
}

type NativeQueueFilterInput = {
  organizationId: string;
  projectId: string;
  targetLocale: string;
  queueFilter?: ProjectFileContentEditorQueueFilter;
  queueFilterQualifier?: string;
  advancedFilter?: ContentEditorAdvancedQueueFilter;
  /** The branch whose strings are listed, or a query for it. The default branch when omitted. */
  branch?: string | SQL;
  /** The one file whose strings are listed. Every file of the branch when omitted. */
  repositorySourceFileId?: string;
  /** The IANA zone the filter's days are counted in. UTC when missing or unknown. */
  timeZone?: string;
};

/** The condition of one quick filter. `visible` leaves hidden strings out, unless they are asked for. */
function quickFilterCondition(
  input: NativeQueueFilterInput,
  filter: ProjectFileContentEditorQueueFilter | undefined,
  qualifier: string | undefined,
  visible: SQL | undefined,
): SQL | undefined {
  const translationMatch = translationMatchSql(input);
  switch (filter) {
    case "untranslated":
      return and(
        sql`not exists (
        select 1
        from ${schema.projectTranslations}
        where ${translationMatch}
          and ${translatedSql}
      )`,
        visible,
      );
    case "reviewed":
      return sql`exists (
        select 1
        from ${schema.projectTranslations}
        where ${translationMatch}
          and ${schema.projectTranslations.status} = 'approved'
      )`;
    case "needs_review":
      return sql`exists (
        select 1
        from ${schema.projectTranslations}
        where ${translationMatch}
          and trim(${schema.projectTranslations.text}) != ''
          and ${schema.projectTranslations.status} != 'approved'
      )`;
    case "has_issues":
      return nativeHasIssuesSql(input, qualifier);
    case "qa_issues":
      return nativeQaIssuesSql(input, qualifier);
    case "hidden":
      return sql`${schema.projectTranslationKeys.isHidden} = true`;
    case "not_hidden":
      return sql`${schema.projectTranslationKeys.isHidden} = false`;
    case "machine_translated":
      return nativeMachineTranslatedSql(input, qualifier);
    case "origin":
      return nativeOriginSql(input, qualifier);
    case "translated_by":
      return nativeTranslatedBySql(input, qualifier);
    case "with_comments":
      return nativeCommentsSql(input, "with");
    case "changed_since_sync":
      return and(
        changedSinceSyncSql({ ...input, branch: input.branch ?? DEFAULT_PROJECT_BRANCH_NAME }),
        visible,
      );
    case "source_review":
      return awaitsSourceReviewSql();
    case "source_changed":
      return sql`exists (
        select 1
        from ${schema.projectTranslations}
        where ${translationMatch}
          and ${schema.projectTranslations.sourceOutdated} = true
      )`;
    default:
      return undefined;
  }
}

/**
 * Keeps the strings that match all of the filters, or at least one of them when the filter's
 * `match` is `any`. Mirrors go-svc `appendEditorCatQueueFilterSQL`.
 */
export function nativeQueueFilterCondition(input: NativeQueueFilterInput) {
  const showsHidden =
    input.queueFilter === "hidden" || input.advancedFilter?.visibility === "hidden";
  const visible = showsHidden ? undefined : sql`${schema.projectTranslationKeys.isHidden} = false`;
  const translationMatch = translationMatchSql(input);

  // One condition for each filter that is on.
  const filters: SQL[] = [];
  const add = (condition: SQL | undefined) => {
    if (condition) filters.push(condition);
  };
  add(quickFilterCondition(input, input.queueFilter, input.queueFilterQualifier, visible));

  const advanced = input.advancedFilter;
  if (advanced) {
    const qualifier = (value: string) => (value === ANY_QUEUE_FILTER_QUALIFIER ? undefined : value);
    if (advanced.statuses?.length) {
      add(
        or(
          ...advanced.statuses.map((status) =>
            quickFilterCondition(input, status, undefined, visible),
          ),
        ),
      );
    }
    if (advanced.queries) {
      add(nativeHasIssuesSql(input, qualifier(advanced.queries)));
    }
    if (advanced.translatedBy) {
      add(nativeTranslatedBySql(input, qualifier(advanced.translatedBy)));
    }
    if (advanced.origin) {
      add(nativeOriginSql(input, qualifier(advanced.origin)));
    }
    if (advanced.machineTranslated) {
      add(nativeMachineTranslatedSql(input, qualifier(advanced.machineTranslated)));
    }
    const timeZone = nativeQueueFilterTimeZone(input.timeZone);
    const added = nativeDateBoundSql(
      schema.projectTranslationKeys.createdAt,
      advanced.addedFrom,
      advanced.addedTo,
      timeZone,
    );
    add(added);
    const updated = nativeDateBoundSql(
      schema.projectTranslationKeys.updatedAt,
      advanced.updatedFrom,
      advanced.updatedTo,
      timeZone,
    );
    add(updated);

    const stringType = nativeStringTypeSql(advanced.stringType);
    add(stringType);
    if (advanced.repetitions) {
      const repeated = nativeRepeatedSql(input);
      add(advanced.repetitions === "repeated" ? repeated : sql`not (${repeated})`);
    }
    add(nativeNumbersSql(advanced.numbers));
    add(nativeInlineTagsSql(advanced.inlineTags));
    if (advanced.memoryMatchFrom || advanced.memoryMatchTo) {
      add(
        nativeMemoryMatchSql(input, {
          from: advanced.memoryMatchFrom,
          to: advanced.memoryMatchTo,
        }),
      );
    }

    if (advanced.translationStatus === "untranslated") {
      add(
        and(
          sql`not exists (
        select 1 from ${schema.projectTranslations}
        where ${translationMatch} and ${translatedSql}
      )`,
          visible,
        ),
      );
    }
    if (advanced.translationStatus === "partially_translated") {
      add(nativePartialStatusSql(input, false));
    }
    if (advanced.translationStatus === "translated") {
      add(sql`exists (
        select 1 from ${schema.projectTranslations}
        where ${translationMatch} and ${translatedSql}
      )`);
    }
    if (advanced.approvalStatus === "approved") {
      add(sql`exists (
        select 1 from ${schema.projectTranslations}
        where ${translationMatch} and ${schema.projectTranslations.status} = 'approved'
      )`);
    }
    if (advanced.approvalStatus === "partially_approved") {
      add(nativePartialStatusSql(input, true));
    }
    if (advanced.approvalStatus === "not_approved") {
      add(sql`exists (
        select 1 from ${schema.projectTranslations}
        where ${translationMatch}
          and trim(${schema.projectTranslations.text}) != ''
          and ${schema.projectTranslations.status} != 'approved'
      )`);
    }
    if (advanced.qaIssues === "with") {
      add(nativeQaIssuesSql(input, advanced.qaIssueType));
    }
    if (advanced.qaIssues === "without") {
      add(sql`not ${nativeQaIssuesSql(input)}`);
    }
    if (advanced.comments) {
      add(nativeCommentsSql(input, advanced.comments));
    }
    if (advanced.commentText) {
      add(nativeCommentTextSql(input, advanced.commentText));
    }
    if (advanced.screenshots) {
      add(nativeScreenshotsSql(input, advanced.screenshots));
    }
    if (advanced.visibility === "hidden") {
      add(sql`${schema.projectTranslationKeys.isHidden} = true`);
    }
    if (advanced.visibility === "visible") {
      add(sql`${schema.projectTranslationKeys.isHidden} = false`);
    }
    // Native labels are the keys' tags.
    const tags = schema.projectTranslationKeys.tags;
    if (advanced.includeLabelIds?.length) {
      const include = sql`array[${sql.join(
        advanced.includeLabelIds.map((tag) => sql`${tag}`),
        sql`, `,
      )}]::text[]`;
      add(
        advanced.includeLabelMode === "include_any"
          ? sql`${tags} && ${include}`
          : sql`${tags} @> ${include}`,
      );
    }
    if (advanced.withoutLabels) {
      add(sql`cardinality(${tags}) = 0`);
    }
    if (advanced.excludeLabelIds?.length) {
      const exclude = sql`array[${sql.join(
        advanced.excludeLabelIds.map((tag) => sql`${tag}`),
        sql`, `,
      )}]::text[]`;
      add(
        advanced.excludeLabelMode === "exclude_any"
          ? sql`not (${tags} && ${exclude})`
          : sql`not (${tags} @> ${exclude})`,
      );
    }
  }

  const matchAny = advanced?.match === "any" && filters.length > 1;
  const job = advanced?.jobId
    ? // A key job leaves out its hidden strings, as its progress does, unless they are asked for.
      and(
        sql`exists (
          select 1 from ${schema.translationJobKeys}
          where ${schema.translationJobKeys.jobId} = ${advanced.jobId}
            and ${schema.translationJobKeys.translationKeyId} = ${schema.projectTranslationKeys.id}
        )`,
        visible,
      )
    : undefined;
  return and(...(matchAny ? [or(...filters)] : filters), job);
}
