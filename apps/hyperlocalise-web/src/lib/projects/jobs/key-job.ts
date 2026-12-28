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
import { and, arrayContains, eq, inArray, isNotNull, sql } from "drizzle-orm";

import {
  maxKeyJobStrings,
  type KeyJobNeeding,
  type KeysTranslationJobInput,
} from "@/api/routes/project/job.schema";
import { db, schema, type DatabaseTransaction } from "@/lib/database/client";
import { updateJobs } from "@/lib/job-change-events/job-writes";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import {
  awaitsSourceReviewSql,
  SOURCE_REVIEW_PENDING_CODE,
} from "@/lib/projects/source-review/source-review";
import {
  DEFAULT_PROJECT_BRANCH_NAME,
  resolvedProjectBranchName,
} from "@/lib/projects/branches/project-branch-name";

export type KeyJobSelectionError =
  | {
      code:
        | "no_strings_matched"
        | "too_many_strings"
        | "mixed_branches"
        /** AI translation of strings that all wait for their source text to be approved. */
        | typeof SOURCE_REVIEW_PENDING_CODE;
    }
  /** Some named keys are not visible strings of the project's files on the job's branch. */
  | { code: "unknown_keys"; keys: string[] };

/** How many unknown keys an `unknown_keys` error names. */
export const MAX_LISTED_UNKNOWN_KEYS = 50;

/** Thrown inside a create transaction so the job is rolled back with its keys. */
export class KeyJobSelectionFailure extends Error {
  constructor(readonly selectionError: KeyJobSelectionError) {
    super(selectionError.code);
  }
}

export const keyJobSelectionMessages: Record<KeyJobSelectionError["code"], string> = {
  no_strings_matched: "No visible strings in the project's files match the selection",
  too_many_strings: `A key job holds at most ${maxKeyJobStrings.toLocaleString("en-US")} strings`,
  [SOURCE_REVIEW_PENDING_CODE]:
    "The source text of these strings waits for review. Approve it in the content editor, then translate.",
  mixed_branches: "A key job holds strings from one branch only",
  unknown_keys: "Some keys are not visible strings in the project's files on this branch",
};

/** The `details` of a selection error response: the unknown keys, when there are any. */
export function keyJobSelectionDetails(error: KeyJobSelectionError) {
  return error.code === "unknown_keys" ? { keys: error.keys } : undefined;
}

function withoutWorkflowTaskStep(metadata: Record<string, string>) {
  const { workflowTaskStep: _ignored, ...rest } = metadata;
  return rest;
}

/**
 * The stored input of a key job: its languages and metadata, without the selection. A step name in
 * the caller's metadata is dropped; only `taskStep`, which the server decides, marks a task on
 * chosen strings as post-editing or as a translate task for people.
 */
export function keyJobInputPayload(
  input: KeysTranslationJobInput,
  options: { taskStep?: "translate" | "edit" | "proofread" } = {},
) {
  const metadata: Record<string, string> = {
    ...(input.metadata ? withoutWorkflowTaskStep(input.metadata) : {}),
    ...(options.taskStep === "edit" || options.taskStep === "translate"
      ? { workflowTaskStep: options.taskStep }
      : {}),
  };
  return {
    sourceLocale: input.sourceLocale,
    targetLocales: input.targetLocales,
    ...(input.overwriteUnapproved ? { overwriteUnapproved: true } : {}),
    // The job takes rejected strings as untranslated, so AI translation must replace their text.
    ...(input.needing === "translation" ? { replaceRejected: true } : {}),
    ...(input.pretranslation && Object.keys(input.pretranslation).length > 0
      ? { pretranslation: input.pretranslation }
      : {}),
    ...(input.branch && resolvedProjectBranchName(input.branch) !== DEFAULT_PROJECT_BRANCH_NAME
      ? { branch: resolvedProjectBranchName(input.branch) }
      : {}),
    // A key job is a proofread task unless the server made it a post-edit one.
    ...(input.metadata || options.taskStep === "edit" || options.taskStep === "translate"
      ? { metadata }
      : {}),
  };
}

/** The project files (`repository_source_files`) that stored files are versions of on one branch. */
function projectFilesOfStoredFiles(
  input: { organizationId: string; projectId: string },
  storedFileIds: string[],
  branchName: string,
) {
  const versions = schema.repositorySourceFileVersions;
  const files = schema.repositorySourceFiles;
  return db
    .selectDistinct({ id: versions.repositorySourceFileId })
    .from(versions)
    .innerJoin(files, eq(files.id, versions.repositorySourceFileId))
    .where(
      and(
        eq(versions.organizationId, input.organizationId),
        eq(versions.projectId, input.projectId),
        eq(files.branchName, branchName),
        inArray(versions.storedFileId, storedFileIds),
      ),
    );
}

/**
 * A string still missing work in at least one of the languages: no translation yet (no row or
 * empty text), or, for `approval`, one that is not approved.
 */
export function stringNeedsWorkIn(locales: string[], needing: KeyJobNeeding) {
  const translations = schema.projectTranslations;
  const keyId = schema.projectTranslationKeys.id;
  const done =
    needing === "approval"
      ? eq(translations.status, "approved")
      : sql`btrim(${translations.text}) <> ''`;
  return sql`exists (
    select 1 from unnest(${sql.param(locales)}::text[]) as wanted(locale)
    where not exists (
      select 1 from ${translations}
      where ${translations.translationKeyId} = ${keyId}
        and ${translations.targetLocale} = wanted.locale
        and ${done}
    )
  )`;
}

/**
 * SQL for whether a string is left to do in one language, by the rules the Create job dialog counts
 * with: a rejected translation is no translation, and a plural form the language does not use is no
 * work. `key` names the row of `project_translation_keys`, `locale` a SQL expression.
 */
export function stringLeftToDoSql(needing: KeyJobNeeding, key: string, locale: string) {
  const done =
    needing === "approval"
      ? "t.status = 'approved'"
      : "t.status <> 'rejected' and btrim(t.text) <> ''";
  return `(
    (not ${key}.plural_target_only or plural_category_used(${key}.plural_category, ${locale}))
    and not exists (
      select 1 from project_translations t
      where t.translation_key_id = ${key}.id and t.target_locale = ${locale} and ${done}
    )
  )`;
}

export type KeyJobSelection = Pick<
  KeysTranslationJobInput,
  | "stringIds"
  | "keys"
  | "tags"
  | "sourceFileIds"
  | "sourceVersionIds"
  | "needing"
  | "branch"
  | "targetLocales"
>;

/** The visible strings of the project's files that a key job's selection names. */
export function keyJobStringsWhere(input: {
  organizationId: string;
  projectId: string;
  selection: KeyJobSelection;
}) {
  const keys = schema.projectTranslationKeys;
  const {
    stringIds,
    keys: keyNames,
    tags,
    sourceFileIds,
    sourceVersionIds,
    needing,
  } = input.selection;
  // Picked string ids already name their branch. Picked files share a blob across version
  // branches, so match the asked branch (default: main), same as keys and tags.
  const branchFilter = input.selection.branch
    ? resolvedProjectBranchName(input.selection.branch)
    : stringIds
      ? null
      : DEFAULT_PROJECT_BRANCH_NAME;
  return and(
    eq(keys.organizationId, input.organizationId),
    eq(keys.projectId, input.projectId),
    eq(keys.isHidden, false),
    // The content editor only shows strings that belong to a file.
    isNotNull(keys.repositorySourceFileId),
    branchFilter ? eq(keys.branchName, branchFilter) : undefined,
    stringIds ? inArray(keys.id, stringIds) : undefined,
    keyNames ? inArray(keys.key, keyNames) : undefined,
    tags ? arrayContains(keys.tags, tags) : undefined,
    sourceFileIds
      ? inArray(
          keys.repositorySourceFileId,
          projectFilesOfStoredFiles(
            input,
            sourceFileIds,
            branchFilter ?? DEFAULT_PROJECT_BRANCH_NAME,
          ),
        )
      : undefined,
    sourceVersionIds ? inArray(keys.sourceChangedVersionId, sourceVersionIds) : undefined,
    ...(sourceFileIds && needing
      ? [
          // Markup, not text: the dialog does not count it either.
          sql`(trim(${keys.sourceText}) <> ':::' and trim(${keys.sourceText}) not like ':::callout%')`,
          sql`exists (
            select 1 from unnest(${sql.param(input.selection.targetLocales)}::text[]) as wanted(locale)
            where ${sql.raw(stringLeftToDoSql(needing, "project_translation_keys", "wanted.locale"))}
          )`,
        ]
      : []),
  );
}

/**
 * Links the selected visible strings of the project's files to a new key job. Hidden strings
 * are left out, as translation jobs skip them, and so are strings in no file.
 *
 * Every branch has its own copy of a file's strings, and the content editor shows one branch at
 * a time, so a key job holds strings of one branch. Keys, tags, and picked files are matched on
 * the asked branch (the default branch when none is given). A stored file id is shared by clone
 * versions, so it does not name a branch on its own. Picked string ids already name their
 * branch: they must all be on one, and the job records it.
 */
export async function insertKeyJobKeys(
  tx: DatabaseTransaction,
  input: {
    organizationId: string;
    projectId: string;
    jobId: string;
    selection: KeyJobSelection;
    /**
     * Refuse the selection when a named key matches no string, instead of linking the keys that
     * do. The public jobs API asks for this, so a typo in a script is not silently dropped.
     */
    refuseUnknownKeys?: boolean;
    /**
     * The job is AI translation, which leaves out strings whose source text waits for review. It is
     * refused when that leaves nothing.
     */
    translatesByAi: boolean;
  },
): Promise<Result<number, KeyJobSelectionError>> {
  const keys = schema.projectTranslationKeys;
  const keyNames = input.selection.keys;
  const askedBranch = input.selection.branch
    ? resolvedProjectBranchName(input.selection.branch)
    : null;
  const rows = await tx
    .select({
      id: keys.id,
      key: keys.key,
      branchName: keys.branchName,
      awaitsSourceReview: awaitsSourceReviewSql(),
    })
    .from(keys)
    .where(keyJobStringsWhere(input))
    .limit(maxKeyJobStrings + 1);

  if (input.refuseUnknownKeys && keyNames && rows.length <= maxKeyJobStrings) {
    const found = new Set(rows.map((row) => row.key));
    const unknown = [...new Set(keyNames)].filter((key) => !found.has(key));
    if (unknown.length > 0) {
      return err({ code: "unknown_keys", keys: unknown.slice(0, MAX_LISTED_UNKNOWN_KEYS) });
    }
  }
  if (rows.length === 0) {
    return err({ code: "no_strings_matched" });
  }
  if (rows.length > maxKeyJobStrings) {
    return err({ code: "too_many_strings" });
  }
  const branches = new Set(rows.map((row) => row.branchName));
  if (branches.size > 1) {
    return err({ code: "mixed_branches" });
  }
  if (input.translatesByAi && rows.every((row) => row.awaitsSourceReview)) {
    return err({ code: SOURCE_REVIEW_PENDING_CODE });
  }

  await tx
    .insert(schema.translationJobKeys)
    .values(rows.map((row) => ({ jobId: input.jobId, translationKeyId: row.id })));

  // Picked string ids on another branch: record it, so the job opens the editor on it.
  const [branch] = branches;
  if (!askedBranch && branch && branch !== DEFAULT_PROJECT_BRANCH_NAME) {
    await updateJobs(tx, {
      set: {
        inputPayload: sql`coalesce(${schema.jobs.inputPayload}, '{}'::jsonb) || jsonb_build_object('branch', ${branch}::text)`,
      },
      where: eq(schema.jobs.id, input.jobId),
    });
  }
  return ok(rows.length);
}

const maxListedTags = 500;

/** The tags used on a project's keys, for the content editor's label filter. */
export async function listProjectKeyTags(organizationId: string, projectId: string) {
  const rows = await db
    .selectDistinct({ tag: sql<string>`unnest(${schema.projectTranslationKeys.tags})` })
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.organizationId, organizationId),
        eq(schema.projectTranslationKeys.projectId, projectId),
      ),
    )
    .orderBy(sql`1`)
    .limit(maxListedTags);
  return rows.map((row) => row.tag);
}

/**
 * How many visible strings a key job holds, null for other jobs, as go-svc's job reads return
 * it. Hidden strings stay in the job but are left out, as in its editor view and progress.
 */
export const keyJobKeyCountSql = sql<
  number | null
>`case when ${schema.translationJobDetails.type} = 'keys'
  then (select count(*)::int from ${schema.translationJobKeys}
    join ${schema.projectTranslationKeys}
      on ${schema.projectTranslationKeys.id} = ${schema.translationJobKeys.translationKeyId}
      and ${schema.projectTranslationKeys.isHidden} = false
    where ${schema.translationJobKeys.jobId} = ${schema.jobs.id}) end`;
