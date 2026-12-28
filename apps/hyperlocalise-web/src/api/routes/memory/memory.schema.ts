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
import { projectIdSchema } from "@/lib/projects/identity/project-id";
import {
  MEMORY_CAPABILITY_ACTIONS,
  MEMORY_CAPABILITY_REASONS,
} from "@/lib/memory/memory-capabilities";

export const memoryIdParamsSchema = z.object({
  memoryId: z.string().trim().min(1).max(128),
});

export const memoryEntryIdParamsSchema = memoryIdParamsSchema.extend({
  entryId: z.string().trim().min(1).max(128),
});

export const memoryProjectParamsSchema = memoryIdParamsSchema.extend({
  projectId: projectIdSchema,
});

export const listMemoryQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).default(0),
    projectId: projectIdSchema.optional(),
    source: z.enum(["native", "external_tms"]).optional(),
  })
  .optional();

export const createMemoryBodySchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().max(10_000).optional(),
});

export const updateMemoryBodySchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(10_000).optional(),
  })
  .refine((value) => value.name !== undefined || value.description !== undefined, {
    message: "at least one field must be provided",
  });

const isoDateTimeQuerySchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine((value) => !Number.isNaN(Date.parse(value)), {
    message: "must be an ISO-8601 datetime",
  });

export const memoryEntryReviewStatusSchema = z.enum(["approved", "pending", "rejected"]);
export const memoryEntryListSortSchema = z.enum([
  "created_at",
  "updated_at",
  "source_text",
  "target_text",
  "review_status",
  "suggested_count",
]);
export const memoryEntryListSortDirSchema = z.enum(["asc", "desc"]);

export const listMemoryEntriesQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).optional(),
    cursor: z.string().trim().min(1).max(2048).optional(),
    search: z.string().trim().max(200).optional(),
    sourceLocale: z.string().trim().max(50).optional(),
    targetLocale: z.string().trim().max(50).optional(),
    reviewStatus: memoryEntryReviewStatusSchema.optional(),
    sameAsSource: z.enum(["true"]).optional(),
    origin: z.string().trim().min(1).max(100).optional(),
    provider: z.string().trim().min(1).max(100).optional(),
    createdByUserId: z.string().uuid().optional(),
    modifiedFrom: isoDateTimeQuerySchema.optional(),
    modifiedTo: isoDateTimeQuerySchema.optional(),
    importBatchId: z.string().uuid().optional(),
    sort: memoryEntryListSortSchema.optional(),
    sortDir: memoryEntryListSortDirSchema.optional(),
  })
  .superRefine((query, ctx) => {
    if (
      query.modifiedFrom &&
      query.modifiedTo &&
      Date.parse(query.modifiedFrom) > Date.parse(query.modifiedTo)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["modifiedFrom"],
        message: "modifiedFrom must be before or equal to modifiedTo",
      });
    }
  })
  .optional();

export const createMemoryEntryBodySchema = z.object({
  sourceLocale: z.string().trim().min(1).max(50),
  targetLocale: z.string().trim().min(1).max(50),
  sourceText: z.string().trim().min(1).max(100_000),
  targetText: z.string().trim().min(1).max(100_000),
  matchScore: z.number().int().min(0).max(100).optional().default(100),
});

export const updateMemoryEntryBodySchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    sourceLocale: z.string().trim().min(1).max(50).optional(),
    targetLocale: z.string().trim().min(1).max(50).optional(),
    sourceText: z.string().trim().min(1).max(100_000).optional(),
    targetText: z.string().trim().min(1).max(100_000).optional(),
    matchScore: z.number().int().min(0).max(100).optional(),
    reviewStatus: memoryEntryReviewStatusSchema.optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .refine(
    (value) =>
      value.sourceLocale !== undefined ||
      value.targetLocale !== undefined ||
      value.sourceText !== undefined ||
      value.targetText !== undefined ||
      value.matchScore !== undefined ||
      value.reviewStatus !== undefined ||
      value.metadata !== undefined,
    { message: "at least one field must be provided" },
  );

export const promoteMemoryFromProjectBodySchema = z.object({
  projectId: projectIdSchema,
  sourceLocale: z.string().trim().min(1).max(50),
  targetLocale: z.string().trim().max(50).optional(),
  sourcePath: z.string().trim().min(1).max(2048).optional(),
});

export const memoryEntryReviewSummarySchema = z.object({
  pending: z.number().int().nonnegative(),
  rejected: z.number().int().nonnegative(),
  sameAsSource: z.number().int().nonnegative(),
});

export const memoryEntryReviewSummaryResponseSchema = z.object({
  reviewSummary: memoryEntryReviewSummarySchema,
});

export const memoryEntryBulkReviewResponseSchema = z.object({
  bulkReview: z.object({
    updated: z.number().int().nonnegative(),
  }),
});

export const memoryEntryBulkDeleteResponseSchema = z.object({
  bulkDelete: z.object({
    deleted: z.number().int().nonnegative(),
  }),
});

export const listMemoryImportAttemptsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().trim().min(1).max(2048).optional(),
});

export const attachMemoryProjectBodySchema = z.object({
  projectId: projectIdSchema,
  priority: z.number().int().min(0).max(10_000).optional().default(0),
  writable: z.boolean().optional(),
});

export const memoryRecordSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  createdByUserId: z.string().nullable(),
  name: z.string(),
  description: z.string(),
  status: z.string(),
  source: z.enum(["native", "external_tms"]),
  externalProviderKind: z.enum(schema.externalTmsProviderKindEnum.enumValues).nullable(),
  externalProjectId: z.string().nullable(),
  externalMemoryId: z.string().nullable(),
  localeCoverage: z.array(z.string()),
  sourceLocales: z.array(z.string()).optional(),
  /** The source language chosen for it, or the one most entries have; null when not known. */
  sourceLocale: z.string().nullable().optional(),
  targetLocales: z.array(z.string()).optional(),
  segmentCount: z.number().int().nullable(),
  syncState: z.string().nullable(),
  capabilityMode: z.enum(["live_search", "synced_import", "reference_only"]).nullable(),
  segmentCapabilities: z.record(z.string(), z.unknown()),
  externalUrl: z.string().nullable(),
  lastSyncedAt: z.string().datetime().nullable(),
  lastSyncErrorAt: z.string().datetime().nullable(),
  lastSyncErrorMessage: z.string().nullable(),
  projectCount: z.number().int().nonnegative().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  resourceKind: z.enum(["native", "synced", "live_provider", "reference_only"]).optional(),
  capabilities: z
    .record(
      z.enum(MEMORY_CAPABILITY_ACTIONS),
      z.object({
        allowed: z.boolean(),
        reason: z.enum(MEMORY_CAPABILITY_REASONS).nullable(),
      }),
    )
    .optional(),
});

export const memoryResponseSchema = z.object({
  memory: memoryRecordSchema,
});

export const memoryEntryRecordSchema = z.object({
  id: z.string(),
  memoryId: z.string(),
  sourceLocale: z.string(),
  targetLocale: z.string(),
  sourceText: z.string(),
  targetText: z.string(),
  matchScore: z.number().int(),
  provenance: z.string(),
  reviewStatus: z.string(),
  version: z.number().int(),
  externalKey: z.string().nullable(),
  createdByUserId: z.string().nullable(),
  modifiedByUserId: z.string().nullable(),
  reviewedByUserId: z.string().nullable(),
  importBatchId: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  reviewedAt: z.string().datetime().nullable(),
  /** How often the entry was suggested since counting began. Left out by an older go-svc. */
  suggestedCount: z.number().int().optional(),
  lastSuggestedAt: z.string().datetime().optional(),
});

/** Since when suggestions are counted. Null until the first one. */
export const memoryEntryUsageInfoSchema = z.object({
  countedSince: z.string().datetime().nullable(),
  /** When entries with no suggestion in six months can first be told. */
  unusedKnownFrom: z.string().datetime().nullable(),
});

export const memoryEntryTextsSchema = z.object({
  sourceLocale: z.string(),
  targetLocale: z.string(),
  sourceText: z.string(),
  targetText: z.string(),
});

export const memoryEntryActorSchema = z.object({
  userId: z.string().nullable(),
  displayName: z.string().nullable(),
  at: z.string().datetime().nullable(),
  source: z.enum(["created", "modified", "reviewed", "imported", "provider"]),
});

export const memoryEntryProvenanceSchema = z.object({
  origin: z.string(),
  provider: z.string().nullable(),
  importBatchId: z.string().nullable(),
  context: z.string().nullable(),
  created: memoryEntryActorSchema,
  modified: memoryEntryActorSchema,
  reviewed: memoryEntryActorSchema,
  imported: memoryEntryActorSchema,
  providerSupplied: memoryEntryActorSchema,
});

export const memoryEntryVariantRecordSchema = z.object({
  id: z.string(),
  sourceLocale: z.string(),
  targetLocale: z.string(),
  sourceText: z.string(),
  targetText: z.string(),
  context: z.string().nullable(),
  reviewStatus: z.string(),
});

export const memoryEntryAuditEventRecordSchema = z.object({
  id: z.string(),
  eventType: z.enum(["created", "updated", "reviewed", "imported", "synced"]),
  actorKind: z.enum(["user", "import", "provider", "system"]),
  actorUserId: z.string().nullable(),
  actorDisplayName: z.string().nullable(),
  version: z.number().int(),
  changedFields: z.array(z.string()),
  attributes: z.record(z.string(), z.unknown()),
  occurredAt: z.string().datetime(),
  /** The entry's texts around a change of them, where they are known. */
  before: memoryEntryTextsSchema.nullish(),
  after: memoryEntryTextsSchema.nullish(),
  /** The entry can get the texts of this version back. */
  restorable: z.boolean().optional(),
});

export const memoryEntryCapabilitiesSchema = z.object({
  canEdit: z.boolean(),
  readOnlyReason: z.enum(["external_tms", "reference_only"]).nullable(),
});

export const memoryEntryResponseSchema = z.object({
  memoryEntry: memoryEntryRecordSchema,
});

export const memoryEntryDetailResponseSchema = z.object({
  memoryEntry: memoryEntryRecordSchema,
  provenance: memoryEntryProvenanceSchema,
  variants: z.array(memoryEntryVariantRecordSchema),
  auditEvents: z.array(memoryEntryAuditEventRecordSchema),
  capabilities: memoryEntryCapabilitiesSchema,
  usage: memoryEntryUsageInfoSchema.optional(),
});

export const memoryProjectRecordSchema = z.object({
  projectId: z.string(),
  projectName: z.string(),
  priority: z.number().int(),
  /** Whether the project writes its approved translations and job drafts into the memory. */
  writable: z.boolean(),
  role: z.enum(["working", "master", "reference"]),
  /** A Master TM promotes approved translations when a task chain finishes. */
  autoPromote: z.boolean(),
  /** Points taken off the memory's match scores in this project. */
  matchPenalty: z.number().int(),
  sourceLocale: z.string().nullable(),
  targetLocales: z.array(z.string()),
  /** Every memory the project uses, first the one that wins. */
  memories: z
    .array(z.object({ memoryId: z.string(), name: z.string(), priority: z.number().int() }))
    .optional(),
});

export const memoriesResponseSchema = z.object({
  memories: z.array(memoryRecordSchema),
  total: z.number().int().nonnegative(),
});

export const memoryEntryPaginationSchema = z.object({
  limit: z.number().int().positive(),
  returned: z.number().int().nonnegative(),
  hasMore: z.boolean(),
});

export const memoryEntriesResponseSchema = z.object({
  memoryEntries: z.array(memoryEntryRecordSchema),
  nextCursor: z.string().nullable(),
  total: z.number().int().nonnegative(),
  pagination: memoryEntryPaginationSchema,
  usage: memoryEntryUsageInfoSchema.optional(),
});

export const memoryProjectsResponseSchema = z.object({
  projects: z.array(memoryProjectRecordSchema),
});

export const memoryImportIssueSchema = z.object({
  severity: z.enum(["warning", "error"]),
  code: z.string(),
  message: z.string(),
  unitIndex: z.number().int().optional(),
  tuid: z.string().optional(),
});

export const memoryImportReportSchema = z.object({
  totalRead: z.number().int().nonnegative(),
  created: z.number().int().nonnegative(),
  updated: z.number().int().nonnegative(),
  variantCreated: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  warned: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  issues: z.array(memoryImportIssueSchema),
  headerSrclang: z.string().optional(),
  truncatedIssues: z.boolean(),
});

export const memoryImportAttemptStatusSchema = z.enum([
  "upload_pending",
  "queued",
  "running",
  "preview_completed",
  "completed",
  "partially_successful",
  "failed",
]);

export const memoryImportAttemptCountsSchema = memoryImportReportSchema.omit({
  issues: true,
  headerSrclang: true,
  truncatedIssues: true,
});

export const memoryExportAttemptCountsSchema = z.object({
  entries: z.number().int().nonnegative(),
});

export const memoryInterchangeAttemptCountsSchema = z.union([
  memoryImportAttemptCountsSchema,
  memoryExportAttemptCountsSchema,
]);

export const memoryImportAttemptRecordSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  memoryId: z.string().uuid(),
  createdByUserId: z.string().uuid().nullable(),
  actorDisplayName: z.string().nullable(),
  operation: z.enum(["import", "export"]),
  status: memoryImportAttemptStatusSchema,
  importBatchId: z.string().uuid(),
  format: z.enum(["csv", "tmx", "xliff", "xlsx"]),
  options: z.record(z.string(), z.unknown()),
  sourceFilename: z.string().nullable(),
  sourceByteSize: z.number().int().nonnegative().nullable(),
  sourceSha256: z.string().length(64).nullable(),
  counts: memoryInterchangeAttemptCountsSchema.nullable(),
  resultFilename: z.string().nullable(),
  resultReady: z.boolean(),
  headerSrclang: z.string().nullable(),
  diagnosticsTruncated: z.boolean(),
  diagnosticsAvailability: z.enum(["available", "expired"]),
  diagnosticsExpiresAt: z.string().datetime().nullable(),
  retentionPolicy: z.literal("indefinite"),
  failureCode: z.string().nullable(),
  failureMessage: z.string().nullable(),
  createdAt: z.string().datetime(),
  completedAt: z.string().datetime().nullable(),
});

export const memoryImportAttemptsResponseSchema = z.object({
  memoryImportAttempts: z.array(memoryImportAttemptRecordSchema),
  nextCursor: z.string().nullable(),
  total: z.number().int().nonnegative(),
  pagination: memoryEntryPaginationSchema,
});

export const memoryImportAttemptResponseSchema = z.object({
  memoryImportAttempt: memoryImportAttemptRecordSchema,
  diagnostics: z.array(memoryImportIssueSchema),
});

export type MemoryIdParams = z.infer<typeof memoryIdParamsSchema>;
export type MemoryEntryIdParams = z.infer<typeof memoryEntryIdParamsSchema>;
export type MemoryProjectParams = z.infer<typeof memoryProjectParamsSchema>;
export type ListMemoryQuery = z.infer<typeof listMemoryQuerySchema>;
export type ListMemoryEntriesQuery = z.infer<typeof listMemoryEntriesQuerySchema>;
export type CreateMemoryBody = z.infer<typeof createMemoryBodySchema>;
export type UpdateMemoryBody = z.infer<typeof updateMemoryBodySchema>;
export type CreateMemoryEntryBody = z.infer<typeof createMemoryEntryBodySchema>;
export type UpdateMemoryEntryBody = z.infer<typeof updateMemoryEntryBodySchema>;
export type PromoteMemoryFromProjectBody = z.infer<typeof promoteMemoryFromProjectBodySchema>;
export type MemoryEntryReviewSummary = z.infer<typeof memoryEntryReviewSummarySchema>;
export type MemoryEntryReviewSummaryResponse = z.infer<
  typeof memoryEntryReviewSummaryResponseSchema
>;
export type MemoryEntryBulkReviewResponse = z.infer<typeof memoryEntryBulkReviewResponseSchema>;
export type MemoryEntryBulkDeleteResponse = z.infer<typeof memoryEntryBulkDeleteResponseSchema>;
export type ListMemoryImportAttemptsQuery = z.infer<typeof listMemoryImportAttemptsQuerySchema>;
export type MemoryImportReport = z.infer<typeof memoryImportReportSchema>;
export type MemoryImportAttemptRecord = z.infer<typeof memoryImportAttemptRecordSchema>;
export type MemoryImportAttemptsResponse = z.infer<typeof memoryImportAttemptsResponseSchema>;
export type MemoryImportAttemptResponse = z.infer<typeof memoryImportAttemptResponseSchema>;
export type AttachMemoryProjectBody = z.infer<typeof attachMemoryProjectBodySchema>;
export type MemoryRecord = z.infer<typeof memoryRecordSchema>;
export type MemoryResponse = z.infer<typeof memoryResponseSchema>;
export type MemoryEntryRecord = z.infer<typeof memoryEntryRecordSchema>;
export type MemoryEntryUsageInfo = z.infer<typeof memoryEntryUsageInfoSchema>;
export type MemoryEntryActor = z.infer<typeof memoryEntryActorSchema>;
export type MemoryEntryResponse = z.infer<typeof memoryEntryResponseSchema>;
export type MemoryEntryDetailResponse = z.infer<typeof memoryEntryDetailResponseSchema>;
export type MemoryEntryProvenance = z.infer<typeof memoryEntryProvenanceSchema>;
export type MemoryEntryVariantRecord = z.infer<typeof memoryEntryVariantRecordSchema>;
export type MemoryEntryAuditEventRecord = z.infer<typeof memoryEntryAuditEventRecordSchema>;
export type MemoriesResponse = z.infer<typeof memoriesResponseSchema>;
export type MemoryEntriesResponse = z.infer<typeof memoryEntriesResponseSchema>;
export type MemoryProjectRecord = z.infer<typeof memoryProjectRecordSchema>;
export type MemoryProjectsResponse = z.infer<typeof memoryProjectsResponseSchema>;
