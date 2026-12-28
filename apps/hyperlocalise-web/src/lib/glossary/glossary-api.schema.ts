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
import { PROJECT_ICON_COLORS } from "@/packages/projects/choosing-project-icons/project-icon";
import { z } from "zod";

import { projectIdSchema } from "@/lib/projects/identity/project-id";
import { localeInputSchema } from "@/lib/i18n/locales";
import {
  glossaryGenderValues,
  glossaryPartOfSpeechValues,
  glossaryTermStatusValues,
  glossaryTermTypeValues,
  glossaryTermUsageStatusValues,
} from "@/lib/glossary/glossary-term-properties";

const queryBooleanSchema = z
  .union([z.boolean(), z.enum(["true", "false"])])
  .transform((value) => value === true || value === "true");

export const glossaryPartOfSpeechSchema = z.enum(glossaryPartOfSpeechValues);
export const glossaryGenderSchema = z.enum(glossaryGenderValues);
export const glossaryTermTypeSchema = z.enum(glossaryTermTypeValues);
export const glossaryTermStatusSchema = z.enum(glossaryTermStatusValues);
export const glossaryTermUsageStatusSchema = z.enum(glossaryTermUsageStatusValues);

export const glossaryIdParamsSchema = z.object({
  glossaryId: z.string().trim().min(1).max(128),
});

export const glossaryConceptIdParamsSchema = glossaryIdParamsSchema.extend({
  conceptId: z.string().trim().min(1).max(128),
});

export const glossaryConceptTermIdParamsSchema = glossaryConceptIdParamsSchema.extend({
  termId: z.string().trim().min(1).max(128),
});

export const glossaryConceptGetQuerySchema = z.object({
  includeTerms: queryBooleanSchema.default(true),
});

export const glossaryProjectParamsSchema = glossaryIdParamsSchema.extend({
  projectId: projectIdSchema,
});

export const listGlossaryQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).default(0),
    search: z.string().trim().max(200).optional(),
    source: z.enum(["native", "external_tms"]).optional(),
    provider: z.enum(["crowdin", "smartling", "phrase", "lokalise"]).optional(),
    resourceType: z.enum(["glossary", "term_base"]).optional(),
    sync: z.enum(["synced", "stale", "syncing", "error"]).optional(),
  })
  .optional();

export const glossaryReviewStatusSchema = z.enum([
  "proposed",
  "approved",
  "rejected",
  "superseded",
]);

export const glossaryTermPageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().trim().max(2_000).optional(),
  search: z.string().trim().max(200).optional(),
  locale: localeInputSchema.optional(),
  termReviewStatus: z.string().trim().min(1).max(50).optional(),
  linguisticStatus: glossaryTermStatusSchema.optional(),
  provenance: z.enum(["manual", "sync"]).optional(),
  caseSensitive: queryBooleanSchema.optional(),
  forbidden: queryBooleanSchema.optional(),
  partOfSpeech: glossaryPartOfSpeechSchema.optional(),
  termType: glossaryTermTypeSchema.optional(),
  createdByUserId: z.string().uuid().optional(),
  reviewedByUserId: z.string().uuid().optional(),
  importBatchId: z.string().uuid().optional(),
  modifiedFrom: z.string().datetime().optional(),
  modifiedTo: z.string().datetime().optional(),
  includeArchived: queryBooleanSchema.default(false),
  sort: z.enum(["created_at", "updated_at", "term", "locale"]).default("updated_at"),
  sortDir: z.enum(["asc", "desc"]).default("desc"),
});

export const glossaryHistoryQuerySchema = z.object({
  conceptId: z.string().uuid().optional(),
  termId: z.string().uuid().optional(),
  cursor: z.string().trim().max(2_000).optional(),
  search: z.string().trim().max(200).optional(),
  eventType: z.string().trim().min(1).max(80).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const glossaryControlLevelSchema = z.enum(["org", "team"]);

export const createGlossaryBodySchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    description: z.string().max(10_000).optional(),
    sourceLocale: localeInputSchema,
    controlLevel: glossaryControlLevelSchema.optional(),
    teamId: z.string().uuid().optional(),
    projectIds: z.array(projectIdSchema).max(100).optional(),
    // Keep accepting the original single-project payload for API compatibility.
    projectId: projectIdSchema.optional(),
  })
  .superRefine((value, ctx) => {
    const projectIds = value.projectIds ?? (value.projectId ? [value.projectId] : []);
    if (new Set(projectIds).size !== projectIds.length) {
      ctx.addIssue({
        code: "custom",
        message: "projectIds must be unique",
        path: ["projectIds"],
      });
    }
    if (value.teamId && value.controlLevel !== "team") {
      ctx.addIssue({
        code: "custom",
        message: "teamId is only allowed for team glossaries",
        path: ["teamId"],
      });
    }
  });

export const updateGlossaryBodySchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(10_000).optional(),
    sourceLocale: localeInputSchema.optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined ||
      value.description !== undefined ||
      value.sourceLocale !== undefined,
    {
      message: "at least one field must be provided",
    },
  );

const glossaryExportLocalesSchema = z.preprocess((value) => {
  if (value === undefined) return undefined;
  return Array.isArray(value) ? value : [value];
}, z.array(localeInputSchema).max(100).optional());

export const glossaryExportQuerySchema = z.object({
  format: z.enum(["csv", "tbx", "xlsx"]).default("tbx"),
  scope: z.enum(["complete", "filtered"]).default("complete"),
  search: z.string().trim().max(200).optional(),
  locale: localeInputSchema.optional(),
  locales: glossaryExportLocalesSchema,
  reviewStatus: glossaryReviewStatusSchema.optional(),
  termReviewStatus: z.string().trim().min(1).max(50).optional(),
  linguisticStatus: glossaryTermStatusSchema.optional(),
  partOfSpeech: glossaryPartOfSpeechSchema.optional(),
  termType: glossaryTermTypeSchema.optional(),
  gender: glossaryGenderSchema.optional(),
  provenance: z.enum(["manual", "sync"]).optional(),
  forbidden: queryBooleanSchema.optional(),
  createdByUserId: z.string().uuid().optional(),
  modifiedFrom: z.string().datetime().optional(),
});

export const createGlossaryConceptTermBodySchema = z.object({
  locale: localeInputSchema,
  term: z.string().trim().min(1).max(1_000),
  partOfSpeech: glossaryPartOfSpeechSchema.optional(),
  note: z.string().max(10_000).optional(),
  gender: glossaryGenderSchema.nullable().optional(),
  termType: glossaryTermTypeSchema.nullable().optional(),
  url: z.string().url().max(2_000).nullable().optional().or(z.literal("")),
  lemma: z.string().max(1_000).nullable().optional(),
  pronunciation: z.string().max(200).nullable().optional(),
  status: glossaryTermStatusSchema.optional().default("draft"),
  description: z.string().max(10_000).optional(),
  /** Left out, the glossary's default applies. */
  caseSensitive: z.boolean().optional(),
  includeWordForms: z.boolean().optional(),
  forbidden: z.boolean().optional().default(false),
});

/** A picture stored with the glossary (`file_…`), or an address on another site. */
const glossaryFigureSchema = z.union([
  z.string().url().max(2_000),
  z.string().regex(/^file_[A-Za-z0-9-]+$/),
  z.literal(""),
]);

export const createGlossaryConceptBodySchema = z.object({
  primaryTerm: z.string().trim().min(1).max(1_000),
  subject: z.string().max(200).optional(),
  definition: z.string().max(10_000).optional(),
  translatable: z.boolean().optional().default(true),
  note: z.string().max(10_000).optional(),
  figure: glossaryFigureSchema.nullable().optional(),
  url: z.string().url().max(2_000).optional().or(z.literal("")),
  terms: z.array(createGlossaryConceptTermBodySchema).max(1_000).optional(),
});

export const upsertGlossaryConceptTermBodySchema = z.object({
  id: z.string().trim().min(1).max(128).optional(),
  locale: localeInputSchema,
  term: z.string().trim().min(1).max(1_000),
  partOfSpeech: glossaryPartOfSpeechSchema.optional(),
  note: z.string().max(10_000).optional(),
  gender: glossaryGenderSchema.nullable().optional(),
  termType: glossaryTermTypeSchema.nullable().optional(),
  url: z.string().url().max(2_000).nullable().optional().or(z.literal("")),
  lemma: z.string().max(1_000).nullable().optional(),
  pronunciation: z.string().max(200).nullable().optional(),
  status: glossaryTermStatusSchema.optional(),
  description: z.string().max(10_000).optional(),
  caseSensitive: z.boolean().optional(),
  includeWordForms: z.boolean().optional(),
  forbidden: z.boolean().optional(),
});

export const updateGlossaryConceptBodySchema = z
  .object({
    primaryTerm: z.string().trim().min(1).max(1_000).optional(),
    subject: z.string().max(200).optional(),
    definition: z.string().max(10_000).optional(),
    translatable: z.boolean().optional(),
    note: z.string().max(10_000).optional(),
    figure: glossaryFigureSchema.nullable().optional(),
    url: z.string().url().max(2_000).optional().or(z.literal("")),
    preserveOmittedTerms: z.boolean().optional(),
    deletedTermIds: z.array(z.string().trim().min(1).max(128)).max(1_000).optional(),
    terms: z.array(upsertGlossaryConceptTermBodySchema).max(1_000).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "at least one field must be provided",
  });

export const updateGlossaryConceptTermBodySchema = z
  .object({
    locale: localeInputSchema.optional(),
    term: z.string().trim().min(1).max(1_000).optional(),
    partOfSpeech: glossaryPartOfSpeechSchema.optional(),
    note: z.string().max(10_000).optional(),
    gender: glossaryGenderSchema.nullable().optional(),
    termType: glossaryTermTypeSchema.nullable().optional(),
    url: z.string().url().max(2_000).nullable().optional().or(z.literal("")),
    lemma: z.string().max(1_000).nullable().optional(),
    pronunciation: z.string().max(200).nullable().optional(),
    status: glossaryTermStatusSchema.optional(),
    description: z.string().max(10_000).optional(),
    caseSensitive: z.boolean().optional(),
    forbidden: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "at least one field must be provided",
  });

export const attachGlossaryProjectBodySchema = z.object({
  projectId: projectIdSchema,
  priority: z.number().int().min(0).max(10_000).optional().default(0),
});

const projectIconSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("icon"), name: z.string(), color: z.enum(PROJECT_ICON_COLORS) }),
  z.object({ type: z.literal("emoji"), emoji: z.string(), color: z.enum(PROJECT_ICON_COLORS) }),
]);

export const glossaryRecordSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  createdByUserId: z.string().nullable(),
  name: z.string(),
  description: z.string(),
  sourceLocale: z.string(),
  targetLocale: z.string().nullable(),
  status: z.string(),
  source: z.enum(["native", "external_tms"]),
  controlLevel: glossaryControlLevelSchema,
  teamId: z.string().uuid().nullable(),
  teamName: z.string().nullable().optional(),
  externalProviderKind: z.enum(["crowdin", "smartling", "phrase", "lokalise"]).nullable(),
  externalProjectId: z.string().nullable(),
  externalResourceType: z.enum(["glossary", "term_base"]).nullable(),
  externalGlossaryId: z.string().nullable(),
  localeCoverage: z.array(z.string()),
  languages: z.array(
    z.object({
      locale: z.string(),
      name: z.string(),
      isSource: z.boolean(),
    }),
  ),
  termCount: z.number().int().nullable(),
  projectCount: z.number().int().optional(),
  defaultIncludeWordForms: z.boolean().optional(),
  defaultCaseSensitive: z.boolean().optional(),
  requiredLocales: z.array(z.string()).optional(),
  allowProposals: z.boolean().optional(),
  icon: projectIconSchema.nullable().optional(),
  updatedByUserId: z.string().nullable().optional(),
  updatedByName: z.string().nullable().optional(),
  syncState: z.string().nullable(),
  termCapabilities: z.record(z.string(), z.unknown()),
  externalUrl: z.string().nullable(),
  lastSyncedAt: z.string().datetime().nullable(),
  lastSyncErrorAt: z.string().datetime().nullable(),
  lastSyncErrorMessage: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const glossaryConceptTermRecordSchema = z.object({
  id: z.string(),
  glossaryId: z.string(),
  conceptId: z.string(),
  locale: z.string(),
  term: z.string(),
  isPrimary: z.boolean(),
  description: z.string(),
  note: z.string(),
  partOfSpeech: z.string(),
  gender: glossaryGenderSchema.nullable(),
  termType: glossaryTermTypeSchema.nullable(),
  url: z.string().nullable().optional(),
  lemma: z.string().nullable().optional(),
  pronunciation: z.string().nullable().optional(),
  status: glossaryTermStatusSchema,
  caseSensitive: z.boolean(),
  includeWordForms: z.boolean().optional(),
  forbidden: z.boolean(),
  provenance: z.string(),
  externalKey: z.string().nullable().optional(),
  reviewStatus: z.string(),
  externalUserId: z.string().nullable().optional(),
  externalCreatedAt: z.string().datetime().nullable().optional(),
  externalUpdatedAt: z.string().datetime().nullable().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const glossaryConceptRecordSchema = z.object({
  id: z.string(),
  glossaryId: z.string(),
  primaryTerm: z.string(),
  subject: z.string(),
  definition: z.string(),
  translatable: z.boolean(),
  note: z.string(),
  url: z.string().nullable(),
  figure: z.string().nullable().optional(),
  externalKey: z.string().nullable().optional(),
  externalUserId: z.string().nullable().optional(),
  languageDetails: z
    .array(
      z.object({
        locale: z.string(),
        userId: z.number().int().nullable(),
        definition: z.string(),
        note: z.string(),
        createdAt: z.string().datetime().nullable(),
        updatedAt: z.string().datetime().nullable(),
      }),
    )
    .optional(),
  externalCreatedAt: z.string().datetime().nullable().optional(),
  externalUpdatedAt: z.string().datetime().nullable().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  terms: z.array(glossaryConceptTermRecordSchema),
});

export const glossaryProjectRecordSchema = z.object({
  projectId: z.string(),
  projectName: z.string(),
  priority: z.number().int(),
  sourceLocale: z.string().nullable(),
  targetLocales: z.array(z.string()),
  externalUrl: z.string().url().nullable(),
  /** Every glossary the project uses, highest priority first. */
  glossaries: z
    .array(
      z.object({
        glossaryId: z.string(),
        name: z.string(),
        priority: z.number().int(),
        localeCoverage: z.array(z.string()),
        icon: projectIconSchema.nullable().optional(),
      }),
    )
    .optional(),
});

export const glossaryResponseSchema = z.object({
  glossary: glossaryRecordSchema,
  canContribute: z.boolean(),
  canPropose: z.boolean().optional(),
  canReview: z.boolean().optional(),
  missingRequiredLocaleCount: z.number().int().nonnegative().optional(),
  proposalCount: z.number().int().nonnegative().optional(),
});

export const glossariesResponseSchema = z.object({
  glossaries: z.array(glossaryRecordSchema),
  total: z.number().int().nonnegative(),
  /** Glossaries the reader can see before any filter. */
  unfilteredTotal: z.number().int().nonnegative().optional(),
});

export const glossaryProjectsResponseSchema = z.object({
  projects: z.array(glossaryProjectRecordSchema),
});

export const glossaryConceptResponseSchema = z.object({
  concept: glossaryConceptRecordSchema,
});

export const glossaryConceptsResponseSchema = z.object({
  concepts: z.array(glossaryConceptRecordSchema),
  total: z.number().int().nonnegative(),
});

export const glossaryConceptSummarySchema = z.object({
  id: z.string(),
  glossaryId: z.string(),
  primaryTerm: z.string(),
  subject: z.string(),
  definition: z.string(),
  reviewStatus: glossaryReviewStatusSchema,
  termCount: z.number().int().nonnegative(),
  localeCount: z.number().int().nonnegative(),
  terms: z.array(
    z.object({
      id: z.string(),
      locale: z.string(),
      term: z.string(),
      status: z.string(),
      forbidden: z.boolean(),
      reviewStatus: z.string(),
    }),
  ),
  archivedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const glossaryConceptPageResponseSchema = z.object({
  concepts: z.array(glossaryConceptSummarySchema),
  nextCursor: z.string().nullable(),
  total: z.number().int().nonnegative(),
  /** Concepts in the glossary with at least one term in each usage status, ignoring filters. */
  usageStatusCounts: z.record(glossaryTermUsageStatusSchema, z.number().int().nonnegative()),
  pagination: z.object({
    limit: z.number().int().positive(),
    returned: z.number().int().nonnegative(),
    hasMore: z.boolean(),
  }),
});

export const glossaryConceptAuthorsResponseSchema = z.object({
  authors: z.array(
    z.object({
      userId: z.string(),
      displayName: z.string(),
    }),
  ),
});

export const glossaryTermPageResponseSchema = z.object({
  terms: z.array(glossaryConceptTermRecordSchema),
  nextCursor: z.string().nullable(),
  total: z.number().int().nonnegative(),
  pagination: z.object({
    limit: z.number().int().positive(),
    returned: z.number().int().nonnegative(),
    hasMore: z.boolean(),
  }),
});

export const glossaryHistoryChangeSchema = z.object({
  field: z.string(),
  before: z.unknown(),
  after: z.unknown(),
});

export const glossaryHistoryEventSchema = z.object({
  id: z.string().uuid(),
  conceptId: z.string().uuid().nullable(),
  termId: z.string().uuid().nullable(),
  eventType: z.string(),
  actorKind: z.string(),
  actorUserId: z.string().uuid().nullable(),
  actorCredentialId: z.string().nullable(),
  actorDisplayName: z.string(),
  version: z.number().int(),
  reason: z.string().nullable(),
  changedFields: z.array(z.string()),
  changes: z.array(glossaryHistoryChangeSchema),
  attributes: z.record(z.string(), z.unknown()),
  category: z.string().optional(),
  actorAvatarUrl: z.string().nullable().optional(),
  primaryTerm: z.string().nullable().optional(),
  term: z.string().nullable().optional(),
  locale: z.string().nullable().optional(),
  conceptExists: z.boolean().optional(),
  restorable: z.boolean().optional(),
  versionRestorable: z.boolean().optional(),
  occurredAt: z.string().datetime(),
});

export const glossaryHistoryPageResponseSchema = z.object({
  events: z.array(glossaryHistoryEventSchema),
  nextCursor: z.string().nullable(),
  pagination: z.object({
    limit: z.number().int().positive(),
    returned: z.number().int().nonnegative(),
    hasMore: z.boolean(),
  }),
});

export const glossaryConceptTermResponseSchema = z.object({
  term: glossaryConceptTermRecordSchema,
});

export const glossaryConceptTermsResponseSchema = z.object({
  terms: z.array(glossaryConceptTermRecordSchema),
  total: z.number().int().nonnegative(),
});

export type GlossaryIdParams = z.infer<typeof glossaryIdParamsSchema>;
export type GlossaryConceptIdParams = z.infer<typeof glossaryConceptIdParamsSchema>;
export type GlossaryConceptTermIdParams = z.infer<typeof glossaryConceptTermIdParamsSchema>;
export type GlossaryConceptGetQuery = z.infer<typeof glossaryConceptGetQuerySchema>;
export type GlossaryProjectParams = z.infer<typeof glossaryProjectParamsSchema>;
export type ListGlossaryQuery = z.infer<typeof listGlossaryQuerySchema>;
export type GlossaryTermPageQuery = z.infer<typeof glossaryTermPageQuerySchema>;
export type GlossaryHistoryQuery = z.infer<typeof glossaryHistoryQuerySchema>;
export type CreateGlossaryBody = z.infer<typeof createGlossaryBodySchema>;
export type UpdateGlossaryBody = z.infer<typeof updateGlossaryBodySchema>;
export type GlossaryExportQuery = z.infer<typeof glossaryExportQuerySchema>;
export type AttachGlossaryProjectBody = z.infer<typeof attachGlossaryProjectBodySchema>;
export type CreateGlossaryConceptBody = z.infer<typeof createGlossaryConceptBodySchema>;
export type UpdateGlossaryConceptBody = z.infer<typeof updateGlossaryConceptBodySchema>;
export type CreateGlossaryConceptTermBody = z.infer<typeof createGlossaryConceptTermBodySchema>;
export type UpsertGlossaryConceptTermBody = z.infer<typeof upsertGlossaryConceptTermBodySchema>;
export type UpdateGlossaryConceptTermBody = z.infer<typeof updateGlossaryConceptTermBodySchema>;
export type GlossaryRecord = z.infer<typeof glossaryRecordSchema>;
export type GlossaryResponse = z.infer<typeof glossaryResponseSchema>;
export type GlossariesResponse = z.infer<typeof glossariesResponseSchema>;
export type GlossaryProjectRecord = z.infer<typeof glossaryProjectRecordSchema>;
export type GlossaryProjectsResponse = z.infer<typeof glossaryProjectsResponseSchema>;
export type GlossaryConceptTermRecord = z.infer<typeof glossaryConceptTermRecordSchema>;
export type GlossaryConceptRecord = z.infer<typeof glossaryConceptRecordSchema>;
export type GlossaryConceptResponse = z.infer<typeof glossaryConceptResponseSchema>;
export type GlossaryConceptsResponse = z.infer<typeof glossaryConceptsResponseSchema>;
export type GlossaryConceptSummary = z.infer<typeof glossaryConceptSummarySchema>;
export type GlossaryConceptPageResponse = z.infer<typeof glossaryConceptPageResponseSchema>;
export type GlossaryTermPageResponse = z.infer<typeof glossaryTermPageResponseSchema>;
export type GlossaryHistoryEventRecord = z.infer<typeof glossaryHistoryEventSchema>;
export type GlossaryHistoryPageResponse = z.infer<typeof glossaryHistoryPageResponseSchema>;
export type GlossaryConceptTermResponse = z.infer<typeof glossaryConceptTermResponseSchema>;
export type GlossaryConceptTermsResponse = z.infer<typeof glossaryConceptTermsResponseSchema>;
