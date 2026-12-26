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
import { awaitsSourceReviewSql } from "@/lib/projects/source-review/source-review";
import { sql, type SQL } from "drizzle-orm";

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
 * so a comment that became a query is left out.
 */
function nativeCommentTextSql(
  input: { organizationId: string; projectId: string; targetLocale: string },
  text: string,
) {
  const pattern = `%${text.normalize("NFC").replace(/[\\%_]/g, "\\$&")}%`;
  return sql`${schema.projectTranslationKeys.id} in (
    select ${schema.projectTranslationComments.translationKeyId}
    from ${schema.projectTranslationComments}
    where ${schema.projectTranslationComments.organizationId} = ${input.organizationId}
      and ${schema.projectTranslationComments.projectId} = ${input.projectId}
      and ${schema.projectTranslationComments.targetLocale} = ${input.targetLocale}
      and normalize(${schema.projectTranslationComments.text}, NFC) ilike ${pattern}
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

export function nativeQueueFilterCondition(input: {
  organizationId: string;
  projectId: string;
  targetLocale: string;
  queueFilter?: ProjectFileContentEditorQueueFilter;
  queueFilterQualifier?: string;
  advancedFilter?: ContentEditorAdvancedQueueFilter;
  /** The branch whose strings are listed, or a query for it. The default branch when omitted. */
  branch?: string | SQL;
  /** The IANA zone the filter's days are counted in. UTC when missing or unknown. */
  timeZone?: string;
}) {
  const fragments: SQL[] = [];
  const filter = input.queueFilter;
  const showsHidden = filter === "hidden" || input.advancedFilter?.visibility === "hidden";
  const translationMatch = translationMatchSql(input);

  if (filter && filter !== "all") {
    switch (filter) {
      case "untranslated":
        fragments.push(sql`not exists (
          select 1
          from ${schema.projectTranslations}
          where ${translationMatch}
            and ${translatedSql}
        )`);
        if (!showsHidden) {
          fragments.push(sql`${schema.projectTranslationKeys.isHidden} = false`);
        }
        break;
      case "reviewed":
        fragments.push(sql`exists (
          select 1
          from ${schema.projectTranslations}
          where ${translationMatch}
            and ${schema.projectTranslations.status} = 'approved'
        )`);
        break;
      case "needs_review":
        fragments.push(sql`exists (
          select 1
          from ${schema.projectTranslations}
          where ${translationMatch}
            and trim(${schema.projectTranslations.text}) != ''
            and ${schema.projectTranslations.status} != 'approved'
        )`);
        break;
      case "has_issues":
        fragments.push(nativeHasIssuesSql(input, input.queueFilterQualifier));
        break;
      case "qa_issues":
        fragments.push(nativeQaIssuesSql(input, input.queueFilterQualifier));
        break;
      case "hidden":
        fragments.push(sql`${schema.projectTranslationKeys.isHidden} = true`);
        break;
      case "not_hidden":
        fragments.push(sql`${schema.projectTranslationKeys.isHidden} = false`);
        break;
      case "machine_translated":
        fragments.push(nativeMachineTranslatedSql(input, input.queueFilterQualifier));
        break;
      case "origin":
        fragments.push(nativeOriginSql(input, input.queueFilterQualifier));
        break;
      case "translated_by":
        fragments.push(nativeTranslatedBySql(input, input.queueFilterQualifier));
        break;
      case "with_comments":
        fragments.push(nativeCommentsSql(input, "with"));
        break;
      case "changed_since_sync":
        fragments.push(
          changedSinceSyncSql({ ...input, branch: input.branch ?? DEFAULT_PROJECT_BRANCH_NAME }),
        );
        if (!showsHidden) {
          fragments.push(sql`${schema.projectTranslationKeys.isHidden} = false`);
        }
        break;
      case "source_review":
        fragments.push(awaitsSourceReviewSql());
        break;
      case "source_changed":
        fragments.push(sql`exists (
          select 1
          from ${schema.projectTranslations}
          where ${translationMatch}
            and ${schema.projectTranslations.sourceOutdated} = true
        )`);
        break;
      default:
        break;
    }
  }

  const advanced = input.advancedFilter;
  if (advanced) {
    const qualifier = (value: string) => (value === ANY_QUEUE_FILTER_QUALIFIER ? undefined : value);
    if (advanced.queries) {
      fragments.push(nativeHasIssuesSql(input, qualifier(advanced.queries)));
    }
    if (advanced.translatedBy) {
      fragments.push(nativeTranslatedBySql(input, qualifier(advanced.translatedBy)));
    }
    if (advanced.origin) {
      fragments.push(nativeOriginSql(input, qualifier(advanced.origin)));
    }
    if (advanced.machineTranslated) {
      fragments.push(nativeMachineTranslatedSql(input, qualifier(advanced.machineTranslated)));
    }
    const timeZone = nativeQueueFilterTimeZone(input.timeZone);
    const added = nativeDateBoundSql(
      schema.projectTranslationKeys.createdAt,
      advanced.addedFrom,
      advanced.addedTo,
      timeZone,
    );
    if (added) fragments.push(added);
    const updated = nativeDateBoundSql(
      schema.projectTranslationKeys.updatedAt,
      advanced.updatedFrom,
      advanced.updatedTo,
      timeZone,
    );
    if (updated) fragments.push(updated);

    const stringType = nativeStringTypeSql(advanced.stringType);
    if (stringType) fragments.push(stringType);

    if (advanced.translationStatus === "untranslated") {
      fragments.push(sql`not exists (
        select 1 from ${schema.projectTranslations}
        where ${translationMatch} and ${translatedSql}
      )`);
      if (!showsHidden && filter !== "untranslated") {
        fragments.push(sql`${schema.projectTranslationKeys.isHidden} = false`);
      }
    }
    if (advanced.translationStatus === "partially_translated") {
      fragments.push(nativePartialStatusSql(input, false));
    }
    if (advanced.translationStatus === "translated") {
      fragments.push(sql`exists (
        select 1 from ${schema.projectTranslations}
        where ${translationMatch} and ${translatedSql}
      )`);
    }
    if (advanced.approvalStatus === "approved") {
      fragments.push(sql`exists (
        select 1 from ${schema.projectTranslations}
        where ${translationMatch} and ${schema.projectTranslations.status} = 'approved'
      )`);
    }
    if (advanced.approvalStatus === "partially_approved") {
      fragments.push(nativePartialStatusSql(input, true));
    }
    if (advanced.approvalStatus === "not_approved") {
      fragments.push(sql`exists (
        select 1 from ${schema.projectTranslations}
        where ${translationMatch}
          and trim(${schema.projectTranslations.text}) != ''
          and ${schema.projectTranslations.status} != 'approved'
      )`);
    }
    if (advanced.qaIssues === "with") {
      fragments.push(nativeQaIssuesSql(input, advanced.qaIssueType));
    }
    if (advanced.qaIssues === "without") {
      fragments.push(sql`not ${nativeQaIssuesSql(input)}`);
    }
    if (advanced.comments) {
      fragments.push(nativeCommentsSql(input, advanced.comments));
    }
    if (advanced.commentText) {
      fragments.push(nativeCommentTextSql(input, advanced.commentText));
    }
    if (advanced.screenshots) {
      fragments.push(nativeScreenshotsSql(input, advanced.screenshots));
    }
    if (advanced.visibility === "hidden") {
      fragments.push(sql`${schema.projectTranslationKeys.isHidden} = true`);
    }
    if (advanced.visibility === "visible") {
      fragments.push(sql`${schema.projectTranslationKeys.isHidden} = false`);
    }
    // Native labels are the keys' tags.
    const tags = schema.projectTranslationKeys.tags;
    if (advanced.includeLabelIds?.length) {
      const include = sql`array[${sql.join(
        advanced.includeLabelIds.map((tag) => sql`${tag}`),
        sql`, `,
      )}]::text[]`;
      fragments.push(
        advanced.includeLabelMode === "include_any"
          ? sql`${tags} && ${include}`
          : sql`${tags} @> ${include}`,
      );
    }
    if (advanced.withoutLabels) {
      fragments.push(sql`cardinality(${tags}) = 0`);
    }
    if (advanced.excludeLabelIds?.length) {
      const exclude = sql`array[${sql.join(
        advanced.excludeLabelIds.map((tag) => sql`${tag}`),
        sql`, `,
      )}]::text[]`;
      fragments.push(
        advanced.excludeLabelMode === "exclude_any"
          ? sql`not (${tags} && ${exclude})`
          : sql`not (${tags} @> ${exclude})`,
      );
    }
    if (advanced.jobId) {
      fragments.push(sql`exists (
        select 1 from ${schema.translationJobKeys}
        where ${schema.translationJobKeys.jobId} = ${advanced.jobId}
          and ${schema.translationJobKeys.translationKeyId} = ${schema.projectTranslationKeys.id}
      )`);
      // A key job leaves out its hidden strings, as its progress does, unless they are asked for.
      if (
        !showsHidden &&
        filter !== "untranslated" &&
        advanced.translationStatus !== "untranslated"
      ) {
        fragments.push(sql`${schema.projectTranslationKeys.isHidden} = false`);
      }
    }
  }

  if (fragments.length === 0) {
    return undefined;
  }
  if (fragments.length === 1) {
    return fragments[0];
  }
  return sql.join(fragments, sql` and `);
}
