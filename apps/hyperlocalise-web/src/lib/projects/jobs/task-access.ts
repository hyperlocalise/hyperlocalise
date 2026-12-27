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
import { and, asc, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { canAccessProject, resolveCallerProjectAccessLevel } from "@/api/auth/team-access";
import { isInVendorTeam } from "@/api/auth/vendor-access";
import type { ApiAuthContext } from "@/api/auth/workos";
import { db, schema, type DatabaseClient } from "@/lib/database/client";

import {
  grantScopeAllowsLocale,
  type ProjectGrantScope,
} from "@/lib/projects/access/project-grant-policy";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";

import { openFileTaskWhere } from "./open-file-task";
import { POST_EDIT_WORKFLOW_TASK_STEP } from "./person-task";

/**
 * Access through a task: the owner of a translate, post-edit or proofread task on a file reaches that task
 * whatever team its project is in. It is the only access a vendor has (`vendor-access.ts`), and
 * it also lets any other member open a task they were given outside their teams.
 *
 * An open task gives its page, the editor for its file and languages, and Mark done. A task
 * still waiting for an earlier job gives its page only. A finished task, or one given to
 * someone else, gives nothing.
 *
 * The Go service keeps the same rule in apps/go-svc/vendor-access.go. Keep them in step.
 */
function ownedFileTaskWhere(input: {
  organizationId: string;
  userId: string;
  /** Also match a task that has not opened yet. */
  includeWaiting?: boolean;
}): SQL {
  return and(openFileTaskWhere(input), eq(schema.jobs.ownerUserId, input.userId))!;
}

export type OwnedFileTask = {
  jobId: string;
  projectId: string;
  status: string;
  sourceFileId: string;
  targetLocales: string[];
  /** A proofread task may approve and reject; a translate or post-edit task may only edit. */
  step: "translate" | "edit" | "proofread";
};

function readTargetLocales(inputPayload: unknown): string[] {
  if (!inputPayload || typeof inputPayload !== "object" || Array.isArray(inputPayload)) {
    return [];
  }
  const locales = (inputPayload as Record<string, unknown>).targetLocales;
  return Array.isArray(locales)
    ? locales.filter((locale): locale is string => typeof locale === "string")
    : [];
}

function readTaskStep(inputPayload: unknown): OwnedFileTask["step"] {
  const metadata =
    inputPayload && typeof inputPayload === "object" && !Array.isArray(inputPayload)
      ? (inputPayload as Record<string, unknown>).metadata
      : null;
  const step =
    metadata && typeof metadata === "object" && !Array.isArray(metadata)
      ? (metadata as Record<string, unknown>).workflowTaskStep
      : null;
  if (step === "translate") {
    return "translate";
  }
  return step === POST_EDIT_WORKFLOW_TASK_STEP ? "edit" : "proofread";
}

/** The person's own task with this id, or null when it is not theirs, finished or not a task. */
export async function findOwnedFileTask(input: {
  organizationId: string;
  userId: string;
  jobId: string;
  includeWaiting?: boolean;
  database?: DatabaseClient;
}): Promise<OwnedFileTask | null> {
  const [job] = await (input.database ?? db)
    .select({
      id: schema.jobs.id,
      projectId: schema.jobs.projectId,
      status: schema.jobs.status,
      inputPayload: schema.jobs.inputPayload,
    })
    .from(schema.jobs)
    .where(and(eq(schema.jobs.id, input.jobId), ownedFileTaskWhere(input)))
    .limit(1);
  if (!job?.projectId) {
    return null;
  }
  const sourceFileId = (job.inputPayload as Record<string, unknown> | null)?.sourceFileId;
  if (typeof sourceFileId !== "string" || sourceFileId.length === 0) {
    return null;
  }
  return {
    jobId: job.id,
    projectId: job.projectId,
    status: job.status,
    sourceFileId,
    targetLocales: readTargetLocales(job.inputPayload),
    step: readTaskStep(job.inputPayload),
  };
}

/**
 * The open tasks on files that cover any of the strings in any of the languages, oldest first: one
 * row for each task, string and language.
 */
export async function listOpenFileTasksOfStrings(input: {
  organizationId: string;
  projectId: string;
  translationKeyIds: string[];
  /** Any language when it is left out. */
  targetLocales?: string[];
  /** Only this person's tasks. */
  userId?: string;
  database?: DatabaseClient;
}): Promise<
  Array<{ id: string; ownerUserId: string | null; translationKeyId: string; targetLocale: string }>
> {
  return (input.database ?? db)
    .select({
      id: schema.jobs.id,
      ownerUserId: schema.jobs.ownerUserId,
      translationKeyId: schema.projectTranslationKeys.id,
      targetLocale: sql<string>`task_locale.locale`,
    })
    .from(schema.jobs)
    .innerJoin(schema.translationJobDetails, eq(schema.translationJobDetails.jobId, schema.jobs.id))
    .innerJoin(
      schema.repositorySourceFileVersions,
      and(
        eq(schema.repositorySourceFileVersions.id, taskFileVersionIdSql()),
        eq(schema.repositorySourceFileVersions.organizationId, schema.jobs.organizationId),
        eq(schema.repositorySourceFileVersions.projectId, schema.jobs.projectId),
      ),
    )
    .innerJoin(
      schema.projectTranslationKeys,
      eq(
        schema.projectTranslationKeys.repositorySourceFileId,
        schema.repositorySourceFileVersions.repositorySourceFileId,
      ),
    )
    .innerJoin(
      sql`lateral (
        select btrim(value) as locale, min(nth) as nth
        from jsonb_array_elements_text(coalesce(${schema.jobs.inputPayload}->'targetLocales', '[]'::jsonb))
          with ordinality listed(value, nth)
        group by btrim(value)
      ) task_locale`,
      input.targetLocales
        ? sql`task_locale.locale = any(${sql.param(input.targetLocales)}::text[])`
        : sql`true`,
    )
    .where(
      and(
        eq(schema.jobs.projectId, input.projectId),
        input.userId === undefined
          ? openFileTaskWhere(input)
          : ownedFileTaskWhere({ ...input, userId: input.userId }),
        sql`${schema.projectTranslationKeys.id} = any(${sql.param(input.translationKeyIds)}::uuid[])`,
      ),
    )
    .orderBy(asc(schema.jobs.createdAt), asc(schema.jobs.id), sql`task_locale.nth`);
}

/**
 * The person's open task on a file through which they open the string in the language, and that
 * language, or null. Without a language, it is the first one of their oldest such task.
 * The Go service keeps the same rule in `OwnedFileTaskOfKeySQL`
 * (internal/taskaudience/taskaudience.go). Keep them in step.
 */
export async function findOwnedFileTaskOfString(input: {
  organizationId: string;
  projectId: string;
  userId: string;
  translationKeyId: string;
  targetLocale: string | null;
  database?: DatabaseClient;
}): Promise<{ id: string; targetLocale: string } | null> {
  const [task] = await listOpenFileTasksOfStrings({
    ...input,
    translationKeyIds: [input.translationKeyId],
    targetLocales: input.targetLocale === null ? undefined : [input.targetLocale],
  });
  return task ?? null;
}

/**
 * One file a person reaches through open tasks they own, with the languages those tasks cover.
 * A task is on one file on one branch: the file of the upload the task was made for.
 */
export type OwnedTaskFile = {
  repositorySourceFileId: string;
  sourcePath: string;
  branchName: string;
  /** Every upload of that file, since the editor always works on the file's latest one. */
  storedFileIds: string[];
  targetLocales: string[];
};

/**
 * How a person may use a project on a route opened to task owners: through its team, as before,
 * or only through open tasks they own there, which limits them to those tasks' files and
 * languages. Null when neither holds. A vendor is never given the team rule.
 */
export type TaskRouteProjectAccess =
  | {
      kind: "team";
      /** Set when they reach the project only through grants: their languages. */
      grantScope?: ProjectGrantScope;
      /**
       * With `grantScope`: the open tasks they own in the project. A grant adds access and
       * never takes a task away, so what the grants do not reach, their tasks still do.
       */
      taskFiles?: OwnedTaskFile[];
    }
  | { kind: "task"; files: OwnedTaskFile[] };

/** Whether team-kind access reaches the language: all of them, unless held to grants. */
function teamAccessCoversLocale(
  access: { grantScope?: ProjectGrantScope },
  locale: string | undefined,
): boolean {
  return (
    !access.grantScope ||
    locale === undefined ||
    grantScopeAllowsLocale(access.grantScope, "read", locale)
  );
}

/**
 * The upload a task names its file by: the one it was made for or, for a task saved without it,
 * an upload of its stored file on the task's own branch. Every upload of one file names the same
 * file, and the editor opens its latest. Keep in step with `taskFileJoinSQL` in
 * apps/go-svc/vendor-access.go.
 */
export function taskFileVersionIdSql(): SQL {
  return sql`coalesce(${schema.translationJobDetails.sourceFileVersionId}, (
    select fv.id
    from ${schema.repositorySourceFileVersions} fv
    join ${schema.repositorySourceFiles} ff on ff.id = fv.repository_source_file_id
    where fv.organization_id = ${schema.jobs.organizationId}
      and fv.project_id = ${schema.jobs.projectId}
      and fv.stored_file_id = ${schema.jobs.inputPayload}->>'sourceFileId'
      and ff.branch_name = coalesce(nullif(${schema.jobs.inputPayload}->>'branch', ''), ${DEFAULT_PROJECT_BRANCH_NAME})
    order by fv.created_at desc, fv.id desc
    limit 1
  ))`;
}

export async function resolveTaskRouteProjectAccess(
  auth: ApiAuthContext,
  projectId: string,
): Promise<TaskRouteProjectAccess | null> {
  if (!isInVendorTeam(auth)) {
    if (await canAccessProject(auth, projectId)) {
      return { kind: "team" };
    }
    // Every route here reads (the editor's lookups and downloads), so project access grants
    // count, held to the grants' languages, and to the person's own open tasks beyond them.
    if (await canAccessProject(auth, projectId, { includeGrants: true })) {
      const level = await resolveCallerProjectAccessLevel(auth, projectId);
      if (level.kind !== "grant") {
        return { kind: "team" };
      }
      const taskFiles = await loadOwnedTaskFiles(auth, projectId);
      return {
        kind: "team",
        grantScope: level.scope,
        ...(taskFiles.length > 0 ? { taskFiles } : {}),
      };
    }
  }

  const files = await loadOwnedTaskFiles(auth, projectId);
  return files.length > 0 ? { kind: "task", files } : null;
}

/** The files, and their languages, of the open tasks the person owns in the project. */
export async function loadOwnedTaskFiles(
  auth: ApiAuthContext,
  projectId: string,
): Promise<OwnedTaskFile[]> {
  // The upload a task was made for names its file and branch. The stored file alone does not:
  // creating or merging a branch copies an upload, so one stored file can sit on several
  // branches. Keep in step with `taskFileJoinSQL` in apps/go-svc/vendor-access.go.
  const taskVersion = alias(schema.repositorySourceFileVersions, "task_version");
  const tasks = await db
    .select({
      inputPayload: schema.jobs.inputPayload,
      repositorySourceFileId: schema.repositorySourceFiles.id,
      sourcePath: schema.repositorySourceFiles.sourcePath,
      branchName: schema.repositorySourceFiles.branchName,
    })
    .from(schema.jobs)
    .innerJoin(schema.translationJobDetails, eq(schema.translationJobDetails.jobId, schema.jobs.id))
    .innerJoin(
      taskVersion,
      and(
        eq(taskVersion.id, taskFileVersionIdSql()),
        eq(taskVersion.organizationId, schema.jobs.organizationId),
        eq(taskVersion.projectId, schema.jobs.projectId),
      ),
    )
    .innerJoin(
      schema.repositorySourceFiles,
      eq(schema.repositorySourceFiles.id, taskVersion.repositorySourceFileId),
    )
    .where(
      and(
        eq(schema.jobs.projectId, projectId),
        ownedFileTaskWhere({
          organizationId: auth.organization.localOrganizationId,
          userId: auth.user.localUserId,
        }),
      ),
    );
  if (tasks.length === 0) {
    return [];
  }

  const fileIds = [...new Set(tasks.map((task) => task.repositorySourceFileId))];
  const uploads = await db
    .select({
      repositorySourceFileId: schema.repositorySourceFileVersions.repositorySourceFileId,
      storedFileId: schema.repositorySourceFileVersions.storedFileId,
    })
    .from(schema.repositorySourceFileVersions)
    .where(inArray(schema.repositorySourceFileVersions.repositorySourceFileId, fileIds));

  const files = new Map<string, OwnedTaskFile>();
  for (const task of tasks) {
    const file = files.get(task.repositorySourceFileId) ?? {
      repositorySourceFileId: task.repositorySourceFileId,
      sourcePath: task.sourcePath,
      branchName: task.branchName,
      storedFileIds: uploads
        .filter((upload) => upload.repositorySourceFileId === task.repositorySourceFileId)
        .map((upload) => upload.storedFileId),
      targetLocales: [],
    };
    file.targetLocales = [
      ...new Set([...file.targetLocales, ...readTargetLocales(task.inputPayload)]),
    ];
    files.set(task.repositorySourceFileId, file);
  }
  return [...files.values()];
}

/**
 * Whether the access covers the file and, when given, the language. A file is named either by
 * one of its uploads (`sourceFileId`) or by its path. A path names a file on the default
 * branch only, because the routes that take a path serve that branch and no other.
 */
export function taskRouteAccessCovers(
  access: TaskRouteProjectAccess,
  target: { sourcePath?: string; sourceFileId?: string; locale?: string },
): boolean {
  if (access.kind === "team") {
    if (teamAccessCoversLocale(access, target.locale)) return true;
    return access.taskFiles !== undefined && taskFilesCover(access.taskFiles, target);
  }
  return taskFilesCover(access.files, target);
}

/**
 * Whether the person reaches the language only through their own tasks: they are here through
 * a task, or their grants do not reach it. Such a person gets what a task gives and no more.
 */
export function taskRouteAccessIsTaskScoped(
  access: TaskRouteProjectAccess,
  locale: string | undefined,
): boolean {
  return access.kind === "task" || !teamAccessCoversLocale(access, locale);
}

function taskFilesCover(
  files: OwnedTaskFile[],
  target: { sourcePath?: string; sourceFileId?: string; locale?: string },
): boolean {
  return files.some(
    (file) =>
      (target.sourcePath === undefined ||
        (file.sourcePath === target.sourcePath &&
          file.branchName === DEFAULT_PROJECT_BRANCH_NAME)) &&
      (target.sourceFileId === undefined || file.storedFileIds.includes(target.sourceFileId)) &&
      (target.locale === undefined || file.targetLocales.includes(target.locale)),
  );
}

/**
 * Whether the text is the source text of a string in one of the files the access covers for
 * the language. Used to keep memory and glossary lookup to the strings of a task, so it cannot
 * be used to browse.
 */
export async function taskRouteAccessHasSourceText(
  access: TaskRouteProjectAccess,
  input: { organizationId: string; projectId: string; sourceText: string; locale: string },
): Promise<boolean> {
  let taskFiles: OwnedTaskFile[];
  if (access.kind === "team") {
    if (teamAccessCoversLocale(access, input.locale)) return true;
    taskFiles = access.taskFiles ?? [];
  } else {
    taskFiles = access.files;
  }
  const fileIds = taskFiles
    .filter((file) => file.targetLocales.includes(input.locale))
    .map((file) => file.repositorySourceFileId);
  if (fileIds.length === 0) {
    return false;
  }
  const [key] = await db
    .select({ id: schema.projectTranslationKeys.id })
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.organizationId, input.organizationId),
        eq(schema.projectTranslationKeys.projectId, input.projectId),
        inArray(schema.projectTranslationKeys.repositorySourceFileId, fileIds),
        // The editor sends a string's text as it is stored; the same text with the white space
        // at its ends removed (line breaks and tabs included) is taken too.
        or(
          eq(schema.projectTranslationKeys.sourceText, input.sourceText),
          sql`regexp_replace(${schema.projectTranslationKeys.sourceText}, ${"^\\s+|\\s+$"}, '', 'g') = ${input.sourceText.trim()}`,
        ),
      ),
    )
    .limit(1);
  return Boolean(key);
}

/** The longest passage someone may send the AI through a task, in characters. */
export const TASK_PASSAGE_MAX_LENGTH = 20_000;

/** How many of the task's strings inside one passage get a memory and glossary lookup. */
const TASK_PASSAGE_STRING_LIMIT = 20;

/**
 * What the AI may do with a text sent for a file:
 *
 * - `string`: the text may be looked up in memory and glossaries as it is.
 * - `passage`: the text is part of a document of the person's open task, such as a selected
 *   sentence of the translation. It may be edited, but only `sourceTexts`, the task's strings
 *   found inside it, may be looked up: anything else would let the person browse.
 * - `too_long`: a passage over {@link TASK_PASSAGE_MAX_LENGTH}.
 *
 * Null when the access does not cover the file or the language.
 */
export type TaskRouteAiText =
  | { kind: "string" }
  | { kind: "passage"; sourceTexts: string[] }
  | { kind: "too_long" };

export async function resolveTaskRouteAiText(
  access: TaskRouteProjectAccess,
  input: {
    organizationId: string;
    projectId: string;
    sourcePath: string;
    text: string;
    locale: string;
  },
): Promise<TaskRouteAiText | null> {
  if (await taskRouteAccessHasSourceText(access, { ...input, sourceText: input.text })) {
    return { kind: "string" };
  }
  const taskFiles = access.kind === "team" ? (access.taskFiles ?? []) : access.files;
  // On any branch: the editor names a file by its path alone, and nothing of the file is read
  // for the person that their task does not give them.
  const fileIds = taskFiles
    .filter(
      (file) => file.sourcePath === input.sourcePath && file.targetLocales.includes(input.locale),
    )
    .map((file) => file.repositorySourceFileId);
  if (fileIds.length === 0) {
    return null;
  }
  if (input.text.length > TASK_PASSAGE_MAX_LENGTH) {
    return { kind: "too_long" };
  }
  const trimmedSource = sql`regexp_replace(${schema.projectTranslationKeys.sourceText}, ${"^\\s+|\\s+$"}, '', 'g')`;
  const keys = await db
    .selectDistinct({ sourceText: schema.projectTranslationKeys.sourceText })
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.organizationId, input.organizationId),
        eq(schema.projectTranslationKeys.projectId, input.projectId),
        inArray(schema.projectTranslationKeys.repositorySourceFileId, fileIds),
        sql`${trimmedSource} <> ''`,
        sql`strpos(${input.text}, ${trimmedSource}) > 0`,
      ),
    )
    .limit(TASK_PASSAGE_STRING_LIMIT);
  return { kind: "passage", sourceTexts: keys.map((key) => key.sourceText) };
}
