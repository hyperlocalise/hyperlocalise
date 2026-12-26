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
import { and, eq, inArray, sql } from "drizzle-orm";

import type { KeysTranslationJobInput } from "@/api/routes/project/job.schema";
import { db, schema } from "@/lib/database/client";
import { isErr } from "@/lib/primitives/result/results";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import {
  MAX_EARLIER_STEPS,
  normalizeDifferentReviewer,
  type DifferentReviewer,
} from "@/lib/projects/jobs/different-reviewer";
import type { TranslationQaScanScope } from "@/lib/qa/types";
import type { TranslationQaCheckType } from "@/packages/qa/setting-checks/qa-check";
import { translationModelMetadata } from "@/lib/translation/translation-model-choice";

import type {
  VisualAssignmentRule,
  VisualAssignmentStrategy,
  VisualTaskAudienceRow,
  VisualTaskStep,
  VisualTranslationModel,
  VisualWorkScope,
  VisualWorkSplit,
} from "../schema/types";
import { runPickAssigneeAction } from "./assignment-actions";
import type { VisualWorkflowNodeExecutionResult } from "./execution-result";
import {
  countTranslationProgress,
  readProgressJobStatus,
  readTaskAudienceRows,
  resolveWorkflowDueAt,
  runQaChecksAction,
  workflowIdList,
} from "./localization-actions";
import {
  planWorkUnits,
  uncoveredUnitParts,
  type WorkCoverage,
  type WorkUnit,
  type WorkUnitPart,
} from "./work-plan";
import { SOURCE_REVIEW_PENDING_CODE } from "@/lib/projects/source-review/source-review";
import {
  resolveWorkScope,
  resolveWorkStrings,
  workOutput,
  type ResolvedWork,
  type ResolvedWorkFile,
  type ResolveWorkScopeInput,
} from "./work-scope";

/**
 * Localisation steps that have a `scope`: they work on many files, many languages and chosen
 * strings in one step. A step without a scope never comes here (`localization-actions.ts`).
 */
type ScopedActionInput = {
  organizationId: string;
  /** Stamped, with the unit and job number, on every job the step makes, so a retry finds them. */
  idempotencyKey?: string;
  projectId: string;
  scope: VisualWorkScope;
  /** The run's trigger payload and the outputs of earlier steps, which the scope may read. */
  trigger: Record<string, unknown>;
  nodes: Record<string, Record<string, unknown>>;
};

const STEP_TITLE_PREFIX: Record<VisualTaskStep, string> = {
  translate: "Translate",
  edit: "Post-edit",
  proofread: "Proofread",
};

function failure(code: string, message: string): VisualWorkflowNodeExecutionResult {
  return { ok: false, error: { code, message } };
}

function scopeInputOf(
  input: ScopedActionInput,
  scope: VisualWorkScope = input.scope,
): ResolveWorkScopeInput {
  return {
    organizationId: input.organizationId,
    projectId: input.projectId,
    scope,
    trigger: input.trigger,
    nodes: input.nodes,
  };
}

async function resolveStepWork(
  input: ScopedActionInput,
  scope: VisualWorkScope = input.scope,
): Promise<
  { ok: true; work: ResolvedWork } | { ok: false; result: VisualWorkflowNodeExecutionResult }
> {
  const resolved = await resolveWorkScope(scopeInputOf(input, scope));
  if (isErr(resolved)) {
    return { ok: false, result: failure(resolved.error.code, resolved.error.message) };
  }
  return { ok: true, work: resolved.value };
}

type StepJob = {
  id: string;
  status: string;
  dueAt: Date | null;
  ownerUserId: string | null;
};

/**
 * The jobs earlier attempts of this step made, by the part of the step each is for: the text
 * after the step's key in the job's `workflowStepKey`.
 */
async function findJobsForStep(input: {
  organizationId: string;
  projectId: string;
  idempotencyKey?: string;
}): Promise<Map<string, StepJob>> {
  if (!input.idempotencyKey) return new Map();
  const prefix = `${input.idempotencyKey}::`;
  const stepKey = sql<string>`${schema.jobs.inputPayload} -> 'metadata' ->> 'workflowStepKey'`;
  const rows = await db
    .select({
      id: schema.jobs.id,
      status: schema.jobs.status,
      dueAt: schema.jobs.dueAt,
      ownerUserId: schema.jobs.ownerUserId,
      stepKey,
    })
    .from(schema.jobs)
    .where(
      and(
        eq(schema.jobs.organizationId, input.organizationId),
        eq(schema.jobs.projectId, input.projectId),
        // A prefix match the step-key index serves (`idx_jobs_project_workflow_step_key`).
        sql`${stepKey} like ${`${escapeLike(prefix)}%`}`,
      ),
    )
    .orderBy(schema.jobs.createdAt, schema.jobs.id);
  return new Map(rows.map((row) => [row.stepKey.slice(prefix.length), row]));
}

/** Whether a vendor team, or a person in one, is among the people and teams a task is for. */
async function audienceHasVendor(
  organizationId: string,
  entries: readonly ({ kind: "user"; workosUserId: string } | { kind: "team"; teamId: string })[],
): Promise<boolean> {
  const teamIds = entries.flatMap((entry) => (entry.kind === "team" ? [entry.teamId] : []));
  const workosUserIds = entries.flatMap((entry) =>
    entry.kind === "user" ? [entry.workosUserId] : [],
  );
  const vendorTeam = and(
    eq(schema.teams.organizationId, organizationId),
    eq(schema.teams.isVendor, true),
  );
  if (teamIds.length > 0) {
    const [team] = await db
      .select({ id: schema.teams.id })
      .from(schema.teams)
      .where(and(vendorTeam, inArray(schema.teams.id, teamIds)))
      .limit(1);
    if (team) return true;
  }
  if (workosUserIds.length > 0) {
    const [member] = await db
      .select({ userId: schema.teamMemberships.userId })
      .from(schema.teamMemberships)
      .innerJoin(schema.teams, eq(schema.teams.id, schema.teamMemberships.teamId))
      .innerJoin(schema.users, eq(schema.users.id, schema.teamMemberships.userId))
      .where(and(vendorTeam, inArray(schema.users.workosUserId, workosUserIds)))
      .limit(1);
    if (member) return true;
  }
  return false;
}

type EarlierJob = {
  id: string;
  languages: string[];
  /** The project files (`repository_source_files`) the job covers; empty when not known. */
  fileIds: ReadonlySet<string>;
  /** A job on chosen strings: it covers its strings, not every string of `fileIds`. */
  onChosenStrings: boolean;
  ownerWorkosUserId: string | null;
  /** Owners of the jobs before this one, following `after_job_id` back (`all_earlier`). */
  earlierOwnerWorkosUserIds: string[];
};

/** Job ids as a setting gives them: one id, several joined by commas, or a list. */
function readJobIds(value: string | undefined): string[] {
  const text = value?.trim() ?? "";
  if (!text) return [];
  return [
    ...new Set(
      text
        .replace(/[[\]"']/g, "")
        .split(/[\s,]+/)
        .filter(Boolean),
    ),
  ];
}

async function loadEarlierJobs(organizationId: string, jobIds: string[]): Promise<EarlierJob[]> {
  if (jobIds.length === 0) return [];
  const rows = await db
    .select({
      id: schema.jobs.id,
      inputPayload: schema.jobs.inputPayload,
      ownerWorkosUserId: schema.users.workosUserId,
      detailType: schema.translationJobDetails.type,
      fileId: schema.repositorySourceFileVersions.repositorySourceFileId,
    })
    .from(schema.jobs)
    .leftJoin(schema.users, eq(schema.users.id, schema.jobs.ownerUserId))
    .leftJoin(schema.translationJobDetails, eq(schema.translationJobDetails.jobId, schema.jobs.id))
    .leftJoin(
      schema.repositorySourceFileVersions,
      eq(schema.repositorySourceFileVersions.id, schema.translationJobDetails.sourceFileVersionId),
    )
    .where(and(eq(schema.jobs.organizationId, organizationId), inArray(schema.jobs.id, jobIds)));
  // A job on chosen strings covers the files its strings are in.
  const keyJobIds = rows.filter((row) => row.detailType === "keys").map((row) => row.id);
  const keyFiles =
    keyJobIds.length === 0
      ? []
      : await db
          .selectDistinct({
            jobId: schema.translationJobKeys.jobId,
            fileId: schema.projectTranslationKeys.repositorySourceFileId,
          })
          .from(schema.translationJobKeys)
          .innerJoin(
            schema.projectTranslationKeys,
            eq(schema.projectTranslationKeys.id, schema.translationJobKeys.translationKeyId),
          )
          .where(inArray(schema.translationJobKeys.jobId, keyJobIds));
  // A task on a file that records no file version names its stored file in its payload.
  const storedFileOf = (row: (typeof rows)[number]) => {
    const payload = (row.inputPayload ?? {}) as { sourceFileId?: unknown };
    return typeof payload.sourceFileId === "string" && payload.sourceFileId
      ? payload.sourceFileId
      : null;
  };
  const storedFileIds = [
    ...new Set(rows.flatMap((row) => (row.fileId ? [] : (storedFileOf(row) ?? [])))),
  ];
  const storedFiles =
    storedFileIds.length === 0
      ? []
      : await db
          .selectDistinct({
            storedFileId: schema.repositorySourceFileVersions.storedFileId,
            fileId: schema.repositorySourceFileVersions.repositorySourceFileId,
          })
          .from(schema.repositorySourceFileVersions)
          .where(inArray(schema.repositorySourceFileVersions.storedFileId, storedFileIds));
  const fileOfStored = new Map(storedFiles.map((row) => [row.storedFileId, row.fileId]));
  const filesOf = new Map<string, Set<string>>();
  const addFile = (jobId: string, fileId: string | null | undefined) => {
    if (!fileId) return;
    const files = filesOf.get(jobId) ?? new Set<string>();
    files.add(fileId);
    filesOf.set(jobId, files);
  };
  for (const row of rows) {
    const stored = storedFileOf(row);
    addFile(row.id, row.fileId ?? (stored ? fileOfStored.get(stored) : null));
  }
  for (const row of keyFiles) addFile(row.jobId, row.fileId);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const chainOwners = await loadChainOwners(rows.map((row) => row.id));
  return jobIds.flatMap((id) => {
    const row = byId.get(id);
    if (!row) return [];
    const payload = (row.inputPayload ?? {}) as { targetLocales?: unknown };
    return [
      {
        id,
        languages: Array.isArray(payload.targetLocales)
          ? payload.targetLocales.filter((locale): locale is string => typeof locale === "string")
          : [],
        fileIds: filesOf.get(id) ?? new Set<string>(),
        onChosenStrings: row.detailType === "keys",
        ownerWorkosUserId: row.ownerWorkosUserId ?? null,
        earlierOwnerWorkosUserIds: chainOwners.get(id) ?? [],
      },
    ];
  });
}

/**
 * For each job, the WorkOS ids of whoever owns a job before it, following `after_job_id` back at
 * most `MAX_EARLIER_STEPS` jobs, as `excludedAsEarlierOwnerSql` does.
 */
async function loadChainOwners(jobIds: string[]): Promise<Map<string, string[]>> {
  const owners = new Map<string, string[]>();
  if (jobIds.length === 0) return owners;
  const result = await db.execute<{ start_id: string; workos_user_id: string }>(sql`
    with recursive earlier(start_id, id, depth) as (
      select j.id, j.after_job_id, 1 from jobs j
      where j.id = any(array[${sql.join(
        jobIds.map((id) => sql`${id}`),
        sql`, `,
      )}]::text[]) and j.after_job_id is not null
      union all
      select e.start_id, ej.after_job_id, e.depth + 1 from jobs ej join earlier e on ej.id = e.id
      where ej.after_job_id is not null and e.depth < ${MAX_EARLIER_STEPS}
    )
    select distinct e.start_id, u.workos_user_id from earlier e
    join jobs eo on eo.id = e.id
    join users u on u.id = eo.owner_user_id
  `);
  for (const row of result.rows) {
    owners.set(row.start_id, [...(owners.get(row.start_id) ?? []), row.workos_user_id]);
  }
  return owners;
}

function sharesLanguage(job: EarlierJob, languages: readonly string[]): boolean {
  return job.languages.length === 0 || job.languages.some((locale) => languages.includes(locale));
}

/**
 * The earlier job a task on this file waits for: the one of its language that covers the file,
 * else one of its language whose files are not known, else the last of its language, else the
 * last there is.
 */
function earlierJobForFile(
  earlier: readonly EarlierJob[],
  languages: readonly string[],
  fileId: string | null,
): EarlierJob | undefined {
  if (earlier.length <= 1) return earlier[0];
  const sameLanguage = earlier.filter((job) => sharesLanguage(job, languages));
  return (
    (fileId ? sameLanguage.filter((job) => job.fileIds.has(fileId)).at(-1) : undefined) ??
    sameLanguage.filter((job) => job.fileIds.size === 0).at(-1) ??
    sameLanguage.at(-1) ??
    earlier.at(-1)
  );
}

type PartAfter = { part: WorkUnitPart; after: EarlierJob | undefined };

/**
 * A unit's parts, each with the earlier job it waits for. A job waits for one job, so a part
 * whose files sit in different earlier jobs (the earlier step divided its work) becomes one part
 * for each of those jobs: no task opens before the work it follows on is done.
 */
function partsAfterEarlier(
  unit: WorkUnit,
  earlier: readonly EarlierJob[],
  work: ResolvedWork,
): PartAfter[] {
  return unit.parts.flatMap((part): PartAfter[] => {
    if (part.kind === "file") {
      return [
        {
          part,
          after: earlierJobForFile(earlier, unit.languages, part.file.repositorySourceFileId),
        },
      ];
    }
    const groups = new Map<string, { after: EarlierJob | undefined; files: ResolvedWorkFile[] }>();
    for (const file of part.files) {
      const after = earlierJobForFile(earlier, unit.languages, file.repositorySourceFileId);
      const group = groups.get(after?.id ?? "") ?? { after, files: [] };
      group.files.push(file);
      groups.set(after?.id ?? "", group);
    }
    if (groups.size <= 1) {
      return [{ part, after: [...groups.values()][0]?.after }];
    }
    return [...groups.values()].map(({ after, files }) => {
      if (!part.stringIds)
        return { part: { kind: "strings" as const, files, stringIds: null }, after };
      const ofFiles = new Set(
        files.flatMap((file) => work.byFile[file.repositorySourceFileId]?.stringIds ?? []),
      );
      return {
        part: {
          kind: "strings" as const,
          files,
          stringIds: part.stringIds.filter((id) => ofFiles.has(id)),
        },
        after,
      };
    });
  });
}

/** Who a task of these languages may not be given, by WorkOS id, under its setting. */
function earlierOwners(
  earlier: readonly EarlierJob[],
  languages: readonly string[],
  differentReviewer: DifferentReviewer,
): string[] {
  if (differentReviewer === "none") return [];
  return [
    ...new Set(
      earlier
        .filter((job) => sharesLanguage(job, languages))
        .flatMap((job) => ownersRuledOut(job, differentReviewer)),
    ),
  ];
}

function ownersRuledOut(
  job: EarlierJob | undefined,
  differentReviewer: DifferentReviewer,
): string[] {
  if (!job || differentReviewer === "none") return [];
  return [
    ...(job.ownerWorkosUserId ? [job.ownerWorkosUserId] : []),
    ...(differentReviewer === "all_earlier" ? job.earlierOwnerWorkosUserIds : []),
  ];
}

/** The text with LIKE's wildcards and its escape character taken literally. */
function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (character) => `\\${character}`);
}

/** The most jobs one step opens; more means the step should cover less. */
export const MAX_WORK_STEP_JOBS = 200;

function tooMuchWork(jobCount: number): VisualWorkflowNodeExecutionResult {
  return failure(
    "too_much_work",
    `This step would open ${jobCount} jobs; one step opens at most ${MAX_WORK_STEP_JOBS}. Choose fewer files, languages or strings.`,
  );
}

/** The jobs earlier attempts made, as `loadEarlierJobs` reads them, and the strings of each. */
type StepJobCoverage = Map<string, { job: EarlierJob; stringIds: ReadonlySet<string> }>;

/**
 * What the jobs of earlier attempts cover, for planning a retry: the files and languages of
 * each, and the strings of each job on chosen strings when the step works on chosen strings.
 */
async function loadStepJobCoverage(
  organizationId: string,
  existing: ReadonlyMap<string, StepJob>,
  work: ResolvedWork,
): Promise<StepJobCoverage> {
  const coverage: StepJobCoverage = new Map();
  if (existing.size === 0) return coverage;
  const jobs = await loadEarlierJobs(
    organizationId,
    [...existing.values()].map((job) => job.id),
  );
  const keyJobIds = jobs.filter((job) => job.onChosenStrings).map((job) => job.id);
  const stringsOf = new Map<string, Set<string>>();
  // On whole files a job on chosen strings was made from whole files: its files are covered.
  if (work.stringIds !== null && keyJobIds.length > 0) {
    const rows = await db
      .select({
        jobId: schema.translationJobKeys.jobId,
        stringId: schema.translationJobKeys.translationKeyId,
      })
      .from(schema.translationJobKeys)
      .where(inArray(schema.translationJobKeys.jobId, keyJobIds));
    for (const row of rows) {
      const strings = stringsOf.get(row.jobId) ?? new Set<string>();
      strings.add(row.stringId);
      stringsOf.set(row.jobId, strings);
    }
  }
  for (const job of jobs) {
    coverage.set(job.id, { job, stringIds: stringsOf.get(job.id) ?? new Set<string>() });
  }
  return coverage;
}

/** The highest job number among a unit's part keys (`<unit>::<n>` or `<unit>::<n>/<file>`). */
function lastPartIndex(unitKey: string, partKeys: readonly string[]): number {
  const prefix = `${unitKey}::`;
  let last = -1;
  for (const key of partKeys) {
    const match = /^(\d+)(?:\/|$)/.exec(key.slice(prefix.length));
    if (key.startsWith(prefix) && match) last = Math.max(last, Number(match[1]));
  }
  return last;
}

type UnitRetryPlan = {
  /** The unit's jobs from earlier attempts, by part key, in the order they were made. */
  earlier: Array<[string, StepJob]>;
  /** The parts still to make: the work the earlier jobs do not cover. */
  parts: WorkUnitPart[];
  /** The job number of the first new part, after every number an earlier attempt used. */
  firstIndex: number;
};

/**
 * A unit's plan on this attempt. The jobs earlier attempts made are kept, and only the work they
 * do not cover is planned again. Parts are not matched by position: the scope can change between
 * attempts ("untranslated" strings get translated, new files arrive), which shifts positions.
 */
function planUnitRetry(
  work: ResolvedWork,
  unit: WorkUnit,
  existing: ReadonlyMap<string, StepJob>,
  coverage: StepJobCoverage,
): UnitRetryPlan {
  const prefix = `${unit.key}::`;
  const earlier = [...existing].filter(([partKey]) => partKey.startsWith(prefix));
  if (earlier.length === 0) return { earlier, parts: unit.parts, firstIndex: 0 };
  const fileIds = new Set<string>();
  const stringIds = new Set<string>();
  for (const [, stepJob] of earlier) {
    const covered = coverage.get(stepJob.id);
    if (!covered) continue;
    const { job } = covered;
    // A job covers the unit's strings only in every language of the unit.
    if (
      job.languages.length > 0 &&
      !unit.languages.every((locale) => job.languages.includes(locale))
    )
      continue;
    if (job.onChosenStrings && work.stringIds !== null) {
      for (const id of covered.stringIds) stringIds.add(id);
    } else {
      for (const id of job.fileIds) fileIds.add(id);
    }
  }
  const covered: WorkCoverage = { fileIds, stringIds };
  return {
    earlier,
    parts: uncoveredUnitParts(work, unit, covered),
    firstIndex:
      lastPartIndex(
        unit.key,
        earlier.map(([partKey]) => partKey),
      ) + 1,
  };
}

function jobStepKey(input: { idempotencyKey?: string }, partKey: string): string | undefined {
  return input.idempotencyKey ? `${input.idempotencyKey}::${partKey}` : undefined;
}

function branchOf(work: ResolvedWork): string | undefined {
  return work.branch === DEFAULT_PROJECT_BRANCH_NAME ? undefined : work.branch;
}

/** The strings of one job on chosen strings, as a key job takes them. */
function keySelection(
  part: Extract<WorkUnitPart, { kind: "strings" }>,
): Pick<KeysTranslationJobInput, "stringIds" | "sourceFileIds"> {
  return part.stringIds
    ? { stringIds: part.stringIds }
    : { sourceFileIds: part.files.map((file) => file.sourceFileId) };
}

function filesLabel(files: readonly ResolvedWorkFile[]): string {
  return files.length === 1 ? files[0]!.name : `${files.length} files`;
}

export async function runScopedMachineTranslateAction(
  input: ScopedActionInput & {
    useTranslationMemory: boolean;
    model?: VisualTranslationModel;
  },
): Promise<VisualWorkflowNodeExecutionResult> {
  if (!input.projectId) {
    return failure("missing_translate_config", "Choose a project before translating.");
  }
  const resolved = await resolveStepWork(input);
  if (!resolved.ok) return resolved.result;
  const { work } = resolved;
  if (!work.sourceLocale) {
    return failure(
      "missing_project_locales",
      "Set the project's source and target locales before translating.",
    );
  }

  const existing = await findJobsForStep(input);
  for (const job of existing.values()) {
    if (job.status === "failed") {
      return failure(
        "translation_job_failed",
        "A previous translation job for this step failed. No translation was queued.",
      );
    }
    if (job.status === "cancelled") {
      return failure(
        "translation_job_cancelled",
        "A previous translation job for this step was cancelled.",
      );
    }
  }

  // AI translation is always one unit: every file and language of the scope.
  const [unit] = planWorkUnits(work, "all");
  const coverage = await loadStepJobCoverage(input.organizationId, existing, work);
  const plan = unit ? planUnitRetry(work, unit, existing, coverage) : null;
  const jobs: Array<{ jobId: string; languages: string[]; fileCount: number }> = [];
  const used = new Set<string>();
  if (unit && plan) {
    const plannedJobs = plan.earlier.length + plan.parts.length;
    if (plannedJobs > MAX_WORK_STEP_JOBS) return tooMuchWork(plannedJobs);
    for (const [partKey, job] of plan.earlier) {
      used.add(partKey);
      jobs.push({
        jobId: job.id,
        languages: unit.languages,
        fileCount: coverage.get(job.id)?.job.fileIds.size ?? 0,
      });
    }
  }
  if (unit && plan && plan.parts.length > 0) {
    const [{ enqueueFileTranslationJob }, { createKeyJob }, { createTranslationJobEventQueue }] =
      await Promise.all([
        import("@/lib/projects/jobs/enqueue-file-translation-job"),
        import("@/lib/projects/jobs/create-key-job"),
        import("@/lib/workflow/queues"),
      ]);
    const jobQueue = createTranslationJobEventQueue();
    for (const [index, part] of plan.parts.entries()) {
      const partKey = `${unit.key}::${plan.firstIndex + index}`;
      const fileCount = part.kind === "file" ? 1 : part.files.length;
      used.add(partKey);
      const stepKey = jobStepKey(input, partKey);
      const metadata: Record<string, string> = {
        ...(stepKey ? { workflowStepKey: stepKey } : {}),
        ...(input.model ? translationModelMetadata(input.model) : {}),
      };
      if (part.kind === "file") {
        const result = await enqueueFileTranslationJob({
          organizationId: input.organizationId,
          projectId: input.projectId,
          assigneeType: "agent",
          sourceFileId: part.file.sourceFileId,
          sourceLocale: work.sourceLocale,
          targetLocales: unit.languages,
          ignoreTranslationMemory: !input.useTranslationMemory,
          metadata: Object.keys(metadata).length > 0 ? metadata : undefined,
          branchName: branchOf(work),
          jobQueue,
        });
        if (!result.ok) {
          // Nothing to translate until a person approves the source text.
          if (result.code === SOURCE_REVIEW_PENDING_CODE) continue;
          return failure(result.code, result.message);
        }
        jobs.push({ jobId: result.jobId, languages: unit.languages, fileCount });
        continue;
      }
      const result = await createKeyJob({
        organizationId: input.organizationId,
        projectId: input.projectId,
        createdByUserId: null,
        actorKind: "agent",
        kind: "translation",
        keysInput: {
          sourceLocale: work.sourceLocale,
          targetLocales: unit.languages,
          metadata: { ...metadata, title: `AI translation: ${filesLabel(part.files)}` },
          ...keySelection(part),
          // "Not approved" asks for those translations to be done again, not left as they are.
          ...(input.scope.strings.state === "unapproved" ? { overwriteUnapproved: true } : {}),
          ...(branchOf(work) ? { branch: branchOf(work) } : {}),
        },
        jobQueue,
      });
      if (isErr(result)) {
        // Nothing to translate until a person approves the source text.
        if (result.error.code === SOURCE_REVIEW_PENDING_CODE) continue;
        return failure(result.error.code, result.error.message);
      }
      jobs.push({ jobId: result.value.jobId, languages: unit.languages, fileCount });
    }
  }
  // A job of an earlier attempt that this attempt's plan no longer has is still the step's job.
  for (const [partKey, job] of existing) {
    if (!used.has(partKey)) jobs.push({ jobId: job.id, languages: work.languages, fileCount: 0 });
  }

  return {
    ok: true,
    output: {
      work: workOutput(work),
      jobs,
      jobId: jobs[0]?.jobId ?? null,
      jobIds: jobs.map((job) => job.jobId),
      count: jobs.length,
      // Nothing matched the scope: the step did its work by finding none.
      status: jobs.length > 0 ? "queued" : "skipped",
      targetLocales: work.languages,
      fileCount: work.counts.files,
      stringCount: work.counts.strings,
    },
  };
}

type Person = { userId: string; workosUserId: string; name: string };

/** Workspace members by WorkOS id or local id, for naming who a task went to. */
async function loadPeople(
  organizationId: string,
  by: { workosUserIds: string[] } | { userIds: string[] },
): Promise<Person[]> {
  const ids = "workosUserIds" in by ? by.workosUserIds : by.userIds;
  if (ids.length === 0) return [];
  const rows = await db
    .select({
      userId: schema.users.id,
      workosUserId: schema.users.workosUserId,
      email: schema.users.email,
      firstName: schema.users.firstName,
      lastName: schema.users.lastName,
    })
    .from(schema.users)
    .innerJoin(
      schema.organizationMemberships,
      eq(schema.organizationMemberships.userId, schema.users.id),
    )
    .where(
      and(
        eq(schema.organizationMemberships.organizationId, organizationId),
        "workosUserIds" in by
          ? inArray(schema.users.workosUserId, ids)
          : inArray(schema.users.id, ids),
      ),
    );
  return rows.map((row) => ({
    userId: row.userId,
    workosUserId: row.workosUserId,
    name: [row.firstName, row.lastName].filter(Boolean).join(" ") || row.email,
  }));
}

/** Refusals of an owner for a task on chosen strings that the same tasks per file do not have. */
const PER_FILE_OWNER_CODES = new Set(["vendor_owner_not_allowed", "owner_cannot_work_in_project"]);

type MadeTask = { jobId: string; ownerUserId: string | null; dueAt: Date | null };

/**
 * The units of an Assign task step. A scope on "untranslated" or "not approved" strings means
 * missing in at least one of its languages, so a task for one language is resolved for that
 * language alone: the French task does not hold strings that only German is missing.
 */
async function planTaskUnits(
  input: ScopedActionInput,
  work: ResolvedWork,
  split: VisualWorkSplit,
): Promise<WorkUnit[]> {
  const perLanguage =
    (split === "language" || split === "file_and_language") &&
    input.scope.strings.state !== "all" &&
    work.languages.length > 1;
  if (!perLanguage) return planWorkUnits(work, split);
  const units: WorkUnit[] = [];
  for (const language of work.languages) {
    // The files are already resolved: only the strings differ from one language to the next.
    const strings = await resolveWorkStrings(scopeInputOf(input), work.files, [language]);
    units.push(...planWorkUnits({ ...work, languages: [language], ...strings }, split));
  }
  return units;
}

export async function runScopedCreateTaskAction(
  input: ScopedActionInput & {
    split?: VisualWorkSplit;
    step: VisualTaskStep;
    assigneeWorkosUserId: string;
    title: string;
    dueAt?: string;
    dueInHours?: number;
    afterJobId?: string;
    visualWorkflowId?: string;
    nodeId?: string;
    assignmentMode?: "direct" | "claim" | "auto" | "rules";
    assignTo?: readonly VisualTaskAudienceRow[];
    autoStrategy?: VisualAssignmentStrategy;
    differentReviewer?: boolean | DifferentReviewer;
    excludeAssigneeIds?: unknown;
    claimWithinHours?: number;
    rules?: readonly VisualAssignmentRule[];
    fallbackAssigneeIds?: readonly string[];
    rulesStrategy?: VisualAssignmentStrategy;
    signal?: AbortSignal;
    now?: Date;
  },
): Promise<VisualWorkflowNodeExecutionResult> {
  if (!input.projectId) {
    return failure("missing_task_config", "Choose a project before assigning a task.");
  }
  const mode = input.assignmentMode ?? "direct";
  const differentReviewer = normalizeDifferentReviewer(input.differentReviewer);
  const claim = mode === "claim" || mode === "auto";
  const audience = claim ? readTaskAudienceRows(input.assignTo ?? []) : { entries: [] };
  if ("error" in audience) return failure("invalid_task_audience", audience.error);
  if (claim && audience.entries.length === 0) {
    return failure("missing_task_audience", "Choose the people or teams this task is for.");
  }
  const rules = input.rules ?? [];
  const fallbackAssigneeIds = input.fallbackAssigneeIds ?? [];
  if (
    mode === "rules" &&
    fallbackAssigneeIds.length === 0 &&
    !rules.some((rule) => rule.assigneeIds.length > 0)
  ) {
    return failure(
      "missing_assignment_rules",
      "Add a rule with people, or people to fall back to, before assigning by rules.",
    );
  }
  const dueAt = resolveWorkflowDueAt(input);
  if (dueAt === undefined) {
    return failure(
      "invalid_due_date",
      "The due date is not a date, such as 2026-05-01T17:00Z, or a period, such as +3d.",
    );
  }
  const afterJobIds = readJobIds(input.afterJobId);
  if (afterJobIds.length > 0 && input.step === "translate") {
    return failure(
      "translate_task_cannot_wait",
      "Only a post-edit or proofread task can come after another task.",
    );
  }

  const resolved = await resolveStepWork(input);
  if (!resolved.ok) return resolved.result;
  const { work } = resolved;
  if (!work.sourceLocale) {
    return failure(
      "missing_project_locales",
      "Set the project's source and target locales before assigning a task.",
    );
  }
  const units = await planTaskUnits(input, work, input.split ?? "language");

  const existing = await findJobsForStep(input);
  for (const job of existing.values()) {
    if (job.status === "failed") {
      return failure("task_job_failed", "A previous task for this step failed.");
    }
    if (job.status === "cancelled") {
      return failure("task_job_cancelled", "A previous task for this step was cancelled.");
    }
  }

  // A step that follows another gives each of its tasks the earlier task for the same file and
  // language to wait for, so a chain of steps runs side by side for every file and language.
  const earlier = await loadEarlierJobs(input.organizationId, afterJobIds);
  if (afterJobIds.length > 0 && earlier.length === 0) {
    return failure("after_job_not_found", "The task this one comes after was not found.");
  }
  const excluded = workflowIdList(input.excludeAssigneeIds);
  const coverage = await loadStepJobCoverage(input.organizationId, existing, work);
  const plans = units.map((unit) => {
    const retry = planUnitRetry(work, unit, existing, coverage);
    return {
      unit,
      before: retry.earlier,
      firstIndex: retry.firstIndex,
      parts: partsAfterEarlier({ ...unit, parts: retry.parts }, earlier, work),
    };
  });
  const plannedJobs = plans.reduce(
    (total, plan) => total + plan.before.length + plan.parts.length,
    0,
  );
  if (plannedJobs > MAX_WORK_STEP_JOBS) return tooMuchWork(plannedJobs);

  const [{ createWorkflowTaskJob }, { createKeyJob }, { createTranslationJobEventQueue }] =
    await Promise.all([
      import("@/lib/projects/jobs/create-workflow-task-job"),
      import("@/lib/projects/jobs/create-key-job"),
      import("@/lib/workflow/queues"),
    ]);
  const workflowMetadata = {
    ...(input.visualWorkflowId ? { visualWorkflowId: input.visualWorkflowId } : {}),
    ...(input.visualWorkflowId && input.nodeId ? { workflowNodeId: input.nodeId } : {}),
  };
  const peopleByWorkosId = new Map<string, Person | null>();
  const personByWorkosId = async (workosUserId: string) => {
    if (!peopleByWorkosId.has(workosUserId)) {
      const [person] = await loadPeople(input.organizationId, { workosUserIds: [workosUserId] });
      peopleByWorkosId.set(workosUserId, person ?? null);
    }
    return peopleByWorkosId.get(workosUserId) ?? null;
  };

  const vendorAudience = claim
    ? await audienceHasVendor(input.organizationId, audience.entries)
    : false;
  const used = new Set<string>();
  const tasks: Array<{ unit: WorkUnit; made: MadeTask[] }> = [];
  for (const { unit, before, firstIndex, parts } of plans) {
    // The person for this unit: the named one, or the one its rule picks for its languages.
    let assigneeWorkosUserId = mode === "direct" ? input.assigneeWorkosUserId.trim() : "";
    // A retry keeps the person an earlier attempt gave this unit, so one unit has one owner.
    const ownedBefore =
      mode === "rules"
        ? [...existing].find(
            ([partKey, job]) => partKey.startsWith(`${unit.key}::`) && job.ownerUserId,
          )?.[1].ownerUserId
        : null;
    if (ownedBefore) {
      const [person] = await loadPeople(input.organizationId, { userIds: [ownedBefore] });
      if (person) {
        peopleByWorkosId.set(person.workosUserId, person);
        assigneeWorkosUserId = person.workosUserId;
      }
    }
    if (mode === "rules" && !assigneeWorkosUserId) {
      const picked = await runPickAssigneeAction({
        organizationId: input.organizationId,
        visualWorkflowId: input.visualWorkflowId,
        nodeId: input.nodeId ?? "",
        idempotencyKey: jobStepKey(input, unit.key),
        // Every language of the unit: a rule must cover all of them, or the fallback is used.
        locale: unit.languages,
        jobType: input.step,
        size: unit.words,
        dueAt: dueAt?.toISOString() ?? "",
        rules,
        fallbackAssigneeIds,
        excludeAssigneeIds: [
          ...excluded,
          // Whoever owns a task this one comes after must not be given it.
          ...earlierOwners(earlier, unit.languages, differentReviewer),
        ],
        strategy: input.rulesStrategy ?? "least_busy",
        signal: input.signal,
        now: input.now,
      });
      if (!picked.ok) return picked;
      const pickedId = picked.output.assigneeId;
      assigneeWorkosUserId = typeof pickedId === "string" ? pickedId : "";
    }

    // The unit's tasks from earlier attempts stay its tasks; only what they leave is made now.
    const made: MadeTask[] = before.map(([partKey, job]) => {
      used.add(partKey);
      return { jobId: job.id, ownerUserId: job.ownerUserId, dueAt: job.dueAt };
    });
    const fileTask = async (
      file: ResolvedWorkFile,
      partKey: string,
      after: EarlierJob | undefined,
    ): Promise<VisualWorkflowNodeExecutionResult | null> => {
      used.add(partKey);
      const stepKey = jobStepKey(input, partKey);
      const result = await createWorkflowTaskJob({
        organizationId: input.organizationId,
        projectId: input.projectId,
        sourceFileId: file.sourceFileId,
        sourceLocale: work.sourceLocale,
        targetLocales: unit.languages,
        step: input.step,
        assigneeWorkosUserId: assigneeWorkosUserId || undefined,
        title: input.title,
        dueAt: dueAt ?? undefined,
        afterJobId: after?.id,
        branchName: branchOf(work),
        metadata:
          stepKey || input.visualWorkflowId
            ? { ...(stepKey ? { workflowStepKey: stepKey } : {}), ...workflowMetadata }
            : undefined,
        audience: claim
          ? {
              mode: mode === "auto" ? "auto" : "claim",
              strategy: mode === "auto" ? (input.autoStrategy ?? "least_busy") : undefined,
              entries: audience.entries,
              excludeWorkosUserIds: excluded,
              claimWithinHours: input.claimWithinHours,
            }
          : undefined,
        differentReviewer: input.differentReviewer,
      });
      if (isErr(result)) return failure(result.error.code, result.error.message);
      made.push({ jobId: result.value.jobId, ownerUserId: result.value.ownerUserId, dueAt });
      return null;
    };

    for (const [index, { part, after }] of parts.entries()) {
      const partKey = `${unit.key}::${firstIndex + index}`;
      if (part.kind === "file") {
        const failed = await fileTask(part.file, partKey, after);
        if (failed) return failed;
        continue;
      }
      // One task on chosen strings, across its files. Whoever does it works through the
      // project, which a vendor, or a person without access to the project, cannot
      // (`job-owner.ts`, `task-audience.ts`): such a task is made per file instead, as is one
      // for people and teams with a vendor among them.
      let perFile = vendorAudience;
      if (!perFile) {
        used.add(partKey);
        const owner = assigneeWorkosUserId ? await personByWorkosId(assigneeWorkosUserId) : null;
        if (assigneeWorkosUserId && !owner) {
          return failure(
            "assignee_not_found",
            "The assignee must be a member of this organization.",
          );
        }
        if (owner && ownersRuledOut(after, differentReviewer).includes(owner.workosUserId)) {
          return failure(
            "assignee_same_as_previous_review",
            "The assignee owns an earlier task this one comes after. Choose someone else.",
          );
        }
        const stepKey = jobStepKey(input, partKey);
        const title =
          input.title.trim() ||
          (part.files.length === 1
            ? `${STEP_TITLE_PREFIX[input.step]}: ${part.files[0]!.name} (${unit.languages.join(", ")})`
            : `${STEP_TITLE_PREFIX[input.step]} ${part.files.length} files (${unit.languages.join(", ")})`);
        const result = await createKeyJob({
          organizationId: input.organizationId,
          projectId: input.projectId,
          createdByUserId: null,
          actorKind: "agent",
          // A translate task for people is stored as a translation job with its step.
          kind: input.step === "translate" ? "translation" : "proofread",
          taskStep: input.step,
          ownerUserId: owner?.userId ?? null,
          audience: claim
            ? {
                mode: mode === "auto" ? "auto" : "claim",
                strategy: mode === "auto" ? (input.autoStrategy ?? "least_busy") : undefined,
                entries: audience.entries,
                excludeWorkosUserIds: excluded,
                claimWithinHours: input.claimWithinHours,
              }
            : undefined,
          differentReviewer: input.differentReviewer,
          dueAt,
          afterJobId: after?.id,
          keysInput: {
            sourceLocale: work.sourceLocale,
            targetLocales: unit.languages,
            metadata: {
              title,
              ...(stepKey ? { workflowStepKey: stepKey } : {}),
              ...workflowMetadata,
            },
            ...keySelection(part),
            ...(branchOf(work) ? { branch: branchOf(work) } : {}),
          },
          jobQueue: createTranslationJobEventQueue(),
        });
        if (isErr(result)) {
          if (!PER_FILE_OWNER_CODES.has(result.error.code)) {
            return failure(result.error.code, result.error.message);
          }
          used.delete(partKey);
          perFile = true;
        } else {
          made.push({ jobId: result.value.jobId, ownerUserId: result.value.ownerUserId, dueAt });
        }
      }
      if (perFile) {
        for (const file of part.files) {
          const failed = await fileTask(file, `${partKey}/${file.repositorySourceFileId}`, after);
          if (failed) return failed;
        }
      }
    }
    if (made.length > 0) tasks.push({ unit, made });
  }

  const owners = await loadPeople(input.organizationId, {
    userIds: [
      ...new Set(tasks.flatMap((task) => task.made.flatMap((job) => job.ownerUserId ?? []))),
    ],
  });
  const ownerById = new Map(owners.map((person) => [person.userId, person]));
  const taskOutputs = tasks.map(({ unit, made }) => {
    const owner = made[0]?.ownerUserId ? ownerById.get(made[0].ownerUserId) : undefined;
    return {
      jobId: made[0]!.jobId,
      jobIds: made.map((job) => job.jobId),
      language: unit.languages.join(", "),
      languages: unit.languages,
      fileCount: unit.files.length,
      fileNames: unit.files.map((file) => file.name),
      assigneeId: owner?.workosUserId ?? null,
      assigneeName: owner?.name ?? null,
      dueAt: made[0]!.dueAt?.toISOString() ?? null,
      step: input.step,
    };
  });
  const jobIds = [
    ...tasks.flatMap((task) => task.made.map((job) => job.jobId)),
    // A task of an earlier attempt that this attempt's plan no longer has is still the step's.
    ...[...existing].flatMap(([partKey, job]) => (used.has(partKey) ? [] : [job.id])),
  ];
  const everyOwned = tasks.every((task) => task.made.every((job) => job.ownerUserId !== null));

  return {
    ok: true,
    output: {
      work: workOutput(work),
      tasks: taskOutputs,
      count: taskOutputs.length,
      jobId: jobIds[0] ?? null,
      jobIds,
      step: input.step,
      assigned: tasks.length > 0 && everyOwned,
      claimable: claim && !everyOwned,
      targetLocales: work.languages,
      dueAt: dueAt?.toISOString() ?? null,
    },
  };
}

export async function runScopedCheckProgressAction(
  input: ScopedActionInput & { jobId: string },
): Promise<VisualWorkflowNodeExecutionResult> {
  if (!input.projectId) {
    return failure("missing_progress_config", "Choose a project to check.");
  }
  // Progress is of the strings the scope chose, whatever their state now: "untranslated" names
  // the strings to follow, and once they are done they still count, as done.
  const resolved = await resolveStepWork(input, {
    ...input.scope,
    strings: { ...input.scope.strings, state: "all" },
  });
  if (!resolved.ok) return resolved.result;
  const { work } = resolved;

  const keys = schema.projectTranslationKeys;
  const fileIds = work.files.map((file) => file.repositorySourceFileId);
  const counts = await countTranslationProgress({
    organizationId: input.organizationId,
    projectId: input.projectId,
    locales: work.languages,
    // Chosen strings are counted alone; otherwise every visible string of the files.
    keyFilter: work.stringIds
      ? sql`${keys.id} = any(${sql.param(work.stringIds)}::uuid[])`
      : sql`${keys.repositorySourceFileId} = any(${sql.param(fileIds)}::uuid[])`,
  });
  const job = input.jobId ? await readProgressJobStatus(input.organizationId, input.jobId) : null;
  if (input.jobId && !job) return failure("job_not_found", "The job to check was not found.");

  return { ok: true, output: { work: workOutput(work), ...counts, ...job } };
}

/**
 * Run QA on a scope. The scan checks only the resolved files, languages and, when the scope
 * narrows them, strings; findings elsewhere in the project neither count toward the result nor
 * get resolved by it.
 */
export async function runScopedQaChecksAction(
  input: ScopedActionInput & {
    selectedChecks?: TranslationQaCheckType[];
    visualWorkflowRunId?: string | null;
    signal?: AbortSignal;
  },
): Promise<VisualWorkflowNodeExecutionResult> {
  if (!input.projectId) {
    return failure("missing_qa_config", "Choose a project to check.");
  }
  const resolved = await resolveStepWork(input);
  if (!resolved.ok) return resolved.result;
  const { work } = resolved;
  // The whole project, strings not narrowed: every string, those with no file too (made by the
  // API or key jobs), as the project's own scan checks them. A file filter would leave them out.
  const wholeProject = input.scope.files.mode === "project" && !work.stringIds;
  const noFiles = work.files.length === 0 && !wholeProject;
  if (noFiles || work.languages.length === 0) {
    return failure(
      "qa_scope_empty",
      noFiles
        ? "No file matches what this step checks."
        : "No project language matches what this step checks.",
    );
  }
  if (work.stringIds && work.stringIds.length === 0) {
    return failure("qa_scope_empty", "No string matches what this step checks.");
  }
  const fileIds = work.files.map((file) => file.repositorySourceFileId);
  const scope: TranslationQaScanScope = {
    ...(wholeProject
      ? {}
      : // One file keeps the shape older scans have, which every reader of a scan's scope knows.
        fileIds.length === 1
        ? { repositorySourceFileId: fileIds[0]! }
        : { repositorySourceFileIds: fileIds }),
    ...(work.stringIds ? { translationKeyIds: work.stringIds } : {}),
    targetLocales: work.languages,
  };
  const result = await runQaChecksAction({
    organizationId: input.organizationId,
    mode: "project",
    projectId: input.projectId,
    selectedChecks: input.selectedChecks,
    visualWorkflowRunId: input.visualWorkflowRunId,
    resolvedScope: { scope, targetLocales: work.languages },
    signal: input.signal,
  });
  if (!result.ok) return result;
  return {
    ...result,
    output: {
      ...result.output,
      work: workOutput(work),
      // The scan covers exactly the scope. Kept for workflows that read it.
      scanCoversScopeOnly: true,
    },
  };
}
