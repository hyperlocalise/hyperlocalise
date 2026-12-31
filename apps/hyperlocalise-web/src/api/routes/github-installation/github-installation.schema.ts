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
import { z } from "zod";

import { syncCommitMessageSchema } from "@/lib/agents/content-sync/content-sync-types";
import { optionalProjectIdSchema } from "@/lib/projects/identity/project-id";
import { githubRepositoryAutomationSettingsSchema } from "@/lib/agents/github/github-repository-automation-settings";

export const updateRepositoriesSchema = z.object({
  enabledRepositoryIds: z.array(z.string().regex(/^\d+$/)).default([]),
});

export const searchRepositoriesSchema = z.object({
  q: z.string().max(512).optional(),
});

export const githubRepositoryIdParamSchema = z.object({
  githubRepositoryId: z.string().regex(/^\d+$/),
});

const githubRepositoryAutomationSettingsPartialSchema = z.object({
  workflows: z
    .object({
      pushSource: z
        .object({
          enabled: z.boolean().optional(),
          projectId: optionalProjectIdSchema,
        })
        .optional(),
      pullTranslations: z
        .object({
          enabled: z.boolean().optional(),
          projectId: optionalProjectIdSchema,
          commitMessage: syncCommitMessageSchema.optional(),
        })
        .optional(),
      validation: z
        .object({ enabled: z.boolean().optional(), blockOnFailure: z.boolean().optional() })
        .optional(),
    })
    .optional(),
  trigger: z
    .discriminatedUnion("mode", [
      z.object({
        mode: z.literal("scheduled"),
        cadence: z.enum(["hourly", "daily", "weekly"]),
        hourUtc: z.number().int().min(0).max(23).optional(),
        dayOfWeek: z.number().int().min(0).max(6).optional(),
        timezone: z.string().trim().min(1).max(64).optional(),
      }),
      z.object({
        mode: z.literal("push"),
        branches: z
          .array(
            z
              .string()
              .trim()
              .min(1)
              .max(255)
              .regex(/^[A-Za-z0-9._\-/*?]+$/),
          )
          .min(1)
          .max(32),
      }),
    ])
    .nullable()
    .optional(),
  statusCheck: z
    .object({
      enabled: z.boolean().optional(),
      mode: z.enum(["advisory", "blocking"]).optional(),
    })
    .optional(),
});

export const upsertGithubRepositoryAutomationSettingsBodySchema = z.object({
  settings: githubRepositoryAutomationSettingsPartialSchema,
});

export const githubRepositoryAutomationSettingsResponseSchema = z.object({
  githubRepositoryId: z.string(),
  githubInstallationRepositoryId: z.string().uuid(),
  settings: githubRepositoryAutomationSettingsSchema,
  configVersion: z.number().int().nonnegative(),
  nextRunAt: z.string().datetime().nullable(),
  stored: z
    .object({
      id: z.string().uuid(),
      updatedAt: z.string(),
    })
    .nullable(),
});

export const githubRepositoryAutomationJobRecordSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["queued", "running", "succeeded", "failed", "skipped"]),
  triggerMode: z.enum(["push", "scheduled"]),
  triggerBranch: z.string().nullable(),
  lastError: z.string().nullable(),
  skipReason: z.string().nullable(),
  resultSummary: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.string(),
  completedAt: z.string().nullable(),
});

export const githubRepositoryAutomationJobsResponseSchema = z.object({
  automationJobs: z.array(githubRepositoryAutomationJobRecordSchema),
});
