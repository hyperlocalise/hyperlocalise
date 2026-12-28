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
import { and, arrayContains, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

import { db, schema } from "@/lib/database/client";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import {
  DEFAULT_PROJECT_BRANCH_NAME,
  resolvedProjectBranchName,
} from "@/lib/projects/branches/project-branch-name";

import { sourcePathMatches } from "../dispatch/source-path-filter";
import type { VisualWorkScope } from "../schema/types";
import { resolveVisualWorkflowTemplate } from "./expressions";
import { localeCovered } from "./locale-covered";
import { parseWorkflowList } from "./parse-workflow-list";

export type ResolvedWorkFile = {
  /** The stored file id, as steps and jobs take it. */
  sourceFileId: string;
  repositorySourceFileId: string;
  path: string;
  name: string;
};

/** What one file contributes to the work: its chosen strings and their source words. */
export type ResolvedWorkFileStrings = {
  strings: number;
  words: number;
  /** The chosen strings of this file; null when the work is on whole files. */
  stringIds: string[] | null;
};

export type ResolvedWork = {
  projectId: string;
  branch: string;
  sourceLocale: string;
  files: ResolvedWorkFile[];
  languages: string[];
  /** null = whole files (no string narrowing); otherwise the chosen project_translation_keys ids. */
  stringIds: string[] | null;
  /**
   * `strings` counts each string once, whatever the number of languages, and `words` is the
   * source words of those strings.
   */
  counts: { files: number; languages: number; strings: number; words: number };
  /**
   * The same strings by project file (`repositorySourceFileId`), for dividing the work into
   * jobs. A file with no visible string that matches is left out.
   */
  byFile: Record<string, ResolvedWorkFileStrings>;
};

export type ResolveWorkScopeError = {
  code:
    | "project_not_found"
    | "scope_step_has_no_work"
    | "language_group_not_found"
    | "scope_value_missing";
  message: string;
};

export type ResolveWorkScopeInput = {
  organizationId: string;
  projectId: string;
  scope: VisualWorkScope;
  /** The run's trigger payload: `files`, `batch`, or the older single `sourceFileId`. */
  trigger?: Record<string, unknown>;
  /** The outputs of the steps that ran before this one, by node id. */
  nodes?: Record<string, Record<string, unknown>>;
  /**
   * Count the chosen strings without listing them, for the editor's count: the result's
   * `stringIds` and each file's `stringIds` are then empty lists.
   */
  countOnly?: boolean;
};

/** Ids are sent as one array parameter, so a long list never reaches the parameter limit. */
function inTextArray(column: AnyPgColumn, values: readonly string[]): SQL {
  return sql`${column} = any(${sql.param([...values])}::text[])`;
}

function inUuidArray(column: AnyPgColumn, values: readonly string[]): SQL {
  return sql`${column} = any(${sql.param([...values])}::uuid[])`;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function fileName(path: string): string {
  return path.split("/").findLast((segment) => segment.length > 0) ?? path;
}

/** The files a trigger payload or an earlier step's `work` lists, by stored file id. */
function readListedFileIds(files: unknown): string[] {
  if (!Array.isArray(files)) return [];
  return [
    ...new Set(files.flatMap((file) => (isRecord(file) ? [readString(file.sourceFileId)] : []))),
  ].filter(Boolean);
}

function triggerFileIds(trigger: Record<string, unknown>): string[] {
  const listed = readListedFileIds(trigger.files);
  if (listed.length > 0) return listed;
  // A run started before triggers listed their files names one file.
  const single = readString(trigger.sourceFileId);
  return single ? [single] : [];
}

function triggerBranch(trigger: Record<string, unknown>): string {
  const batchBranch = isRecord(trigger.batch) ? readString(trigger.batch.branch) : "";
  return resolvedProjectBranchName(batchBranch || readString(trigger.branchName));
}

/**
 * The project files that stored files are versions of on one branch, in the order the ids were
 * given. A stored file with no version on the branch is not a file of the project and is left
 * out; two ids of the same project file count once.
 */
async function filesOfStoredFiles(
  input: { organizationId: string; projectId: string },
  storedFileIds: readonly string[],
  branch: string,
): Promise<ResolvedWorkFile[]> {
  if (storedFileIds.length === 0) return [];
  const versions = schema.repositorySourceFileVersions;
  const files = schema.repositorySourceFiles;
  const rows = await db
    .selectDistinct({
      sourceFileId: versions.storedFileId,
      repositorySourceFileId: versions.repositorySourceFileId,
      path: files.sourcePath,
    })
    .from(versions)
    .innerJoin(files, eq(files.id, versions.repositorySourceFileId))
    .where(
      and(
        eq(versions.organizationId, input.organizationId),
        eq(versions.projectId, input.projectId),
        eq(files.branchName, branch),
        inTextArray(versions.storedFileId, storedFileIds),
      ),
    );
  const byStoredFile = new Map(rows.map((row) => [row.sourceFileId, row]));
  const seen = new Set<string>();
  const resolved: ResolvedWorkFile[] = [];
  for (const id of storedFileIds) {
    const row = byStoredFile.get(id);
    if (!row || seen.has(row.repositorySourceFileId)) continue;
    seen.add(row.repositorySourceFileId);
    resolved.push({ ...row, name: fileName(row.path) });
  }
  return resolved;
}

/** Every file of the project on a branch, each with its latest upload, ordered by path. */
async function filesOfBranch(
  input: { organizationId: string; projectId: string },
  branch: string,
): Promise<ResolvedWorkFile[]> {
  const versions = schema.repositorySourceFileVersions;
  const files = schema.repositorySourceFiles;
  const rows = await db
    .selectDistinctOn([versions.repositorySourceFileId], {
      sourceFileId: versions.storedFileId,
      repositorySourceFileId: versions.repositorySourceFileId,
      path: files.sourcePath,
    })
    .from(versions)
    .innerJoin(files, eq(files.id, versions.repositorySourceFileId))
    .where(
      and(
        eq(versions.organizationId, input.organizationId),
        eq(versions.projectId, input.projectId),
        eq(files.branchName, branch),
      ),
    )
    .orderBy(versions.repositorySourceFileId, desc(versions.createdAt), desc(versions.id));
  return rows
    .map((row) => ({ ...row, name: fileName(row.path) }))
    .toSorted((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
}

function resolveTemplate(
  template: string,
  input: ResolveWorkScopeInput,
): Result<string, ResolveWorkScopeError> {
  try {
    return ok(
      resolveVisualWorkflowTemplate(template, {
        trigger: input.trigger ?? {},
        nodes: input.nodes ?? {},
      }),
    );
  } catch {
    return err({
      code: "scope_value_missing",
      message: "A value this step reads for its files or languages was not given by the run.",
    });
  }
}

async function resolveFiles(
  input: ResolveWorkScopeInput,
): Promise<Result<{ branch: string; files: ResolvedWorkFile[] }, ResolveWorkScopeError>> {
  const filesScope = input.scope.files;
  switch (filesScope.mode) {
    case "trigger": {
      const trigger = input.trigger ?? {};
      const branch = triggerBranch(trigger);
      return ok({
        branch,
        files: await filesOfStoredFiles(input, triggerFileIds(trigger), branch),
      });
    }
    case "step": {
      const work = input.nodes?.[filesScope.nodeId]?.work;
      if (!isRecord(work) || !Array.isArray(work.files)) {
        return err({
          code: "scope_step_has_no_work",
          message: "The earlier step this step takes its files from did not report any work.",
        });
      }
      const branch = resolvedProjectBranchName(readString(work.branch));
      return ok({
        branch,
        files: await filesOfStoredFiles(input, readListedFileIds(work.files), branch),
      });
    }
    case "patterns": {
      const patterns = filesScope.patterns.filter((pattern) => pattern.trim());
      // No pattern chooses no file: `sourcePathMatches` alone would take every file.
      if (patterns.length === 0) return ok({ branch: DEFAULT_PROJECT_BRANCH_NAME, files: [] });
      const all = await filesOfBranch(input, DEFAULT_PROJECT_BRANCH_NAME);
      return ok({
        branch: DEFAULT_PROJECT_BRANCH_NAME,
        files: all.filter((file) =>
          sourcePathMatches(file.path, { syntax: filesScope.syntax, patterns }),
        ),
      });
    }
    case "picked":
      return ok({
        branch: DEFAULT_PROJECT_BRANCH_NAME,
        files: await filesOfStoredFiles(
          input,
          [...new Set(filesScope.sourceFileIds)],
          DEFAULT_PROJECT_BRANCH_NAME,
        ),
      });
    case "project":
      return ok({
        branch: DEFAULT_PROJECT_BRANCH_NAME,
        files: await filesOfBranch(input, DEFAULT_PROJECT_BRANCH_NAME),
      });
    case "value": {
      const value = resolveTemplate(filesScope.template, input);
      if (!value.ok) return value;
      return ok({
        branch: DEFAULT_PROJECT_BRANCH_NAME,
        files: await filesOfStoredFiles(
          input,
          parseWorkflowList(value.value),
          DEFAULT_PROJECT_BRANCH_NAME,
        ),
      });
    }
  }
}

async function loadLanguageGroup(organizationId: string, groupId: string) {
  if (!UUID_PATTERN.test(groupId)) return null;
  const [group] = await db
    .select({ locales: schema.workspaceLanguageGroups.locales })
    .from(schema.workspaceLanguageGroups)
    .where(
      and(
        eq(schema.workspaceLanguageGroups.organizationId, organizationId),
        eq(schema.workspaceLanguageGroups.id, groupId),
      ),
    )
    .limit(1);
  return group ?? null;
}

/**
 * The project's target languages the scope keeps, in the project's order. A scope never adds a
 * language the project does not have, and a language alone ("fr") stands for its regions.
 */
async function resolveLanguages(
  input: ResolveWorkScopeInput,
  projectLocales: readonly string[],
): Promise<Result<string[], ResolveWorkScopeError>> {
  const languages = input.scope.languages;
  const only = (listed: readonly string[]) =>
    projectLocales.filter((locale) => localeCovered(locale, listed));
  const except = (listed: readonly string[]) =>
    projectLocales.filter((locale) => !localeCovered(locale, listed));
  switch (languages.mode) {
    case "project":
      return ok([...projectLocales]);
    case "only":
      return ok(only(languages.locales));
    case "except":
      return ok(except(languages.locales));
    case "group":
    case "except_group": {
      const group = await loadLanguageGroup(input.organizationId, languages.groupId);
      if (!group) {
        return err({
          code: "language_group_not_found",
          message: "The language group this step uses no longer exists.",
        });
      }
      return ok(languages.mode === "group" ? only(group.locales) : except(group.locales));
    }
    case "value": {
      const value = resolveTemplate(languages.template, input);
      if (!value.ok) return value;
      const listed = parseWorkflowList(value.value);
      // An empty value means every language, as an empty languages setting always has.
      return ok(listed.length > 0 ? only(listed) : [...projectLocales]);
    }
  }
}

/**
 * The file versions of the trigger's sync or upload, which `changedInBatch` compares with. The
 * payload names only the newest version of each file, but a file stored twice in one batch has
 * strings changed only by its earlier version. So a per-batch run also counts the other versions
 * of its listed files in the same claim; versions an earlier claim held had a run of their own.
 * A try against a past batch has no claim and counts every version of the batch. A per-file run
 * counts only its listed version: the file's earlier versions had runs of their own.
 */
async function triggerVersionIds(input: ResolveWorkScopeInput): Promise<string[]> {
  const trigger = input.trigger ?? {};
  const files = Array.isArray(trigger.files) ? trigger.files.filter(isRecord) : [];
  const listed = files.map((file) => readString(file.sourceFileVersionId));
  const versionIds = [...new Set(listed)].filter((id) => UUID_PATTERN.test(id));
  if (versionIds.length > 0) {
    const batch = isRecord(trigger.batch) ? trigger.batch : {};
    if (readString(batch.startRun) !== "batch") return versionIds;
    const batchId = readString(batch.id);
    const claimId = readString(batch.claimId);
    const fileIds = [
      ...new Set(files.map((file) => readString(file.repositorySourceFileId))),
    ].filter((id) => UUID_PATTERN.test(id));
    if (!batchId || fileIds.length === 0) return versionIds;
    if (claimId && !UUID_PATTERN.test(claimId)) return versionIds;
    const versions = schema.repositorySourceFileVersions;
    const rows = await db
      .select({ id: versions.id })
      .from(versions)
      .where(
        and(
          eq(versions.organizationId, input.organizationId),
          eq(versions.projectId, input.projectId),
          eq(versions.workflowRunId, batchId),
          inUuidArray(versions.repositorySourceFileId, fileIds),
          claimId ? eq(versions.automationBatchClaimId, claimId) : undefined,
        ),
      );
    return [...new Set([...versionIds, ...rows.map((row) => row.id)])];
  }
  // An older payload names only the stored file; its versions in the project stand in.
  const single = readString(trigger.sourceFileId);
  if (!single) return [];
  const rows = await db
    .select({ id: schema.repositorySourceFileVersions.id })
    .from(schema.repositorySourceFileVersions)
    .where(
      and(
        eq(schema.repositorySourceFileVersions.organizationId, input.organizationId),
        eq(schema.repositorySourceFileVersions.projectId, input.projectId),
        eq(schema.repositorySourceFileVersions.storedFileId, single),
      ),
    );
  return rows.map((row) => row.id);
}

/** Words of a string: the stored count, or until one is stored, its source text split on spaces. */
export function keyWordsSql(): SQL {
  const keys = schema.projectTranslationKeys;
  return sql`coalesce(${keys.sourceWordCount},
  case when btrim(${keys.sourceText}) = '' then 0
    else array_length(regexp_split_to_array(btrim(${keys.sourceText}), '\\s+'), 1) end)`;
}

/** Whether the scope chooses some strings of its files instead of all of them. */
export function workScopeNarrowsStrings(strings: VisualWorkScope["strings"]): boolean {
  return (
    strings.state !== "all" ||
    strings.changedInBatch === true ||
    (strings.tags ?? []).some(Boolean) ||
    (strings.keys ?? []).some(Boolean)
  );
}

/**
 * The strings of the files a scope chooses, in exactly these languages. A step that gives each
 * language its own task asks once per language with the files it already resolved.
 */
export async function resolveWorkStrings(
  input: ResolveWorkScopeInput,
  files: readonly ResolvedWorkFile[],
  languages: string[],
): Promise<Pick<ResolvedWork, "stringIds" | "byFile">> {
  const strings = input.scope.strings;
  const tags = (strings.tags ?? []).filter(Boolean);
  const keyNames = (strings.keys ?? []).filter(Boolean);
  const narrowed = workScopeNarrowsStrings(strings);
  if (files.length === 0) return { stringIds: narrowed ? [] : null, byFile: {} };

  const keys = schema.projectTranslationKeys;
  const inFiles = and(
    eq(keys.organizationId, input.organizationId),
    eq(keys.projectId, input.projectId),
    // Hidden strings are never part of a step's work, as translation jobs skip them.
    eq(keys.isHidden, false),
    inUuidArray(
      keys.repositorySourceFileId,
      files.map((file) => file.repositorySourceFileId),
    ),
  );

  if (!narrowed) {
    const rows = await db
      .select({
        repositorySourceFileId: keys.repositorySourceFileId,
        strings: sql<number>`count(*)::int`,
        words: sql<number>`coalesce(sum(${keyWordsSql()}), 0)::int`,
      })
      .from(keys)
      .where(inFiles)
      .groupBy(keys.repositorySourceFileId);
    const byFile: ResolvedWork["byFile"] = {};
    for (const row of rows) {
      if (!row.repositorySourceFileId) continue;
      byFile[row.repositorySourceFileId] = {
        strings: row.strings,
        words: row.words,
        stringIds: null,
      };
    }
    return { stringIds: null, byFile };
  }

  const versionIds = strings.changedInBatch ? await triggerVersionIds(input) : [];
  // Nothing can match: no language to be missing in, or no sync to have changed anything.
  if (
    (strings.state !== "all" && languages.length === 0) ||
    (strings.changedInBatch && versionIds.length === 0)
  ) {
    return { stringIds: [], byFile: {} };
  }
  // Loaded here so a run that resolves no scope does not load the job modules.
  const { stringNeedsWorkIn } = await import("@/lib/projects/jobs/key-job");
  const chosen = and(
    inFiles,
    strings.state === "untranslated" ? stringNeedsWorkIn(languages, "translation") : undefined,
    strings.state === "unapproved" ? stringNeedsWorkIn(languages, "approval") : undefined,
    strings.changedInBatch ? inUuidArray(keys.sourceChangedVersionId, versionIds) : undefined,
    tags.length > 0 ? arrayContains(keys.tags, tags) : undefined,
    keyNames.length > 0 ? inArray(keys.key, keyNames) : undefined,
  );

  if (input.countOnly) {
    // The editor's count needs how many, not which: counted by the database, per file.
    const counted = await db
      .select({
        repositorySourceFileId: keys.repositorySourceFileId,
        strings: sql<number>`count(*)::int`,
        words: sql<number>`coalesce(sum(${keyWordsSql()}), 0)::int`,
      })
      .from(keys)
      .where(chosen)
      .groupBy(keys.repositorySourceFileId);
    const byFile: ResolvedWork["byFile"] = {};
    for (const row of counted) {
      if (!row.repositorySourceFileId) continue;
      byFile[row.repositorySourceFileId] = {
        strings: row.strings,
        words: row.words,
        stringIds: [],
      };
    }
    return { stringIds: [], byFile };
  }

  const rows = await db
    .select({
      id: keys.id,
      repositorySourceFileId: keys.repositorySourceFileId,
      words: sql<number>`(${keyWordsSql()})::int`,
    })
    .from(keys)
    .where(chosen)
    .orderBy(keys.repositorySourceFileId, keys.key);

  const byFile: ResolvedWork["byFile"] = {};
  for (const row of rows) {
    if (!row.repositorySourceFileId) continue;
    const entry = (byFile[row.repositorySourceFileId] ??= { strings: 0, words: 0, stringIds: [] });
    entry.strings += 1;
    entry.words += row.words;
    entry.stringIds!.push(row.id);
  }
  return { stringIds: rows.map((row) => row.id), byFile };
}

/**
 * Works out what a step's scope covers right now: the files, the languages, and the strings of
 * those files. It only reads. The live run, the editor's count and tests all call this one
 * function, so a step never works on something the editor did not show.
 *
 * - Files are project files (`repository_source_files`) on one branch: the trigger's branch for
 *   the trigger's files, an earlier step's branch for its files, the default branch otherwise.
 * - Languages are always some of the project's target languages.
 * - Strings are visible strings of the files. A scope that asks for every string leaves
 *   `stringIds` null, so the step can work on whole files as it always has.
 */
export async function resolveWorkScope(
  input: ResolveWorkScopeInput,
): Promise<Result<ResolvedWork, ResolveWorkScopeError>> {
  const [project] = await db
    .select({
      sourceLocale: schema.projects.sourceLocale,
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.organizationId, input.organizationId),
        eq(schema.projects.id, input.projectId),
      ),
    )
    .limit(1);
  if (!project) {
    return err({ code: "project_not_found", message: "Choose a project in this organization." });
  }

  const resolvedFiles = await resolveFiles(input);
  if (!resolvedFiles.ok) return resolvedFiles;
  const languages = await resolveLanguages(input, project.targetLocales);
  if (!languages.ok) return languages;
  const { branch, files } = resolvedFiles.value;
  const { stringIds, byFile } = await resolveWorkStrings(input, files, languages.value);

  const perFile = Object.values(byFile);
  return ok({
    projectId: input.projectId,
    branch,
    sourceLocale: project.sourceLocale ?? "",
    files,
    languages: languages.value,
    stringIds,
    counts: {
      files: files.length,
      languages: languages.value.length,
      strings: perFile.reduce((total, file) => total + file.strings, 0),
      words: perFile.reduce((total, file) => total + file.words, 0),
    },
    byFile,
  });
}

/** The part of resolved work a step reports as its `work` output, which later steps can reuse. */
export function workOutput(work: ResolvedWork) {
  return {
    branch: work.branch,
    files: work.files.map((file) => ({
      sourceFileId: file.sourceFileId,
      path: file.path,
      name: file.name,
    })),
    languages: work.languages,
    counts: work.counts,
  };
}
