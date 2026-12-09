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
import { pretranslationOverrideSchema } from "@/lib/projects/pretranslation-policy";
import { DIFFERENT_REVIEWER_MODES } from "@/lib/projects/jobs/different-reviewer";
import { z } from "zod";

import { projectIdSchema } from "@/lib/projects/identity/project-id";
import {
  isValidProjectBranchName,
  normalizeProjectBranchName,
} from "@/lib/projects/branches/project-branch-name";
import * as schema from "@/lib/database/schema";
import { supportedTranslationFileFormats } from "@/lib/translation/file-formats";

export const maxTranslationTargetLocales = 20;
export const maxTranslationMetadataEntries = 50;

export const jobProjectParamsSchema = z.object({
  projectId: projectIdSchema,
});

export const jobParamsSchema = z.object({
  projectId: projectIdSchema,
  jobId: z.string().trim().min(1).max(128),
});

export const workspaceJobParamsSchema = z.object({
  jobId: z.string().trim().min(1).max(128),
});

const metadataSchema = z
  .record(z.string().max(100), z.string().max(1000))
  .refine((metadata) => Object.keys(metadata).length <= maxTranslationMetadataEntries, {
    message: `metadata must contain at most ${maxTranslationMetadataEntries} entries`,
  })
  .optional();

export const stringTranslationJobInputSchema = z.object({
  sourceText: z.string().trim().min(1).max(100_000),
  sourceLocale: z.string().trim().min(1).max(32),
  targetLocales: z.array(z.string().trim().min(1).max(32)).min(1).max(maxTranslationTargetLocales),
  metadata: metadataSchema,
  context: z.string().max(20_000).optional(),
  maxLength: z.int().positive().max(100_000).optional(),
  translationKeyId: z.string().uuid().optional(),
});

export const fileJobBranchSchema = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .transform(normalizeProjectBranchName)
  .refine(isValidProjectBranchName, { message: "Invalid branch name" });

export const fileTranslationJobInputSchema = z.object({
  sourceFileId: z.string().trim().min(1).max(128),
  fileFormat: z.enum(supportedTranslationFileFormats),
  sourceLocale: z.string().trim().min(1).max(32),
  targetLocales: z.array(z.string().trim().min(1).max(32)).min(1).max(maxTranslationTargetLocales),
  metadata: metadataSchema,
  /** Skip TM reuse so the agent translates untranslated strings. */
  ignoreTranslationMemory: z.boolean().optional(),
  /** Changes to the project's pre-translation settings for this job only. */
  pretranslation: pretranslationOverrideSchema.optional(),
  /** Native version branch. Omitted jobs bind to `main`. */
  branch: fileJobBranchSchema.optional(),
});

export const maxKeyJobStrings = 5_000;
const maxKeyJobTags = 10;
const maxKeyJobFiles = 100;

/** Which strings of the picked files a key job takes: those missing a translation or approval. */
export const keyJobNeedingSchema = z.enum(["translation", "approval"]);
export type KeyJobNeeding = z.infer<typeof keyJobNeedingSchema>;

/** A key tag: letters, digits, `_` and `-`, as the content editor's label filter accepts. */
export const keyTagSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

/**
 * A key job's strings, picked one way only: by id, by key name (in any file), or by tags (the
 * strings carrying every tag at creation). The job stores its languages; the keys go in
 * `translation_job_keys`.
 */
export const keysTranslationJobInputSchema = z
  .object({
    sourceLocale: z.string().trim().min(1).max(32),
    targetLocales: z
      .array(z.string().trim().min(1).max(32))
      .min(1)
      .max(maxTranslationTargetLocales),
    metadata: metadataSchema,
    stringIds: z.array(z.string().uuid()).min(1).max(maxKeyJobStrings).optional(),
    keys: z.array(z.string().trim().min(1).max(1_000)).min(1).max(maxKeyJobStrings).optional(),
    tags: z.array(keyTagSchema).min(1).max(maxKeyJobTags).optional(),
    /**
     * The strings of these project files (stored file ids, as the files list returns them),
     * narrowed by `needing`. The files' branch is the job's branch.
     */
    sourceFileIds: z.array(z.string().trim().min(1).max(128)).min(1).max(maxKeyJobFiles).optional(),
    /**
     * With `sourceFileIds`: only strings still missing a translation, or not yet approved, in
     * at least one of `targetLocales`. Every string of the files when omitted.
     */
    needing: keyJobNeedingSchema.optional(),
    /** AI translation only: also replace translations that are not approved yet. */
    overwriteUnapproved: z.boolean().optional(),
    /** AI translation only: changes to the project's pre-translation settings for this job. */
    pretranslation: pretranslationOverrideSchema.optional(),
    /**
     * The branch whose strings `keys` and `tags` match; the default branch when omitted. Picked
     * `stringIds` are on their own branch, which must then be this one when it is given.
     */
    branch: fileJobBranchSchema.optional(),
  })
  .refine(
    (input) =>
      [input.stringIds, input.keys, input.tags, input.sourceFileIds].filter(
        (list) => list !== undefined,
      ).length === 1,
    { message: "Pick strings with one of stringIds, keys, tags, or sourceFileIds" },
  )
  .refine((input) => input.needing === undefined || input.sourceFileIds !== undefined, {
    message: "needing applies to sourceFileIds only",
  });

export type KeysTranslationJobInput = z.infer<typeof keysTranslationJobInputSchema>;

export const addKeyJobStringsBodySchema = z.object({
  stringIds: z.array(z.string().uuid()).min(1).max(maxKeyJobStrings),
});

const jobDueAtSchema = z.string().datetime({ offset: true });

export const taskAudienceRoleSchema = z.enum([
  "admin",
  "localization_manager",
  "developer",
  "reviewer",
  "translator",
]);

/** One person or team who may claim a task, optionally narrowed to some workspace roles. */
export const taskAudienceEntrySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("user"),
    userId: z.string().uuid(),
    roles: z.array(taskAudienceRoleSchema).max(5).nullable().optional(),
  }),
  z.object({
    kind: z.literal("team"),
    teamId: z.string().uuid(),
    roles: z.array(taskAudienceRoleSchema).max(5).nullable().optional(),
  }),
]);

export const MAX_TASK_AUDIENCE_ENTRIES = 50;
export const MAX_CLAIM_WITHIN_HOURS = 24 * 30;

/**
 * How a task with assignees is given out: the first to claim it (`claim`, the default), or one of
 * them picked when it opens (`auto`, least busy unless another strategy is named).
 */
export const taskAssignmentSchema = z.object({
  mode: z.enum(["claim", "auto"]),
  strategy: z.enum(["least_busy", "round_robin", "first"]).optional(),
});

/** A manager changes who a task is for. `direct` takes the audience away. */
export const updateTaskAudienceBodySchema = z
  .object({
    mode: z.enum(["direct", "claim", "auto"]),
    strategy: z.enum(["least_busy", "round_robin", "first"]).optional(),
    assignees: z.array(taskAudienceEntrySchema).max(MAX_TASK_AUDIENCE_ENTRIES).default([]),
    claimWithinHours: z.number().int().min(1).max(MAX_CLAIM_WITHIN_HOURS).nullable().optional(),
  })
  .refine((body) => body.mode === "direct" || body.assignees.length > 0, {
    message: "Name at least one person or team",
    path: ["assignees"],
  });

const createJobSharedFields = {
  ownerWorkosUserId: z.string().trim().min(1).max(256).optional(),
  title: z.string().trim().min(1).max(256).optional(),
  description: z.string().trim().max(2_048).optional(),
  kind: z.enum(["translation", "proofread"]).optional(),
  dueAt: jobDueAtSchema.optional(),
  /**
   * A task for people (proofread) that comes after this job in the same project: it waits, as
   * `queued`, until that job is done (`waiting-task.ts`).
   */
  afterJobId: z.string().trim().min(1).max(128).optional(),
  /**
   * Instead of one owner, people and teams who may claim the task: the first to claim it owns
   * it (`task-audience.ts`). Only for a post-edit or proofread task on a file.
   */
  assignees: z.array(taskAudienceEntrySchema).min(1).max(MAX_TASK_AUDIENCE_ENTRIES).optional(),
  /** With assignees: tell the creator if nobody claimed the task this many hours after it opened. */
  claimWithinHours: z.number().int().min(1).max(MAX_CLAIM_WITHIN_HOURS).optional(),
  /** With assignees: claim (the default) or assign automatically. */
  assignment: taskAssignmentSchema.optional(),
  /**
   * With afterJobId: who may not have this task: nobody, whoever owns the job it comes after, or
   * whoever owns any earlier job in its chain. `true` means `previous`.
   */
  differentReviewer: z.union([z.boolean(), z.enum(DIFFERENT_REVIEWER_MODES)]).optional(),
};

export const createJobBodySchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("string"),
    stringInput: stringTranslationJobInputSchema,
    ...createJobSharedFields,
  }),
  z.object({
    type: z.literal("file"),
    fileInput: fileTranslationJobInputSchema,
    ...createJobSharedFields,
  }),
  z.object({
    type: z.literal("keys"),
    keysInput: keysTranslationJobInputSchema,
    ...createJobSharedFields,
    // A task for people unless AI translation is asked for.
    kind: z.enum(["translation", "proofread"]).optional(),
  }),
]);

export const updateJobBodySchema = z
  .object({
    title: z.string().trim().min(1).max(256).optional(),
    description: z.string().trim().max(2_048).nullable().optional(),
    ownerWorkosUserId: z.string().trim().min(1).max(256).nullable().optional(),
    /** A vendor team to give a task to, in place of a person. */
    ownerTeamId: z.string().uuid().optional(),
    dueAt: jobDueAtSchema.nullable().optional(),
  })
  .refine(
    (body) =>
      body.title !== undefined ||
      body.description !== undefined ||
      body.ownerWorkosUserId !== undefined ||
      body.ownerTeamId !== undefined ||
      body.dueAt !== undefined,
    {
      message:
        "At least one of title, description, ownerWorkosUserId, ownerTeamId, or dueAt is required",
    },
  )
  .refine((body) => body.ownerTeamId === undefined || body.ownerWorkosUserId === undefined, {
    message: "Give a task to a person or to a vendor team, not both",
  });

/** How many jobs one bulk action may touch: a page of the jobs list. */
export const MAX_BULK_JOB_IDS = 100;

const bulkJobIdsSchema = z
  .array(z.string().trim().min(1).max(128))
  .min(1)
  .max(MAX_BULK_JOB_IDS)
  .transform((ids) => [...new Set(ids)]);

/**
 * One action on many jobs from the jobs list. `update` takes the same owner and due date fields
 * as a single job update; each job is checked on its own, so one that cannot take the change
 * fails without stopping the rest.
 */
export const bulkJobActionBodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update"),
    jobIds: bulkJobIdsSchema,
    changes: z
      .object({
        ownerWorkosUserId: z.string().trim().min(1).max(256).nullable().optional(),
        ownerTeamId: z.string().uuid().optional(),
        dueAt: jobDueAtSchema.nullable().optional(),
      })
      .refine(
        (changes) =>
          changes.ownerWorkosUserId !== undefined ||
          changes.ownerTeamId !== undefined ||
          changes.dueAt !== undefined,
        { message: "At least one of ownerWorkosUserId, ownerTeamId, or dueAt is required" },
      )
      .refine(
        (changes) => changes.ownerTeamId === undefined || changes.ownerWorkosUserId === undefined,
        { message: "Give tasks to a person or to a vendor team, not both" },
      ),
  }),
  z.object({ action: z.literal("cancel"), jobIds: bulkJobIdsSchema }),
  z.object({ action: z.literal("delete"), jobIds: bulkJobIdsSchema }),
]);

export type BulkJobActionBody = z.infer<typeof bulkJobActionBodySchema>;

export type BulkJobActionOutcome = "updated" | "cancelled" | "deleted" | "failed";

/** A vendor team's manager hands a task of the team to a person in it, or back to the team. */
export const handOutTeamTaskBodySchema = z.object({
  ownerUserId: z.string().uuid().nullable(),
});

/** Statuses counted by project `openJobCount` and listed by `open=true`. */
export const openJobStatusValues = ["queued", "running", "waiting_for_review"] as const;

/**
 * Statuses eligible for the project Overview Today queue.
 * Includes failed jobs (actionable) in addition to open statuses.
 */
export const overviewTriageJobStatusValues = [
  "waiting_for_review",
  "failed",
  "queued",
  "running",
] as const;

/** Overview "Needs you now" only includes jobs updated in this window. */
export const overviewTriageLookbackDays = 7;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function overviewTriageLookbackCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() - overviewTriageLookbackDays * MS_PER_DAY);
}

export function isWithinOverviewTriageLookback(
  updatedAt: string,
  nowMs: number = Date.now(),
): boolean {
  const updatedMs = Date.parse(updatedAt);
  return !Number.isNaN(updatedMs) && nowMs - updatedMs <= overviewTriageLookbackDays * MS_PER_DAY;
}

export const jobListQuerySchema = z.object({
  kind: z.enum(schema.jobKindEnum.enumValues).optional(),
  type: z.enum(schema.translationJobTypeEnum.enumValues).optional(),
  status: z.enum(schema.jobStatusEnum.enumValues).optional(),
  open: z.coerce.boolean().optional(),
  /** Prefer review/failed before other open jobs, keep last 7 days, then apply `limit`. */
  triage: z.coerce.boolean().optional(),
  relationship: z.enum(["assigned", "created"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const jobRecordSchema = z
  .object({
    id: z.string(),
    organizationId: z.string(),
    projectId: z.string().nullable(),
    createdByUserId: z.string().nullable(),
    ownerUserId: z.string().nullable(),
    assigneeType: z.enum(schema.jobAssigneeTypeEnum.enumValues).nullable().optional(),
    kind: z.enum(schema.jobKindEnum.enumValues),
    type: z.enum(schema.translationJobTypeEnum.enumValues).nullable(),
    status: z.enum(schema.jobStatusEnum.enumValues),
    inputPayload: z.record(z.string(), z.unknown()),
    outcomeKind: z.enum(schema.translationJobOutcomeKindEnum.enumValues).nullable(),
    outcomePayload: z.record(z.string(), z.unknown()).nullable(),
    lastError: z.string().nullable(),
    workflowRunId: z.string().nullable(),
    interactionId: z.string().nullable(),
    contextSnapshot: z.record(z.string(), z.unknown()).nullable(),
    reviewCriteria: z.string().nullable(),
    reviewTargetLocale: z.string().nullable(),
    reviewConfig: z.record(z.string(), z.unknown()).nullable(),
    syncConnectorKind: z.string().nullable(),
    syncDirection: z.string().nullable(),
    syncExternalIdentifiers: z.record(z.string(), z.unknown()).nullable(),
    assetType: z.string().nullable(),
    assetOperation: z.string().nullable(),
    assetConfig: z.record(z.string(), z.unknown()).nullable(),
    externalProviderKind: z.enum(schema.externalTmsProviderKindEnum.enumValues).nullable(),
    externalJobId: z.string().nullable(),
    externalTaskId: z.string().nullable(),
    externalStatus: z.string().nullable(),
    externalTitle: z.string().nullable(),
    externalDueDate: z.string().nullable(),
    dueAt: z.string().nullable().optional(),
    externalTargetLocales: z.array(z.string()).nullable(),
    externalAssignedUsers: z.array(z.string()).nullable(),
    externalUrl: z.string().nullable(),
    externalSyncState: z.string().nullable(),
    externalProviderPayload: z.record(z.string(), z.unknown()).nullable(),
    linkedJobId: z.string().nullable(),
    afterJobId: z.string().nullable().optional(),
    createdAt: z.string(),
    updatedAt: z.string(),
    completedAt: z.string().nullable(),
    sourceFilename: z.string().nullable().optional(),
    sourcePath: z.string().nullable().optional(),
  })
  .passthrough();

export const workspaceJobRecordSchema = jobRecordSchema.extend({
  projectName: z.string().nullable(),
});

export const jobStatusRecordSchema = z.object({
  id: z.string(),
  projectId: z.string().nullable(),
  kind: z.enum(schema.jobKindEnum.enumValues),
  type: z.enum(schema.translationJobTypeEnum.enumValues).nullable(),
  status: z.enum(schema.jobStatusEnum.enumValues),
  createdAt: z.string(),
  updatedAt: z.string(),
  completedAt: z.string().nullable(),
  lastError: z.string().nullable(),
});

export const jobResponseSchema = z.object({
  job: jobRecordSchema,
});

export const jobsResponseSchema = z.object({
  jobs: z.array(jobRecordSchema),
});

export const workspaceJobResponseSchema = z.object({
  job: workspaceJobRecordSchema,
});

export const workspaceJobsResponseSchema = z.object({
  jobs: z.array(workspaceJobRecordSchema),
});

export const jobStatusResponseSchema = z.object({
  job: jobStatusRecordSchema,
});

export type CreateJobBody = z.infer<typeof createJobBodySchema>;
export type StringTranslationJobInput = z.infer<typeof stringTranslationJobInputSchema>;
export type FileTranslationJobInput = z.infer<typeof fileTranslationJobInputSchema>;
export type JobRecord = z.infer<typeof jobRecordSchema>;
export type WorkspaceJobRecord = z.infer<typeof workspaceJobRecordSchema>;
export type JobResponse = z.infer<typeof jobResponseSchema>;
export type JobsResponse = z.infer<typeof jobsResponseSchema>;
export type WorkspaceJobResponse = z.infer<typeof workspaceJobResponseSchema>;
export type WorkspaceJobsResponse = z.infer<typeof workspaceJobsResponseSchema>;
