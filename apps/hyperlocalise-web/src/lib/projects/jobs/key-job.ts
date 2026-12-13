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
import {
  and,
  arrayContains,
  count,
  eq,
  inArray,
  isNotNull,
  sql,
  TransactionRollbackError,
  type SQL,
} from "drizzle-orm";

import {
  maxKeyJobStrings,
  type KeyJobNeeding,
  type KeysTranslationJobInput,
} from "@/api/routes/project/job.schema";
import { db, schema, type DatabaseTransaction } from "@/lib/database/client";
import { updateJobs } from "@/lib/job-change-events/job-writes";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import {
  DEFAULT_PROJECT_BRANCH_NAME,
  resolvedProjectBranchName,
} from "@/lib/projects/branches/project-branch-name";
import { startTaskAnalysis } from "@/lib/reporting/task-analysis-start";

import { taskStepOfJob } from "./person-task";
import {
  refuseTaskSharingStrings,
  StringsInActiveTaskFailure,
  type StringsInActiveTaskError,
} from "./task-overlap";

export type KeyJobSelectionError = {
  code: "no_strings_matched" | "too_many_strings" | "mixed_branches";
};

/** Thrown inside a create transaction so the job is rolled back with its keys. */
export class KeyJobSelectionFailure extends Error {
  constructor(readonly selectionError: KeyJobSelectionError) {
    super(selectionError.code);
  }
}

export const keyJobSelectionMessages: Record<KeyJobSelectionError["code"], string> = {
  no_strings_matched: "No visible strings in the project's files match the selection",
  too_many_strings: `A key job holds at most ${maxKeyJobStrings.toLocaleString("en-US")} strings`,
  mixed_branches: "A key job holds strings from one branch only",
};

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

/** The branch a key job's strings are on, from its stored input; the default branch if none. */
export function keyJobBranch(inputPayload: unknown) {
  const branch =
    typeof inputPayload === "object" && inputPayload !== null && "branch" in inputPayload
      ? (inputPayload as { branch?: unknown }).branch
      : null;
  return resolvedProjectBranchName(typeof branch === "string" ? branch : null);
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
    selection: Pick<
      KeysTranslationJobInput,
      "stringIds" | "keys" | "tags" | "sourceFileIds" | "needing" | "branch" | "targetLocales"
    >;
  },
): Promise<Result<number, KeyJobSelectionError>> {
  const keys = schema.projectTranslationKeys;
  const { stringIds, keys: keyNames, tags, sourceFileIds, needing } = input.selection;
  const askedBranch = input.selection.branch
    ? resolvedProjectBranchName(input.selection.branch)
    : null;
  // Picked string ids already name their branch. Picked files share a blob across version
  // branches, so match the asked branch (default: main), same as keys and tags.
  const branchFilter = askedBranch ?? (stringIds ? null : DEFAULT_PROJECT_BRANCH_NAME);
  const rows = await tx
    .select({ id: keys.id, branchName: keys.branchName })
    .from(keys)
    .where(
      and(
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
        sourceFileIds && needing
          ? stringNeedsWorkIn(input.selection.targetLocales, needing)
          : undefined,
      ),
    )
    .limit(maxKeyJobStrings + 1);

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
 * The branch an open key job's strings are on: the branch it records, or for a job made before
 * key jobs recorded one, the branch of the strings it already holds.
 */
async function keyJobStringsBranch(tx: DatabaseTransaction, jobId: string, inputPayload: unknown) {
  const recorded = keyJobBranch(inputPayload);
  if (recorded !== DEFAULT_PROJECT_BRANCH_NAME) {
    return recorded;
  }
  const [held] = await tx
    .select({ branchName: schema.projectTranslationKeys.branchName })
    .from(schema.translationJobKeys)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslationKeys.id, schema.translationJobKeys.translationKeyId),
    )
    .where(eq(schema.translationJobKeys.jobId, jobId))
    .limit(1);
  return held?.branchName ?? DEFAULT_PROJECT_BRANCH_NAME;
}

export type AddKeyJobStringsError =
  | KeyJobSelectionError
  | { code: "job_not_found" | "not_key_job" | "job_not_open" }
  | StringsInActiveTaskError;

/**
 * Adds visible strings in the files of the job's project to an open key job, returning how
 * many were new.
 * The job row is locked so concurrent adds count the limit correctly.
 */
export async function addKeyJobStrings(input: {
  organizationId: string;
  projectId: string;
  jobId: string;
  stringIds: string[];
  accessWhere: SQL | undefined;
}): Promise<Result<number, AddKeyJobStringsError>> {
  return db
    .transaction(async (tx): Promise<Result<number, AddKeyJobStringsError>> => {
      const [job] = await tx
        .select({
          status: schema.jobs.status,
          kind: schema.jobs.kind,
          assigneeType: schema.jobs.assigneeType,
          type: schema.translationJobDetails.type,
          inputPayload: schema.jobs.inputPayload,
        })
        .from(schema.jobs)
        .leftJoin(
          schema.translationJobDetails,
          eq(schema.translationJobDetails.jobId, schema.jobs.id),
        )
        .where(
          and(
            eq(schema.jobs.id, input.jobId),
            eq(schema.jobs.organizationId, input.organizationId),
            eq(schema.jobs.projectId, input.projectId),
            input.accessWhere,
          ),
        )
        .for("update", { of: schema.jobs })
        .limit(1);

      if (!job) {
        return err({ code: "job_not_found" });
      }
      if (job.type !== "keys") {
        return err({ code: "not_key_job" });
      }
      if (job.status !== "waiting_for_review") {
        return err({ code: "job_not_open" });
      }

      const keys = schema.projectTranslationKeys;
      const visible = await tx
        .select({ id: keys.id })
        .from(keys)
        .where(
          and(
            eq(keys.organizationId, input.organizationId),
            eq(keys.projectId, input.projectId),
            eq(keys.isHidden, false),
            isNotNull(keys.repositorySourceFileId),
            // Only strings of the branch the job is on.
            eq(keys.branchName, await keyJobStringsBranch(tx, input.jobId, job.inputPayload)),
            inArray(keys.id, input.stringIds),
          ),
        );
      if (visible.length === 0) {
        return err({ code: "no_strings_matched" });
      }

      const added = await tx
        .insert(schema.translationJobKeys)
        .values(visible.map((row) => ({ jobId: input.jobId, translationKeyId: row.id })))
        .onConflictDoNothing()
        .returning({ id: schema.translationJobKeys.translationKeyId });
      const [{ total } = { total: 0 }] = await tx
        .select({ total: count() })
        .from(schema.translationJobKeys)
        .where(eq(schema.translationJobKeys.jobId, input.jobId));
      if (total > maxKeyJobStrings) {
        tx.rollback();
      }
      // A task for people may not take strings another unfinished task of its step and language
      // holds (`task-overlap.ts`).
      if (taskStepOfJob(job) !== null) {
        await refuseTaskSharingStrings(tx, {
          organizationId: input.organizationId,
          projectId: input.projectId,
          jobId: input.jobId,
        });
      }
      await updateJobs(tx, {
        set: { updatedAt: new Date() },
        where: eq(schema.jobs.id, input.jobId),
      });
      return ok(added.length);
    })
    .catch((error: unknown) => {
      // Rolled back above when the add would pass the string limit.
      if (error instanceof TransactionRollbackError) {
        return err<number, AddKeyJobStringsError>({ code: "too_many_strings" });
      }
      if (error instanceof StringsInActiveTaskFailure) {
        return err<number, AddKeyJobStringsError>(error.toError());
      }
      throw error;
    });
}

/**
 * Records the strings of an open task made of chosen strings for Reports again, after strings
 * were added, so its Report tab counts them too. Strings already recorded are not recorded twice.
 * Never throws, like the analysis started when the task was created.
 */
export async function restartKeyJobTaskAnalysis(input: {
  organizationId: string;
  projectId: string;
  jobId: string;
}) {
  const [job] = await db
    .select({ inputPayload: schema.jobs.inputPayload })
    .from(schema.jobs)
    .where(
      and(eq(schema.jobs.id, input.jobId), eq(schema.jobs.organizationId, input.organizationId)),
    )
    .limit(1);
  const payload = job?.inputPayload as { sourceLocale?: unknown; targetLocales?: unknown } | null;
  if (typeof payload?.sourceLocale !== "string" || !Array.isArray(payload.targetLocales)) return;
  await startTaskAnalysis({
    ...input,
    step: "review",
    sourceLocale: payload.sourceLocale,
    targetLocales: payload.targetLocales.filter(
      (locale): locale is string => typeof locale === "string",
    ),
    repositorySourceFileId: null,
  });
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
