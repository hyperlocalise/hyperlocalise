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

import {
  contentSyncConfigSchema,
  repositoryTargetSchema,
  toolConfigSchema,
  triggerConfigSchema,
  WORKSPACE_AUTOMATION_INSTRUCTIONS_MAX_CHARS,
  WORKSPACE_AUTOMATION_NAME_MAX_CHARS,
  workspaceAutomationConfigSchema,
  workspaceAutomationModelSchema,
  workspaceAutomationSkillIdsSchema,
  workspaceAutomationStatusSchema,
} from "@/lib/agents/workspace-automation-types";
import { optionalProjectIdSchema, projectIdSchema } from "@/lib/projects/identity/project-id";

export const workspaceAutomationIdParamSchema = z.object({
  automationId: z.string().uuid(),
});

export const getWorkspaceAutomationQuerySchema = z.object({
  includePushArticles: z.string().optional(),
});

export const workspaceAutomationKnowledgeFileIdParamSchema = z.object({
  automationId: z.string().uuid(),
  knowledgeFileId: z.string().uuid(),
});

export const listWorkspaceAutomationsQuerySchema = z.object({
  status: workspaceAutomationStatusSchema.optional(),
  projectId: optionalProjectIdSchema,
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

const agentAutomationCreateFields = {
  status: workspaceAutomationStatusSchema.optional(),
  name: z.string().trim().min(1).max(WORKSPACE_AUTOMATION_NAME_MAX_CHARS),
  instructions: z.string().trim().max(WORKSPACE_AUTOMATION_INSTRUCTIONS_MAX_CHARS).default(""),
  skillIds: workspaceAutomationSkillIdsSchema.optional(),
  model: workspaceAutomationModelSchema.optional(),
  nextRunAt: z.string().datetime().nullable().optional(),
};

export const createWorkspaceAutomationBodySchema = z.union([
  z
    .object({
      status: workspaceAutomationStatusSchema.optional(),
      name: z.string().trim().min(1).max(WORKSPACE_AUTOMATION_NAME_MAX_CHARS),
      instructions: z.string().trim().max(WORKSPACE_AUTOMATION_INSTRUCTIONS_MAX_CHARS).optional(),
      model: workspaceAutomationModelSchema.optional(),
      nextRunAt: z.string().datetime().nullable().optional(),
      kind: z.literal("content_sync"),
      projectId: projectIdSchema,
      syncConfig: contentSyncConfigSchema,
      triggerConfig: triggerConfigSchema.optional(),
      repositoryTarget: repositoryTargetSchema.optional(),
      toolConfig: toolConfigSchema.optional(),
    })
    .strict(),
  workspaceAutomationConfigSchema
    .extend({
      ...agentAutomationCreateFields,
      kind: z.literal("agent").optional(),
    })
    .strict()
    // Attached skills carry the procedure, so instructions are only required without one.
    .refine((value) => value.instructions.length > 0 || (value.skillIds?.length ?? 0) > 0, {
      message: "Instructions are required when no skill is attached",
      path: ["instructions"],
    }),
]);

export const updateWorkspaceAutomationBodySchema = workspaceAutomationConfigSchema
  .partial()
  .extend({
    status: workspaceAutomationStatusSchema.optional(),
    name: z.string().trim().min(1).max(WORKSPACE_AUTOMATION_NAME_MAX_CHARS).optional(),
    instructions: z.string().trim().max(WORKSPACE_AUTOMATION_INSTRUCTIONS_MAX_CHARS).optional(),
    skillIds: workspaceAutomationSkillIdsSchema.optional(),
    model: workspaceAutomationModelSchema.optional(),
    nextRunAt: z.string().datetime().nullable().optional(),
    syncConfig: contentSyncConfigSchema.optional(),
    authorUserId: z.string().uuid().optional(),
    expectedConfigVersion: z.number().int().positive().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Expected at least one automation field",
  });

export const createWorkspaceAutomationRunBodySchema = z
  .object({
    idempotencyKey: z.string().trim().min(1).max(200),
    inputSnapshot: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export const workspaceAutomationSourceFileRunBodySchema = z
  .object({
    sourcePaths: z.array(z.string().trim().min(1).max(2048)).min(1).max(100),
  })
  .strict()
  .refine((value) => new Set(value.sourcePaths).size === value.sourcePaths.length, {
    message: "Source paths must be unique",
    path: ["sourcePaths"],
  });

export const listWorkspaceAutomationRunsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});
