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
import { JOB_DESCRIPTION_MAX_LENGTH } from "@/lib/projects/jobs/job-description-limits";
import { DIFFERENT_REVIEWER_MODES } from "@/lib/projects/jobs/different-reviewer";
import { createHash } from "node:crypto";

import { z } from "zod";

import { projectIdSchema } from "@/lib/projects/identity/project-id";
import { pretranslationOverrideSchema } from "@/lib/projects/pretranslation-policy";
import {
  fileJobBranchSchema,
  keysTranslationJobInputSchema,
  maxTranslationMetadataEntries,
  targetLocalesSchema,
} from "@/api/routes/project/job.schema";
import { canonicalizeLocale } from "@/lib/i18n/locales";
import { supportedFileTranslationFileFormats } from "@/lib/translation/file-formats";
import {
  MAX_CLAIM_WITHIN_HOURS,
  MAX_TASK_AUDIENCE_ENTRIES,
  taskAssignmentSchema,
  taskAudienceRoleSchema,
} from "@/api/routes/project/job.schema";

const publicJobMetadataSchema = z
  .record(z.string().max(100), z.string().max(1000))
  .refine((metadata) => Object.keys(metadata).length <= maxTranslationMetadataEntries, {
    message: `metadata must contain at most ${maxTranslationMetadataEntries} entries`,
  })
  .optional();

export const maxPublicJobIdempotencyKeyLength = 255;

/**
 * The steps a file job can be made a task for a person at. Stored as the visual workflow Assign
 * task step stores them: `edit` for post-edit.
 */
export const PUBLIC_TASK_STEPS = ["translate", "post_edit", "proofread"] as const;
export type PublicTaskStep = (typeof PUBLIC_TASK_STEPS)[number];

function publicTaskAssigneeSchema() {
  const roles = z.array(taskAudienceRoleSchema).min(1).max(5).optional();
  return z.union([
    z.object({ email: z.string().trim().email().max(320), roles }).strict(),
    z.object({ teamId: z.string().uuid(), roles }).strict(),
  ]);
}

export type PublicTaskAssignee = z.infer<ReturnType<typeof publicTaskAssigneeSchema>>;

/** Fields every public job takes, whatever its input. Stored as the in-app job editor stores them. */
const createPublicJobSharedFields = {
  title: z.string().trim().min(1).max(256).optional(),
  description: z.string().trim().max(JOB_DESCRIPTION_MAX_LENGTH).optional(),
  dueAt: z.string().datetime({ offset: true }).optional(),
  ownerEmail: z.string().trim().email().max(320).optional(),
  /**
   * People (by email) and teams who may take the task, each optionally narrowed to some roles.
   * For a file task with a step, and not with `ownerEmail`.
   */
  assignees: z.array(publicTaskAssigneeSchema()).min(1).max(MAX_TASK_AUDIENCE_ENTRIES).optional(),
  /** With assignees: the first to claim it (the default), or one of them picked when it opens. */
  assignment: taskAssignmentSchema
    .extend({
      claimWithinHours: z.number().int().min(1).max(MAX_CLAIM_WITHIN_HOURS).optional(),
    })
    .strict()
    .optional(),
};

// Every object in the body is strict: a field the API does not know, such as `customFields`, or
// `step` and `after` outside `fileInput`, is refused with a 400 that names it instead of being
// dropped, as the Go public API refuses any unknown field.

export const createPublicJobBodySchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("string"),
      projectId: projectIdSchema,
      ...createPublicJobSharedFields,
      stringInput: z
        .object({
          sourceText: z.string().trim().min(1).max(100_000),
          sourceLocale: z.string().trim().min(1).max(32),
          targetLocales: targetLocalesSchema,
          metadata: publicJobMetadataSchema,
          context: z.string().max(20_000).optional(),
          maxLength: z.number().int().positive().max(100_000).optional(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      type: z.literal("file"),
      projectId: projectIdSchema,
      ...createPublicJobSharedFields,
      fileInput: z
        .object({
          sourceFileId: z.string().trim().min(1).max(128),
          fileFormat: z.enum(supportedFileTranslationFileFormats),
          sourceLocale: z.string().trim().min(1).max(32),
          targetLocales: targetLocalesSchema,
          metadata: publicJobMetadataSchema,
          branch: fileJobBranchSchema.optional(),
          // Changes to the project's pre-translation settings for this job only.
          pretranslation: pretranslationOverrideSchema.optional(),
          // With a step the job is a task for a person, not AI work.
          step: z.enum(PUBLIC_TASK_STEPS).optional(),
          // The job a task comes after: it waits until that job is marked done.
          after: z.string().trim().min(1).max(128).optional(),
          // With after: who may not own the task (`different-reviewer.ts`).
          differentReviewer: z.enum(DIFFERENT_REVIEWER_MODES).optional(),
        })
        .strict()
        .refine((input) => input.after === undefined || input.step !== undefined, {
          message: "after is for a task with a step",
          path: ["after"],
        })
        .refine((input) => input.differentReviewer === undefined || input.after !== undefined, {
          message: "differentReviewer is for a task that comes after another job",
          path: ["differentReviewer"],
        }),
    })
    .strict(),
  z
    .object({
      type: z.literal("keys"),
      projectId: projectIdSchema,
      ...createPublicJobSharedFields,
      keysInput: keysTranslationJobInputSchema
        .strict()
        .refine((input) => input.overwriteUnapproved !== true, {
          message: "overwriteUnapproved is for AI translation only",
          path: ["overwriteUnapproved"],
        })
        .refine((input) => input.pretranslation === undefined, {
          message: "pretranslation is for AI translation only",
          path: ["pretranslation"],
        })
        // Picking strings by file is the app's own option, not part of the public API yet.
        .refine((input) => input.sourceFileIds === undefined, {
          message: "Pick strings with one of stringIds, keys, or tags",
          path: ["sourceFileIds"],
        })
        .refine((input) => input.sourceVersionIds === undefined, {
          message: "Pick strings with one of stringIds, keys, or tags",
          path: ["sourceVersionIds"],
        }),
    })
    .strict(),
]);

// Printable ASCII without spaces, so keys compare exactly.
export const publicJobIdempotencyKeySchema = z
  .string()
  .min(1)
  .max(maxPublicJobIdempotencyKeyLength)
  .regex(/^[\x21-\x7e]+$/);

export const jobIdParamsSchema = z.object({
  jobId: z.string().trim().min(1).max(128),
});

export type CreatePublicJobBody = z.infer<typeof createPublicJobBodySchema>;
export type JobIdParams = z.infer<typeof jobIdParamsSchema>;

function sortedMetadata(metadata: Record<string, string> | undefined) {
  if (!metadata) {
    return undefined;
  }
  const keys = Object.keys(metadata).sort();
  if (keys.length === 0) {
    return undefined;
  }
  const sorted: Record<string, string> = {};
  for (const key of keys) {
    sorted[key] = metadata[key]!;
  }
  return sorted;
}

function hashedLocale(value: string) {
  return canonicalizeLocale(value) ?? value;
}

/**
 * SHA-256 of the create body after trimming, lowercasing `ownerEmail`,
 * normalising `dueAt` to UTC, sorting metadata keys, and (for key jobs)
 * canonicalising locales and sorting the selection, so a retry that only
 * changes those forms still matches the first request.
 */
export function hashPublicJobRequest(payload: CreatePublicJobBody) {
  const title = payload.title || undefined;
  const description = payload.description || undefined;
  const dueAt = payload.dueAt ? new Date(payload.dueAt).toISOString() : undefined;
  const ownerEmail = payload.ownerEmail?.toLowerCase() || undefined;
  const assignees = payload.assignees?.map((entry) => {
    const roles = entry.roles ? [...new Set(entry.roles)].sort() : undefined;
    return "email" in entry
      ? { email: entry.email.toLowerCase(), roles }
      : { teamId: entry.teamId.toLowerCase(), roles };
  });
  const shared = {
    title,
    description,
    dueAt,
    ownerEmail,
    assignees,
    assignment: payload.assignment,
  };

  const sorted = (values: string[] | undefined) =>
    values ? [...new Set(values)].sort() : undefined;
  const canonical =
    payload.type === "keys"
      ? {
          type: payload.type,
          projectId: payload.projectId,
          ...shared,
          keysInput: {
            sourceLocale: hashedLocale(payload.keysInput.sourceLocale),
            targetLocales: sorted(payload.keysInput.targetLocales.map(hashedLocale)),
            metadata: sortedMetadata(payload.keysInput.metadata),
            stringIds: sorted(payload.keysInput.stringIds),
            keys: sorted(payload.keysInput.keys),
            tags: sorted(payload.keysInput.tags),
            branch: payload.keysInput.branch,
          },
        }
      : payload.type === "string"
        ? {
            type: payload.type,
            projectId: payload.projectId,
            ...shared,
            stringInput: {
              sourceText: payload.stringInput.sourceText,
              sourceLocale: payload.stringInput.sourceLocale,
              targetLocales: payload.stringInput.targetLocales,
              metadata: sortedMetadata(payload.stringInput.metadata),
              context: payload.stringInput.context,
              maxLength: payload.stringInput.maxLength,
            },
          }
        : {
            type: payload.type,
            projectId: payload.projectId,
            ...shared,
            fileInput: {
              sourceFileId: payload.fileInput.sourceFileId,
              fileFormat: payload.fileInput.fileFormat,
              sourceLocale: payload.fileInput.sourceLocale,
              targetLocales: payload.fileInput.targetLocales,
              metadata: sortedMetadata(payload.fileInput.metadata),
              branch: payload.fileInput.branch,
              step: payload.fileInput.step,
              after: payload.fileInput.after,
              differentReviewer: payload.fileInput.differentReviewer,
            },
          };

  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}
