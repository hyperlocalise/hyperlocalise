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

import * as schema from "@/lib/database/schema";

export const agentRunProposalReviewStateSchema = z.enum(["pending", "accepted", "rejected"]);

export const agentRunProposalWarningsSchema = z.object({
  glossary: z.boolean().optional(),
  placeholder: z.boolean().optional(),
  format: z.boolean().optional(),
  confidence: z.boolean().optional(),
});

export const translationMemoryMatchSourceSchema = z.enum(["synced_database", "live_provider"]);

export const agentRunTranslationMemoryMatchUsageSchema = z.object({
  memoryId: z.string(),
  memoryName: z.string(),
  sourceText: z.string(),
  targetText: z.string(),
  targetLocale: z.string(),
  matchScore: z.number().nullable(),
  matchSource: translationMemoryMatchSourceSchema,
  providerKind: z.enum(schema.externalTmsProviderKindEnum.enumValues).nullable(),
  resourceId: z.string(),
  externalResourceId: z.string().nullable(),
});

export const glossaryMatchSourceSchema = z.enum(["synced_database", "live_provider"]);

export const agentRunGlossaryMatchUsageSchema = z.object({
  glossaryId: z.string(),
  glossaryName: z.string(),
  sourceTerm: z.string(),
  targetTerm: z.string(),
  targetLocale: z.string(),
  forbidden: z.boolean(),
  preferred: z.boolean(),
  matchSource: glossaryMatchSourceSchema,
  providerKind: z.enum(schema.externalTmsProviderKindEnum.enumValues).nullable(),
  resourceId: z.string(),
  externalResourceId: z.string().nullable(),
});

export const agentRunProposalItemSchema = z.object({
  itemId: z.string(),
  externalStringId: z.string(),
  key: z.string(),
  locale: z.string(),
  sourceText: z.string(),
  from: z.string(),
  to: z.string(),
  reviewState: agentRunProposalReviewStateSchema,
  changedFields: z.array(z.string()),
  warnings: agentRunProposalWarningsSchema,
  translationMemoryMatchesUsed: z.array(agentRunTranslationMemoryMatchUsageSchema).optional(),
  glossaryMatchesUsed: z.array(agentRunGlossaryMatchUsageSchema).optional(),
});

export const agentRunRecordSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  providerKind: z.enum(schema.externalTmsProviderKindEnum.enumValues),
  externalJobId: z.string(),
  externalTaskId: z.string().nullable(),
  kind: z.enum(schema.agentRunKindEnum.enumValues),
  status: z.enum(schema.agentRunStatusEnum.enumValues),
  actorUserId: z.string().uuid().nullable(),
  inputSnapshot: z.record(z.string(), z.unknown()),
  outputSummary: z.record(z.string(), z.unknown()),
  changedItems: z.array(agentRunProposalItemSchema.or(z.record(z.string(), z.unknown()))),
  warnings: z.array(z.string()),
  hyperlocaliseJobId: z.string().nullable(),
  startedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type AgentRunRecord = z.infer<typeof agentRunRecordSchema>;
