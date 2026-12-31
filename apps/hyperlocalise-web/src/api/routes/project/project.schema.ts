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
import {
  projectFileCatQueueFilterSchema,
  projectFileCatQueueSortSchema,
} from "@/lib/projects/content-editor/queue-filter-schema";
import { z } from "zod";

import {
  repositoryProviderSchema,
  repositoryRefListSchema,
} from "@/lib/repositories/repository-ref";

import { successEnvelopeSchema } from "@/api/response.schema";
import { projectIssueIdentifierSchema } from "@/lib/projects/issue-identifier/project-issue-identifier";
import { optionalProjectIdSchema, projectIdSchema } from "@/lib/projects/identity/project-id";
import { translationOrigins } from "@/lib/projects/translations/translation-origin-rule";
import { VISUAL_CONTEXT_SCREENSHOT_MAX_BYTES } from "@/packages/strings/describing-strings/visual-context";
import {
  localeInputSchema,
  maxProjectTargetLocales,
  projectTargetLocalesSchema,
} from "@/lib/i18n/locales";
import { messageFormatSchema } from "@/lib/i18n/message-format";
import { translationImportStatusSchema } from "@/lib/projects/files/translation-file-import-state-schema";
import {
  booleanFlagSchema,
  translationExportOptionsQuerySchema,
} from "@/api/routes/public-translations/public-translations.schema";
import { PSEUDO_LOCALE_PATTERN } from "@/lib/projects/files/pseudo-translation";
import { placeholderPatternsSchema } from "@/lib/i18n/placeholder-patterns";
import {
  repositorySourceFileImportSettingsSchema,
  type RepositorySourceFileImportSettings,
} from "@/lib/projects/files/source-file-import-settings-schema";

export { repositorySourceFileImportSettingsSchema, type RepositorySourceFileImportSettings };

export const projectIdParamsSchema = z.object({
  projectId: projectIdSchema,
});

export const projectFileCatCommentIdParamsSchema = projectIdParamsSchema.extend({
  commentId: z.string().trim().min(1).max(128),
});

export const externalTmsContentSyncBodySchema = z.object({
  externalJobId: z.string().trim().min(1).max(128),
});

export const externalTmsTranslationPushBodySchema = z.object({
  externalJobId: z.string().trim().min(1).max(128),
  translations: z
    .array(
      z
        .object({
          externalStringId: z.string().trim().min(1).max(128).optional(),
          key: z.string().trim().min(1).max(512).optional(),
          locale: z.string().trim().min(1).max(32),
          text: z.string().max(100_000),
          fileId: z.string().trim().min(1).max(128).optional(),
          fileName: z.string().trim().min(1).max(256).optional(),
          format: z.string().trim().min(1).max(64).optional(),
        })
        .refine((data) => data.key != null || data.externalStringId != null, {
          message: "Either key or externalStringId must be provided",
          path: ["key"],
        }),
    )
    .min(1)
    .max(1000),
});

export const createProjectBodySchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    description: z.string().max(10_000).optional(),
    translationContext: z.string().max(20_000).optional(),
    teamId: z.string().uuid().optional(),
    sourceLocale: localeInputSchema,
    targetLocales: projectTargetLocalesSchema,
  })
  .superRefine((value, ctx) => {
    const sourceKey = value.sourceLocale.toLowerCase();
    if (value.targetLocales.some((locale) => locale.toLowerCase() === sourceKey)) {
      ctx.addIssue({
        code: "custom",
        message: "source locale cannot appear in target locales",
        path: ["targetLocales"],
      });
    }
  });

export const updateProjectBodySchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(10_000).optional(),
    translationContext: z.string().max(20_000).optional(),
    teamId: z.string().uuid().optional(),
    sourceLocale: localeInputSchema.optional(),
    targetLocales: projectTargetLocalesSchema.optional(),
    identifier: projectIssueIdentifierSchema.optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined ||
      value.description !== undefined ||
      value.translationContext !== undefined ||
      value.teamId !== undefined ||
      value.sourceLocale !== undefined ||
      value.targetLocales !== undefined ||
      value.identifier !== undefined,
    {
      message: "at least one field must be provided",
    },
  )
  .superRefine((value, ctx) => {
    if (value.sourceLocale === undefined || value.targetLocales === undefined) {
      return;
    }

    if (
      value.targetLocales.some(
        (locale) => locale.toLowerCase() === value.sourceLocale!.toLowerCase(),
      )
    ) {
      ctx.addIssue({
        code: "custom",
        message: "source locale cannot appear in target locales",
        path: ["targetLocales"],
      });
    }
  });

export { maxProjectTargetLocales };

export const projectRecordSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  teamId: z.string().uuid().nullable(),
  createdByUserId: z.string().nullable(),
  name: z.string(),
  identifier: z.string(),
  description: z.string(),
  translationContext: z.string(),
  source: z.enum(["native", "external_tms"]),
  externalProviderKind: z.enum(["crowdin", "smartling", "phrase", "lokalise"]).nullable(),
  externalProjectId: z.string().nullable(),
  sourceLocale: z.string().nullable(),
  targetLocales: z.array(z.string()),
  externalProjectUrl: z.string().nullable(),
  isActive: z.boolean(),
  lastSyncedAt: z.string().nullable(),
  lastSyncErrorAt: z.string().nullable(),
  lastSyncErrorMessage: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  openJobCount: z.number().int(),
});

export const projectResponseSchema = z.object({
  project: projectRecordSchema,
});

export const projectOpenJobCountResponseSchema = z.object({
  openJobCount: z.number().int(),
});

export const projectLocaleProgressCountsSchema = z.object({
  total: z.number().int().nonnegative(),
  translated: z.number().int().nonnegative(),
  approved: z.number().int().nonnegative(),
});

export const projectLocaleProgressRowSchema = z.object({
  locale: z.string(),
  translationProgress: z.number().min(0).max(100),
  approvalProgress: z.number().min(0).max(100),
  words: projectLocaleProgressCountsSchema,
  phrases: projectLocaleProgressCountsSchema,
  lastActivityAt: z.string().nullable(),
});

export const projectLocaleProgressResponseSchema = successEnvelopeSchema(
  "locales",
  z.array(projectLocaleProgressRowSchema),
);

export const projectsResponseSchema = z.object({
  projects: z.array(projectRecordSchema),
});

export const sourceFileIngestStateSchema = z.enum([
  "pending",
  "ingesting",
  "ingested",
  "skipped",
  "failed",
]);

export const projectFileRecordSchema = z.object({
  origin: z.enum(["repository", "provider", "combined"]).default("repository"),
  sourcePath: z.string(),
  sourceHash: z.string().nullable(),
  commitSha: z.string().nullable(),
  workflowRunId: z.string().nullable(),
  uploadedAt: z.string(),
  storedFileId: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()),
  filename: z.string(),
  byteSize: z.number().nullable(),
  ingestState: sourceFileIngestStateSchema.optional(),
  ingestError: z.string().nullable().optional(),
  provider: z
    .object({
      kind: z.string(),
      resourceType: z.enum(["file", "key"]),
      externalProjectId: z.string(),
      externalResourceId: z.string(),
      externalUrl: z.string().nullable(),
      syncState: z.string(),
      sourceLocale: z.string().nullable(),
      targetLocales: z.array(z.string()),
      localeReadiness: z.record(z.string(), z.unknown()),
      revision: z.string().nullable(),
      format: z.string().nullable(),
      lastSyncedAt: z.string().nullable(),
    })
    .nullable()
    .default(null),
  latestJob: z
    .object({
      id: z.string(),
      status: z.enum([
        "queued",
        "running",
        "succeeded",
        "failed",
        "waiting_for_review",
        "cancelled",
      ]),
      createdAt: z.string(),
      type: z.enum(["string", "file"]),
    })
    .nullable(),
  /**
   * Any open job covers the native file or some of its strings. `latestJob` is only the newest job
   * on the file's latest upload.
   */
  inOpenJob: z.boolean().optional(),
  localeReadiness: z.record(z.string(), z.unknown()).optional(),
  /**
   * Hidden from the content editor's files panel: a TMS hides it, every string in it is hidden,
   * or a manager hid the native file itself (`isFileHidden`).
   */
  isHidden: z.boolean().optional(),
  /** A manager hid this native file for everyone on the project. Native files only. */
  isFileHidden: z.boolean().optional(),
});

export const projectFileTranslationDownloadQuerySchema = z
  .object({
    sourcePath: z.string().trim().min(1).max(2048),
    locale: z.string().trim().min(1).max(32),
    /** Write a pseudo-translation of the source text; `locale` is then a pseudo-locale. */
    pseudo: booleanFlagSchema,
    /** The editor shows the file to a reviewer, so the project's delivery requirement waits. */
    preview: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),
  })
  .extend(translationExportOptionsQuerySchema.shape)
  .refine((query) => !query.pseudo || PSEUDO_LOCALE_PATTERN.test(query.locale), {
    path: ["locale"],
  });

export const projectFilesResponseSchema = z.object({
  files: z.array(projectFileRecordSchema),
});

const projectFilesFilterOriginSchema = z.enum(["all", "repository", "provider"]).default("all");
const projectFilesFilterResourceTypeSchema = z.enum(["all", "file", "key"]).default("all");
const projectFilesFilterProviderKindSchema = z
  .enum(["all", "crowdin", "smartling", "phrase", "lokalise"])
  .default("all");

export const projectFilesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(1_000).optional().default(500),
  offset: z.coerce.number().int().min(0).optional(),
  search: z.string().trim().max(256).optional(),
  origin: projectFilesFilterOriginSchema.optional(),
  resourceType: projectFilesFilterResourceTypeSchema.optional(),
  providerKind: projectFilesFilterProviderKindSchema.optional(),
  locale: z.string().trim().max(32).optional(),
  syncState: z.string().trim().max(64).optional(),
  branch: z.string().trim().min(1).max(256).optional(),
  projectId: optionalProjectIdSchema,
});

/** A connected TMS file whose strings are all hidden, keyed by provider file id. */
export const projectHiddenFileRecordSchema = z.object({
  externalResourceId: z.string(),
});

export const projectHiddenFilesResponseSchema = z.object({
  files: z.array(projectHiddenFileRecordSchema),
});

export const projectFileProgressQuerySchema = z.object({
  locale: z.string().trim().min(1).max(32),
});

/** Per-file progress for one target locale, or for all of them together. Native rows key on `sourcePath`, TMS rows on `externalResourceId`. */
export const projectFileProgressRecordSchema = z.object({
  sourcePath: z.string().optional(),
  externalResourceId: z.string().optional(),
  translationProgress: z.number(),
  approvalProgress: z.number(),
  phrases: z.object({
    total: z.number(),
    translated: z.number(),
    approved: z.number(),
  }),
  words: z
    .object({
      total: z.number(),
      translated: z.number(),
      approved: z.number(),
    })
    .optional(),
  /** The size of the file itself, when the counts above add up several locales. */
  source: z.object({ words: z.number(), phrases: z.number() }).optional(),
});

export const projectFileProgressResponseSchema = z.object({
  files: z.array(projectFileProgressRecordSchema),
});

export const workspaceFileRecordSchema = projectFileRecordSchema.extend({
  projectId: z.string(),
  projectName: z.string(),
});

export const workspaceFilesResponseSchema = z.object({
  files: z.array(workspaceFileRecordSchema),
});

export const projectFileDetailQuerySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048),
  externalResourceId: z.string().trim().min(1).max(128).optional(),
});

export const projectFileCatQuerySchema = z.object({
  /** Use `"*"` to load strings across every file in scope. */
  sourcePath: z.string().trim().min(1).max(2048),
  targetLocale: z.string().trim().min(1).max(32),
  externalResourceId: z.string().trim().min(1).max(128).optional(),
  resourceType: z.enum(["file", "key"]).optional(),
  repositoryFullName: z.string().trim().min(1).max(256).optional(),
  /**
   * Optional comma-separated source paths that narrow all-files (`sourcePath=*`)
   * requests — used by job CAT to scope to the job's files.
   */
  sourcePaths: z.string().trim().max(32_768).optional(),
  search: z.string().trim().max(256).optional(),
  queueFilter: projectFileCatQueueFilterSchema.optional(),
  queueSort: projectFileCatQueueSortSchema.optional(),
  /**
   * Submenu qualifier for QA, machine translation, origin, translated-by, or unresolved-issue
   * filters.
   */
  queueFilterQualifier: z.string().trim().min(1).max(64).optional(),
  /** JSON blob of Crowdin-style advanced CAT filters. */
  queueAdvanced: z.string().trim().min(1).max(4096).optional(),
  /** The IANA zone the advanced filter's days are counted in. go-svc reads it; UTC otherwise. */
  timeZone: z.string().trim().min(1).max(64).optional(),
  offset: z.coerce.number().int().min(0).optional(),
  /**
   * go-svc only: the last string of the page before this one. A list in file order then starts
   * after it, instead of going over the whole list to count `offset` rows.
   */
  afterId: z.string().trim().min(1).max(256).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  phraseScanPage: z.coerce.number().int().min(1).optional(),
  phraseScanSkip: z.coerce.number().int().min(0).optional(),
  sortBucket: z.coerce.number().int().min(0).max(2).optional(),
  sortBucketOffset: z.coerce.number().int().min(0).optional(),
  /** Native only. Collapses identical source strings into one segment with `occurrenceCount`. */
  grouped: z.enum(["true"]).optional(),
  /** Native version branch. Defaults to `main` in go-svc. */
  branch: z.string().trim().min(1).max(128).optional(),
  /** go-svc only: the page also carries its translations, with QA, in `targets`. */
  includeTargets: z.enum(["true"]).optional(),
});

export const projectFileCatLabelSchema = z.object({
  id: z.string().trim().min(1).max(64),
  title: z.string().trim().min(1).max(256),
});

export const projectFileCatLabelsResponseSchema = z.object({
  labels: z.array(projectFileCatLabelSchema),
});

export const projectFileCatActivityLogQuerySchema = z.object({
  segmentId: z.string().uuid().optional(),
  groupId: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  targetLocale: z.string().min(1).max(128).optional(),
  sourcePaths: z.string().optional(),
  cursor: z.string().trim().min(1).max(2048).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  sourcePath: z.string().trim().min(1).max(2048),
  /** Comma-separated string segment event types. */
  eventTypes: z.string().optional(),
  actorKind: z.enum(["user", "agent", "api_key", "system"]).optional(),
  actorUserId: z.string().uuid().optional(),
  /** RFC 3339 time; only events at or after it. */
  since: z.string().datetime({ offset: true }).optional(),
});

/** Hono serves connected TMS activity, whose string IDs are provider IDs rather than UUIDs. */
export const projectFileCatProviderActivityLogQuerySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048),
  segmentId: z.string().trim().min(1).max(256).optional(),
  targetLocale: z.string().min(1).max(128).optional(),
  cursor: z.string().trim().min(1).max(2048).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  /** Comma-separated string segment event types. */
  eventTypes: z.string().max(1024).optional(),
  actorKind: z.enum(["user", "agent", "api_key", "system"]).optional(),
  /** RFC 3339 time; only events at or after it. */
  since: z.string().datetime({ offset: true }).optional(),
});

export const projectFileCatPaginationSchema = z.object({
  offset: z.number().int().min(0),
  limit: z.number().int().min(1),
  returnedCount: z.number().int().min(0),
  totalCount: z.number().int().min(0),
  hasMore: z.boolean(),
  /**
   * go-svc read the page by `afterId` and did not count the list: `totalCount` is the rows up to
   * this page's end, and `wordCount` is left out.
   */
  isTotalPartial: z.boolean().optional(),
  /** Source words of every string that matches a search or filter. Our own projects only. */
  wordCount: z.number().int().min(0).optional(),
  nextPhraseScanPage: z.number().int().min(1).optional(),
  nextPhraseScanSkip: z.number().int().min(0).optional(),
  nextSortBucket: z.number().int().min(0).max(2).optional(),
  nextSortBucketOffset: z.number().int().min(0).optional(),
});

export const defaultProjectFileContentEditorPageLimit = 50;
export const maxProjectFileContentEditorPageLimit = 100;
export const maxCrowdinSourceStringCountCeiling = 5_000;
export const legacyNativeContentEditorSegmentLimit = 500;
export const legacyProviderContentEditorSegmentLimit = 1_000;

export const projectFileCatTranslationBodySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048),
  targetLocale: z.string().trim().min(1).max(32),
  externalStringId: z.string().trim().min(1).max(128),
  externalResourceId: z.string().trim().min(1).max(128).optional(),
  text: z.string().max(100_000),
  approve: z.boolean().optional(),
  /**
   * TMS projects only. The translation this person saw, blank when there was none: the save is
   * refused with `stale_base` when the TMS has another by now. Older clients send none.
   */
  baseText: z.string().max(100_000).optional(),
  /**
   * Native only. Writes the translation to every unlocked identical source string in this
   * queue scope, or only to `occurrenceIds` when saving one translation variant.
   */
  group: z
    .object({
      sourcePath: z.string().trim().min(1).max(2048),
      sourcePaths: z.array(z.string().trim().min(1).max(2048)).max(1000).optional(),
      occurrenceIds: z.array(z.string().trim().min(1).max(128)).max(1000).optional(),
    })
    .optional(),
});

export const projectFileCatStatusBodySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048),
  targetLocale: z.string().trim().min(1).max(32),
  externalStringId: z.string().trim().min(1).max(128),
  status: z.enum(["needs_review", "approved", "rejected"]),
});

export const maxNativeContentEditorHiddenStringBatch = 200;
export const maxCatHiddenStringBatch = maxNativeContentEditorHiddenStringBatch;
export const maxCatLockedStringBatch = maxNativeContentEditorHiddenStringBatch;

export const projectFileCatHiddenStringsBodySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048),
  externalStringIds: z
    .array(z.string().trim().min(1).max(128))
    .min(1)
    .max(maxNativeContentEditorHiddenStringBatch),
  isHidden: z.boolean(),
});

export const projectFileCatHiddenStringsResponseSchema = z.object({
  updatedCount: z.number().int().min(0),
  isHidden: z.boolean(),
});

export const projectFileCatLockedStringsBodySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048),
  targetLocale: z.string().trim().min(1).max(32),
  externalStringIds: z.array(z.string().trim().min(1).max(128)).min(1).max(maxCatLockedStringBatch),
  isLocked: z.boolean(),
});

export const projectFileCatLockedStringsResultSchema = z.object({
  updatedCount: z.number().int().min(0),
  isLocked: z.boolean(),
});

export const projectFileCatLockedStringsResponseSchema = successEnvelopeSchema(
  "contentEditorSegmentLock",
  projectFileCatLockedStringsResultSchema,
);

export const projectFileCatMaxLengthBodySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048),
  externalStringId: z.string().trim().min(1).max(128),
  maxLength: z.union([z.number().int().positive().max(100_000), z.null()]),
});

export const projectFileCatMaxLengthResponseSchema = z.object({
  segment: z.object({
    externalStringId: z.string(),
    maxLength: z.number().int().positive().optional(),
  }),
});

/** Optional `?branch=` on CAT image/video mutation routes. Defaults to `main` at lookup. */
export const projectFileCatBranchQuerySchema = z.object({
  branch: z.string().trim().min(1).max(128).optional(),
});

export const projectFileCatImageRegenerateBodySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048),
  targetLocale: z.string().trim().min(1).max(32),
  externalStringId: z.string().trim().min(1).max(128).optional(),
  instructions: z.string().trim().max(16_384).optional(),
  force: z.boolean().optional(),
});

export const projectFileCatImageStatusBodySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048),
  targetLocale: z.string().trim().min(1).max(32),
  status: z.enum(["draft", "needs_review", "approved", "rejected"]),
});

export const projectFileCatTreatAsImageBodySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048),
  targetLocale: z.string().trim().min(1).max(32),
  externalStringId: z.string().trim().min(1).max(128),
  externalResourceId: z.string().trim().min(1).max(128).optional(),
  treatAsImage: z.boolean(),
});

export const projectFileCatTreatAsVideoBodySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048),
  targetLocale: z.string().trim().min(1).max(32),
  externalStringId: z.string().trim().min(1).max(128),
  treatAsVideo: z.boolean(),
});

export const maxProjectFileUploadBytes = 25 * 1024 * 1024;

export const projectFileTranslationImportBodySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048),
  locale: z.string().trim().min(1).max(32),
  branch: z.string().trim().min(1).max(128).optional(),
  /**
   * What the import does: `needs_review` (the default) puts changed rows in review,
   * `approve_changed` approves only rows whose text changed, and `approved` approves every row.
   * The two approving choices need `reviews:approve`; anyone else's import goes to review.
   */
  status: translationImportStatusSchema.optional(),
  /** Import entries whose text equals the source text. Off by default. */
  allowEqualToSource: z.boolean().optional(),
  /** Replace translations that are already approved. Off by default. */
  overwriteApproved: z.boolean().optional(),
});

export const projectSourceStringEntrySchema = z.object({
  key: z.string(),
  text: z.string(),
  context: z.string().nullable(),
  type: z.string().optional(),
  maxLength: z.number().int().positive().max(100_000).optional(),
  id: z.number().optional(),
  /** Office files: what each placeholder in text stands for, such as `<b>`, by placeholder name. */
  inlineTags: z.record(z.string(), z.string()).optional(),
  /** The entry's place in its file, from 1, when the file's format reports it. */
  position: z.number().int().positive().optional(),
  /**
   * One form of a plural message: `base` is the key without the category, separator included
   * (`files.` or `msgid||`). `targetOnly` marks a form the source file lacks that ingest added
   * for target locales that use it.
   */
  plural: z
    .object({
      base: z.string(),
      category: z.string(),
      targetOnly: z.boolean().optional(),
    })
    .optional(),
});

export const projectSourceStringsPreviewSchema = z.object({
  truncated: z.boolean(),
  note: z.string().optional(),
  entries: z.array(projectSourceStringEntrySchema),
});

export const projectFileContentSchema = z.object({
  text: z.string().optional(),
  sourceStrings: projectSourceStringsPreviewSchema.optional(),
});

export const projectFileStringContextBodySchema = z.object({
  /** One repository, as before multi-repository lookups: a `provider:fullName` key or a bare GitHub `owner/repo`. */
  repositoryFullName: z.string().trim().min(1).max(256).optional(),
  /** Repositories to search; omitted means the project's repositories. */
  repositories: repositoryRefListSchema.optional(),
  branchName: z.string().trim().min(1).max(256).optional(),
  sourcePath: z.string().trim().min(1).max(2048),
  key: z.string().trim().min(1).max(2048),
  text: z.string().trim().max(16_384),
  context: z.string().trim().max(16_384).nullable().optional(),
  cachedOnly: z.boolean().optional(),
  forceRefresh: z.boolean().optional(),
});

export const projectFileStringContextResponseSchema = z.object({
  stringContext: z.object({
    summary: z.string().nullable(),
    cached: z.boolean(),
    results: z
      .array(
        z.object({
          provider: repositoryProviderSchema,
          fullName: z.string(),
          label: z.string().nullable(),
          status: z.enum(["found", "not_found", "failed"]),
          summary: z.string().nullable(),
          cached: z.boolean(),
        }),
      )
      .optional(),
  }),
});

export const projectFileVersionRecordSchema = z.object({
  id: z.string(),
  origin: z.enum(["repository", "provider"]).default("repository"),
  sourcePath: z.string(),
  sourceHash: z.string().nullable(),
  revision: z.string().nullable(),
  commitSha: z.string().nullable(),
  workflowRunId: z.string().nullable(),
  uploadedAt: z.string(),
  storedFileId: z.string().nullable(),
  filename: z.string(),
  contentType: z.string().nullable(),
  byteSize: z.number().nullable(),
  sha256: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()),
  content: projectFileContentSchema.nullable(),
  ingestState: sourceFileIngestStateSchema.optional(),
  ingestError: z.string().nullable().optional(),
});

export const projectFileOutputRecordSchema = z.object({
  fileId: z.string(),
  locale: z.string(),
  filename: z.string(),
  byteSize: z.number().nullable(),
  sha256: z.string().nullable(),
  contentType: z.string().nullable(),
  downloadPath: z.string(),
  content: projectFileContentSchema.nullable(),
});

export const projectFileJobRecordSchema = z.object({
  id: z.string(),
  sourceFileVersionId: z.string(),
  status: z.enum(["queued", "running", "succeeded", "failed", "waiting_for_review", "cancelled"]),
  createdAt: z.string(),
  completedAt: z.string().nullable(),
  workflowRunId: z.string().nullable(),
  sourceLocale: z.string().nullable(),
  targetLocales: z.array(z.string()),
  outputs: z.array(projectFileOutputRecordSchema),
});

export const projectFileProviderJobRecordSchema = z.object({
  id: z.string(),
  externalJobId: z.string(),
  externalTaskId: z.string().nullable(),
  providerKind: z.string(),
  title: z.string(),
  externalStatus: z.string(),
  syncState: z.string(),
  targetLocales: z.array(z.string()),
  externalUrl: z.string().nullable(),
  linkedJobId: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

import {
  repositorySourceFileSegmentationSettingsSchema,
  type RepositorySourceFileSegmentationSettingsInput,
} from "@/lib/projects/files/source-file-segmentation-schema";

export {
  repositorySourceFileSegmentationSettingsSchema,
  type RepositorySourceFileSegmentationSettingsInput,
};

export const projectFileSegmentationQuerySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048),
  branch: z.string().trim().min(1).max(128).optional(),
});

export const projectFileDeleteQuerySchema = projectFileSegmentationQuerySchema;

export const moveProjectFileBodySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048),
  newSourcePath: z.string().trim().min(1).max(2048),
  branch: z.string().trim().min(1).max(128).optional(),
});

export const updateProjectFileSegmentationBodySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048),
  branch: z.string().trim().min(1).max(128).optional(),
  segmentation: repositorySourceFileSegmentationSettingsSchema,
});

export const projectFileMessageFormatQuerySchema = projectFileSegmentationQuerySchema;

export const updateProjectFileMessageFormatBodySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048),
  branch: z.string().trim().min(1).max(128).optional(),
  messageFormat: messageFormatSchema,
  /** The file's own patterns. Null makes the file use the project's; omitted keeps them. */
  placeholderPatterns: placeholderPatternsSchema.nullable().optional(),
});

export const updateProjectPlaceholderPatternsBodySchema = z.object({
  placeholderPatterns: placeholderPatternsSchema,
});

export const projectFileImportSettingsQuerySchema = projectFileSegmentationQuerySchema;

export const updateProjectFileImportSettingsBodySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048),
  branch: z.string().trim().min(1).max(128).optional(),
  importSettings: repositorySourceFileImportSettingsSchema,
});

export const projectFileSegmentationResponseSchema = z.object({
  segmentation: repositorySourceFileSegmentationSettingsSchema.extend({
    supportsSegmentation: z.boolean(),
  }),
  reingest: z
    .object({
      queued: z.boolean(),
      reason: z.string().optional(),
      sourceFileVersionId: z.string().uuid().optional(),
    })
    .optional(),
});

export const projectFileDetailResponseSchema = z.object({
  file: z.object({
    sourcePath: z.string(),
    filename: z.string(),
    provider: projectFileRecordSchema.shape.provider,
    segmentation: repositorySourceFileSegmentationSettingsSchema
      .extend({
        supportsSegmentation: z.boolean(),
      })
      .nullable()
      .optional(),
    versions: z.array(projectFileVersionRecordSchema),
    jobsByLocale: z.array(
      z.object({
        locale: z.string(),
        jobs: z.array(projectFileJobRecordSchema),
      }),
    ),
    providerJobsByLocale: z.array(
      z.object({
        locale: z.string(),
        jobs: z.array(projectFileProviderJobRecordSchema),
      }),
    ),
  }),
});

export const projectFileCatRecommendationBodySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048),
  targetLocale: z.string().trim().min(1).max(32),
  sourceLocale: z.string().trim().min(1).max(32),
  /** Reviewer UI/display locale for AI reasoning text (not the translation target). */
  displayLocale: z.string().trim().min(1).max(32).optional(),
  key: z.string().trim().min(1).max(2048),
  sourceText: z.string().min(1).max(100_000),
  targetText: z.string().max(100_000).optional(),
  context: z.string().trim().max(16_384).nullable().optional(),
  agentContext: z.string().trim().max(16_384).nullable().optional(),
  maxLength: z.number().int().positive().optional(),
  /** A plain translation of `sourceText` will do, so a workspace on Lara gets Lara's. */
  acceptsMachineTranslation: z.boolean().optional(),
  /** Changes `sourceText`, a passage already translated, so it is billed as AI tokens. */
  rewrite: z.boolean().optional(),
  glossaryTerms: z
    .array(
      z.object({
        sourceTerm: z.string(),
        targetTerm: z.string(),
        targetLocale: z.string(),
        forbidden: z.boolean().nullable().optional(),
        description: z.string().nullable().optional(),
      }),
    )
    .optional(),
  translationMemoryMatches: z
    .array(
      z.object({
        sourceText: z.string(),
        targetText: z.string(),
        targetLocale: z.string(),
      }),
    )
    .optional(),
});

export const projectFileCatConcordanceBodySchema = z.object({
  sourceLocale: z.string().trim().min(1).max(32),
  targetLocale: z.string().trim().min(1).max(32),
  sourceText: z.string().min(1).max(100_000),
  /** The string's key; with `context`, a memory unit from the same string scores 101%. */
  key: z.string().max(2_048).optional(),
  /** The string's context note. */
  context: z.string().max(10_000).optional(),
});

export const projectFileCatConcordanceGlossaryTermSchema = z.object({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  approved: z.boolean(),
  forbidden: z.boolean(),
});

export const projectFileCatTmSegmentRefSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("native"),
    memoryId: z.string().uuid(),
    entryId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("external"),
    providerKind: z.literal("crowdin"),
    resourceId: z.string().trim().min(1),
    externalResourceId: z.string().trim().min(1),
    externalSegmentId: z.string().trim().min(1),
  }),
]);

export const projectFileCatConcordanceTranslationMemoryMatchSchema = z.object({
  id: z.string(),
  sourceText: z.string(),
  targetText: z.string(),
  originalTargetText: z.string().optional(),
  matchPercent: z.number(),
  matchPenalty: z.number().optional(),
  matchLocale: z.string().optional(),
  contextLabel: z.string().optional(),
  needsReview: z.boolean().optional(),
  provenance: z
    .object({
      lastChangedAt: z.string().optional(),
      approvedBy: z.string().optional(),
      addedBy: z.string().optional(),
      projectName: z.string().optional(),
    })
    .optional(),
  canEdit: z.boolean().optional(),
  canDelete: z.boolean().optional(),
  segmentRef: projectFileCatTmSegmentRefSchema.optional(),
});

export const projectFileCatConcordanceTranslationMemoryFragmentSchema = z.object({
  id: z.string(),
  sourceText: z.string(),
  targetText: z.string(),
  contextLabel: z.string().optional(),
  needsReview: z.boolean().optional(),
});

export const projectFileCatTmSegmentRecordSchema = z.object({
  id: z.string(),
  locale: z.string().trim().min(1).max(32),
  text: z.string().max(100_000),
  isSource: z.boolean(),
  version: z.number().int().positive().optional(),
});

export const projectFileCatTmSegmentSchema = z.object({
  source: projectFileCatTmSegmentRecordSchema,
  records: z.array(projectFileCatTmSegmentRecordSchema),
});

export const projectFileCatTmSegmentResponseSchema = z.object({
  tmSegment: projectFileCatTmSegmentSchema,
});

export const projectFileCatTmSegmentGetQuerySchema = z.object({
  kind: z.literal("external"),
  providerKind: z.literal("crowdin"),
  resourceId: z.string().trim().min(1),
  externalResourceId: z.string().trim().min(1),
  externalSegmentId: z.string().trim().min(1),
  sourceLocale: z.string().trim().min(1).max(32),
});

export const projectFileCatTmSegmentPatchBodySchema = z.object({
  kind: z.literal("external"),
  providerKind: z.literal("crowdin"),
  resourceId: z.string().trim().min(1),
  externalResourceId: z.string().trim().min(1),
  externalSegmentId: z.string().trim().min(1),
  sourceLocale: z.string().trim().min(1).max(32),
  sourceText: z.string().min(1).max(100_000),
  records: z
    .array(
      z.object({
        id: z.string().trim().min(1),
        text: z.string().max(100_000),
      }),
    )
    .min(1)
    .max(64),
});

export const projectFileCatTmSegmentDeleteQuerySchema = projectFileCatTmSegmentGetQuerySchema;

export const projectFileCatTmSegmentRecordParamsSchema = projectIdParamsSchema.extend({
  recordId: z.string().trim().min(1),
});

export const projectFileCatConcordanceResponseSchema = z.object({
  concordance: z.object({
    glossaryTerms: z.array(projectFileCatConcordanceGlossaryTermSchema),
    translationMemoryMatches: z.array(projectFileCatConcordanceTranslationMemoryMatchSchema),
    translationMemoryFragments: z
      .array(projectFileCatConcordanceTranslationMemoryFragmentSchema)
      .optional(),
  }),
});

export const projectFileCatVisualContextMarkerSchema = z.object({
  left: z.number(),
  top: z.number(),
  width: z.number(),
  height: z.number(),
});

export const projectFileCatVisualContextScreenshotSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  imageUrl: z.string().min(1),
  width: z.number().nullable(),
  height: z.number().nullable(),
  markers: z.array(projectFileCatVisualContextMarkerSchema),
});

export const projectFileCatVisualContextBodySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048),
  externalStringId: z.string().trim().min(1).max(128),
});

export const projectFileCatVisualContextOccurrenceSchema = z.object({
  kind: z.enum(["image_region", "html_node", "video_range"]),
  region: projectFileCatVisualContextMarkerSchema.optional(),
  nodeId: z.string().optional(),
  startMs: z.number().int().optional(),
  endMs: z.number().int().optional(),
});

/** A versioned capture that shows the string (go-svc, native projects only). */
export const projectFileCatVisualContextAssetSchema = z.object({
  captureId: z.string(),
  revisionId: z.string(),
  revision: z.number().int(),
  mediaType: z.enum(["image", "html", "video"]),
  source: z.string(),
  screenId: z.string(),
  title: z.string().nullable(),
  locale: z.string(),
  viewport: z.object({ width: z.number().int(), height: z.number().int() }),
  variant: z.string(),
  imageUrl: z.string().nullable(),
  fallbackImageUrl: z.string().nullable(),
  durationMs: z.number().int().nullable(),
  /** Set on a video whose captions are the string's file. */
  captionSourcePath: z.string().nullable().optional(),
  occurrences: z.array(projectFileCatVisualContextOccurrenceSchema),
});

export const projectFileCatVisualContextResponseSchema = z.object({
  visualContext: z.object({
    screenshots: z.array(projectFileCatVisualContextScreenshotSchema),
    assets: z.array(projectFileCatVisualContextAssetSchema).optional(),
  }),
});

export const projectFileCatVisualContextUploadBodySchema = z.object({
  filename: z.string().trim().min(1).max(255),
  contentType: z.string().trim().min(1).max(128),
  byteSize: z.number().int().positive().max(VISUAL_CONTEXT_SCREENSHOT_MAX_BYTES),
  name: z.string().trim().max(256).optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  sourcePath: z.string().trim().min(1).max(2048).optional(),
  externalStringId: z.string().trim().min(1).max(128).optional(),
  marker: projectFileCatVisualContextMarkerSchema.optional(),
  /** `capture` for a screen capture; defaults to `upload`. */
  source: z.enum(["upload", "capture"]).optional(),
});

export const projectFileCatVisualContextBindingSchema = z.object({
  id: z.string(),
  screenshotId: z.string(),
  externalStringId: z.string(),
  marker: projectFileCatVisualContextMarkerSchema.nullable().optional(),
  source: z.enum(["manual", "auto"]).optional(),
});

/** Mirrors Smartling MatchParams: scope by sourcePath or externalStringIds, not both. */
export const projectFileCatVisualContextMatchBodySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048).optional(),
  externalStringIds: z.array(z.string().trim().min(1).max(128)).max(500).optional(),
  overrideContextOlderThanDays: z.number().int().min(1).max(3650).optional(),
});

export const projectFileCatVisualContextMatchProcessSchema = z.object({
  id: z.string(),
  screenshotId: z.string(),
  status: z.enum(["queued", "in_progress", "completed", "failed"]),
  checkedStringsCount: z.number().int().nullable(),
  boundStringsCount: z.number().int().nullable(),
  /** Set by the run an image replacement starts: kept strings not found on the new image. */
  missingStringsCount: z.number().int().nullable().optional(),
  error: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  completedAt: z.string().nullable(),
  bindings: z.array(projectFileCatVisualContextBindingSchema),
});

export const projectFileCatVisualContextMatchResponseSchema = z.object({
  process: projectFileCatVisualContextMatchProcessSchema,
});

export const projectFileCatVisualContextUploadResponseSchema = z.object({
  screenshot: z.object({
    id: z.string(),
    name: z.string().nullable().optional(),
    status: z.literal("upload_pending"),
  }),
  binding: projectFileCatVisualContextBindingSchema.nullable().optional(),
  upload: z.object({
    url: z.string().min(1),
    method: z.string().min(1),
    headers: z.record(z.string(), z.array(z.string())),
    expiresAt: z.string(),
  }),
});

export const projectFileCatVisualContextFinalizeBodySchema = z.object({
  name: z.string().trim().max(256).optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  match: projectFileCatVisualContextMatchBodySchema.optional(),
});

export const projectFileCatVisualContextFinalizeResponseSchema = z.object({
  screenshot: projectFileCatVisualContextScreenshotSchema,
  process: projectFileCatVisualContextMatchProcessSchema.optional(),
});

export const projectFileCatVisualContextBindBodySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048),
  externalStringId: z.string().trim().min(1).max(128),
  marker: projectFileCatVisualContextMarkerSchema.optional(),
});

export const projectFileCatVisualContextBindResponseSchema = z.object({
  binding: projectFileCatVisualContextBindingSchema,
});

export const projectFileCatRecommendationResponseSchema = z.object({
  recommendation: z.object({
    aiSuggestion: z.string(),
    aiReasoning: z.string().optional(),
  }),
});

export const projectFileCatCommentSchema = z.object({
  externalCommentId: z.string(),
  type: z.enum(["comment", "issue"]),
  status: z.string().nullable(),
  text: z.string(),
  createdAt: z.string().nullable(),
  locale: z.string().nullable(),
  author: z.string().nullable().optional(),
  // Native threads: replies name their root comment, which can be resolved.
  authorUserId: z.string().nullable().optional(),
  parentCommentId: z.string().nullable().optional(),
  /** Whether the person asking may resolve or reopen it (go-svc). */
  canResolve: z.boolean().optional(),
  /** When its author last changed the text, and whether the person asking may change it (go-svc). */
  editedAt: z.string().nullable().optional(),
  canEdit: z.boolean().optional(),
  canDelete: z.boolean().optional(),
  mentionedUserIds: z.array(z.string()).optional(),
  resolvedAt: z.string().nullable().optional(),
  resolvedBy: z.string().nullable().optional(),
});

export const crowdinIssueTypes = [
  "general_question",
  "translation_mistake",
  "context_request",
  "source_mistake",
] as const;

export const contentEditorIssueTypes = [
  ...crowdinIssueTypes,
  "glossary_violation",
  "qa_failure",
] as const;

export const projectFileCatCommentBodySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048),
  targetLocale: z.string().trim().min(1).max(32),
  externalStringId: z.string().trim().min(1).max(128),
  externalResourceId: z.string().trim().min(1).max(128).optional(),
  text: z.string().trim().min(1).max(16_384),
  type: z.enum(["comment", "issue"]).optional(),
  issueType: z.enum(contentEditorIssueTypes).optional(),
  parentCommentId: z.string().uuid().optional(),
  mentionedUserIds: z.array(z.string().uuid()).max(20).optional(),
});

export const projectFileCatCommentResponseSchema = z.object({
  comment: projectFileCatCommentSchema,
});

export const projectFileCatCommentResolveBodySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048),
  externalResourceId: z.string().trim().min(1).max(128).optional(),
});

export const projectFileCatCommentResolveResponseSchema = z.object({
  comment: projectFileCatCommentSchema,
});

export const projectFileCatContentKindSchema = z.enum([
  "text",
  "image_file",
  "image_url",
  "video_file",
  "video_url",
  "office_file",
  "document",
]);

export const projectFileCatTranslationSchema = z.object({
  /**
   * Native string targets: the row's sync version, bumped by the database on every write. Use it
   * as the base version for the next write.
   */
  version: z.number().int().positive().optional(),
  /**
   * TMS targets: the provider's revision token. Native targets: `version` as a string, kept until
   * clients read `version`.
   */
  revision: z.string().optional(),
  text: z.string(),
  externalTranslationId: z.string().nullable(),
  isApproved: z.boolean(),
  contentKind: projectFileCatContentKindSchema.optional(),
  targetAssetUrl: z.string().nullable().optional(),
  imageVariantId: z.string().nullable().optional(),
  status: z.enum(["draft", "needs_review", "approved", "rejected"]).optional(),
  /** Whether a machine or a person wrote `text`; native string targets only. */
  origin: z.enum(translationOrigins).optional(),
  /**
   * Native string targets: the source text changed after this translation was written or
   * approved. Cleared when the text changes or it is approved again.
   */
  sourceOutdated: z.boolean().optional(),
  /**
   * Batched QA checks returned alongside native string targets when `POST /targets` is called
   * with `includeQa: true`.
   */
  qaChecks: z
    .array(
      z.object({
        id: z.string(),
        label: z.string(),
        status: z.enum(["pass", "warn", "fail"]),
        message: z.string(),
        category: z
          .enum([
            "length",
            "placeholder",
            "icu",
            "syntax",
            "terminology",
            "glossary",
            "qa",
            "spelling",
          ])
          .optional(),
        relatedTokens: z.array(z.string()).optional(),
      }),
    )
    .optional(),
  qaSkippedModes: z.array(z.string()).optional(),
});

/** Bounds apply to the rectangle, including cells not explicitly requested by callers. */
export const CAT_TARGET_BATCH_MAX_SEGMENTS = 50;
export const CAT_TARGET_BATCH_MAX_LOCALES = 8;
export const CAT_TARGET_BATCH_MAX_CELLS = 200;
export const projectFileCatTargetIdentitySchema = z.object({
  externalStringId: z.string().trim().min(1).max(128),
  sourcePath: z.string().trim().min(1).max(2048),
  externalResourceId: z.string().trim().min(1).max(128).optional(),
  resourceType: z.enum(["file", "key"]).optional(),
});
export const projectFileCatTargetsBodySchema = z
  .object({
    segments: z.array(projectFileCatTargetIdentitySchema).min(1).max(CAT_TARGET_BATCH_MAX_SEGMENTS),
    targetLocales: z
      .array(z.string().trim().min(1).max(32))
      .min(1)
      .max(CAT_TARGET_BATCH_MAX_LOCALES),
    includeQa: z.boolean().optional(),
  })
  .refine(
    (value) => value.segments.length * value.targetLocales.length <= CAT_TARGET_BATCH_MAX_CELLS,
    "Translation rectangle is too large",
  );
export const projectFileCatTargetRowSchema = projectFileCatTargetIdentitySchema.extend({
  targets: z.record(z.string(), projectFileCatTranslationSchema.nullable()),
});
export type ProjectFileCatTargetIdentity = z.infer<typeof projectFileCatTargetIdentitySchema>;
export type ProjectFileCatTargetsInput = z.infer<typeof projectFileCatTargetsBodySchema>;
export type ProjectFileCatTargetRow = z.infer<typeof projectFileCatTargetRowSchema>;

export const projectFileCatSegmentSchema = z.object({
  externalStringId: z.string(),
  key: z.string(),
  sourceText: z.string(),
  context: z.string().nullable(),
  type: z.string().nullable(),
  maxLength: z.number().int().positive().optional(),
  /** Native key tags and design link, set through the public API. */
  tags: z.array(z.string()).optional(),
  designUrl: z.string().nullable().optional(),
  /** Hidden source string. Native TMS and Crowdin-style providers keep it visible to managers. */
  isHidden: z.boolean().optional(),
  /** Explicit CAT lock. Not derived from approved or hidden. */
  isLocked: z.boolean().optional(),
  /** Who locked the string, and when. Missing for a lock that no member set. */
  lockedBy: z.object({ name: z.string(), at: z.string() }).optional(),
  /** Translators only: no open task of theirs covers this string in the queue's language. */
  outsideTask: z.boolean().optional(),
  contentKind: projectFileCatContentKindSchema.optional(),
  sourceAssetUrl: z.string().nullable().optional(),
  targetAssetUrl: z.string().nullable().optional(),
  imageVariantId: z.string().nullable().optional(),
  looksLikeImageUrl: z.boolean().optional(),
  looksLikeVideoUrl: z.boolean().optional(),
  sourceTextEditable: z.boolean().optional(),
  /** The source text waits for approval, and nobody can translate the string until then. */
  sourceReviewPending: z.boolean().optional(),
  /** Native files: the tag behind each inline-tag placeholder in `sourceText`, by placeholder name. */
  inlineTags: z.record(z.string(), z.string()).optional(),
  /** Present when the queue spans multiple files (`sourcePath=*`). */
  sourcePath: z.string().optional(),
  /** Native strings: their source file's id, which names the file's Harmonia sync scope. */
  sourceFileId: z.string().optional(),
  /** Provider file format for this segment's file (All Files mode). */
  format: z.string().nullable().optional(),
  /** Placeholder syntax of this segment's file (All Files mode). */
  messageFormat: messageFormatSchema.optional(),
  /** Custom placeholder regexes of this segment's file (All Files mode). */
  placeholderPatterns: z.array(z.string()).optional(),
  externalResourceId: z.string().optional(),
  resourceType: z.enum(["file", "key"]).optional(),
  /** Grouped queues only: identical source strings in scope, including this one. */
  occurrenceCount: z.number().int().positive().optional(),
  /** Grouped rows: strictest character limit of the other copies a save writes (go-svc). */
  otherCopiesMaxLength: z.number().int().positive().optional(),
  /** Grouped rows: least complete status among the occurrences in the queue locale. */
  groupStatus: z.enum(["pending", "needs_review", "reviewed"]).optional(),
  /** The string's translation in the queue language when the page was read (go-svc). */
  targetStatus: z.enum(["untranslated", "translated", "approved"]).optional(),
  /** Grouped rows: locales whose occurrences do not share one translation. */
  divergentLocales: z.array(z.string()).optional(),
  /** Individual queues: strings in scope that repeat this one's source, including it. */
  repetitionCount: z.number().int().positive().optional(),
  /** Android `<plurals>` and other key-per-form plurals: the form's CLDR category. */
  pluralCategory: z.string().optional(),
  /** The key the plural's forms share (the key without `.<category>`). */
  pluralBase: z.string().optional(),
  /** On the `other` form: forms only other target languages use, left out of this queue. */
  otherLocalePluralForms: z
    .array(z.object({ externalStringId: z.string(), key: z.string(), pluralCategory: z.string() }))
    .optional(),
});

export const projectFileCatSegmentParamsSchema = z.object({
  organizationSlug: z.string().trim().min(1).max(128),
  projectId: z.string().trim().min(1).max(128),
  externalStringId: z.string().trim().min(1).max(128),
});

export const projectFileCatSegmentQuerySchema = z.object({
  sourcePath: z.string().trim().min(1).max(2048),
  targetLocale: z.string().trim().min(1).max(32),
  externalResourceId: z.string().trim().min(1).max(128).optional(),
  resourceType: z.enum(["file", "key"]).optional(),
  repositoryFullName: z.string().trim().min(1).max(256).optional(),
});

export const projectFileCatSegmentCommentsResponseSchema = z.object({
  comments: z.array(projectFileCatCommentSchema),
});

export const projectFileCatSegmentTargetResponseSchema = z.object({
  target: projectFileCatTranslationSchema.nullable(),
});

export const projectFileCatResponseSchema = z.object({
  contentEditorFile: z.object({
    sourcePath: z.string(),
    filename: z.string(),
    provider: projectFileRecordSchema.shape.provider,
    targetLocale: z.string(),
    canEditTranslations: z.boolean(),
    // False when the person may edit but not approve (translators and developers).
    canApproveTranslations: z.boolean().optional(),
    // False when the person may not hide, lock or limit the length of strings.
    canManageStrings: z.boolean().optional(),
    // The project's QA check policy, sent only to a person who is here through a task.
    qaChecks: z
      .record(z.string(), z.object({ enabled: z.boolean(), severity: z.string() }))
      .optional(),
    truncated: z.boolean(),
    teamGlossaries: z
      .array(
        z.object({
          id: z.string(),
          name: z.string(),
          teamId: z.string(),
        }),
      )
      .optional(),
    contributorTeams: z
      .array(
        z.object({
          id: z.string(),
          name: z.string(),
          slug: z.string(),
        }),
      )
      .optional(),
    projectTeamId: z.string().optional(),
    canContributeTeamGlossary: z.boolean().optional(),
    teamName: z.string().optional(),
    projectTeamSlug: z.string().optional(),
    /** Stored source animation for Lottie files, used for the translated preview. */
    lottieSourceUrl: z.string().optional(),
    /**
     * Native HTML/markdown/MDX/AsciiDoc files can list string keys and still open file view.
     * File view uses this overlay instead of the selected key.
     */
    documentView: z
      .object({
        externalStringId: z.string(),
        sourceAssetUrl: z.string().nullable().optional(),
        targetAssetUrl: z.string().nullable().optional(),
        imageVariantId: z.string().nullable().optional(),
      })
      .optional(),
    /** A string file and its translated copy, to look at. A file with a documentView has them there. */
    filePreview: z.object({ sourceAssetUrl: z.string(), targetAssetUrl: z.string() }).optional(),
    ingestState: sourceFileIngestStateSchema.optional(),
    ingestError: z.string().nullable().optional(),
    /** Placeholder syntax for single-file queues. All Files queues set it per segment. */
    messageFormat: messageFormatSchema.optional(),
    /** Custom placeholder regexes for single-file queues. All Files queues set them per segment. */
    placeholderPatterns: z.array(z.string()).optional(),
    segments: z.array(projectFileCatSegmentSchema),
    pagination: projectFileCatPaginationSchema.optional(),
  }),
});

export const projectFileCatQueueFileSchema =
  projectFileCatResponseSchema.shape.contentEditorFile.extend({
    segments: z.array(projectFileCatSegmentSchema),
    /** Sent when the request asked with `includeTargets`. */
    targets: z.array(projectFileCatTargetRowSchema).optional(),
  });

export const projectFileCatQueueResponseSchema = z.object({
  contentEditorQueue: projectFileCatQueueFileSchema,
});

export const projectFileCatTranslationResponseSchema = z.object({
  translation: projectFileCatTranslationSchema,
});

export type ProjectIdParams = z.infer<typeof projectIdParamsSchema>;
export type CreateProjectBody = z.infer<typeof createProjectBodySchema>;
export type UpdateProjectBody = z.infer<typeof updateProjectBodySchema>;
export type ProjectRecord = z.infer<typeof projectRecordSchema>;
export type ProjectResponse = z.infer<typeof projectResponseSchema>;
export type ProjectLocaleProgressRow = z.infer<typeof projectLocaleProgressRowSchema>;
export type ProjectLocaleProgressResponse = z.infer<typeof projectLocaleProgressResponseSchema>;
export type ProjectsResponse = z.infer<typeof projectsResponseSchema>;
export type ProjectFileRecord = z.infer<typeof projectFileRecordSchema>;
export type ProjectFilesResponse = z.infer<typeof projectFilesResponseSchema>;
export type ProjectFilesQuery = z.infer<typeof projectFilesQuerySchema>;
export type ProjectFileProgressRecord = z.infer<typeof projectFileProgressRecordSchema>;
export type ProjectHiddenFileRecord = z.infer<typeof projectHiddenFileRecordSchema>;
export type ProjectFileDetailQuery = z.infer<typeof projectFileDetailQuerySchema>;
export type ProjectFileContentEditorQuery = z.infer<typeof projectFileCatQuerySchema>;
export type ProjectFileContentEditorActivityLogQuery = z.infer<
  typeof projectFileCatActivityLogQuerySchema
>;
export type ProjectFileContentEditorTranslationBody = z.infer<
  typeof projectFileCatTranslationBodySchema
>;
export type ProjectFileContentEditorHiddenStringsBody = z.infer<
  typeof projectFileCatHiddenStringsBodySchema
>;
export type ProjectFileContentEditorHiddenStringsResponse = z.infer<
  typeof projectFileCatHiddenStringsResponseSchema
>;
export type ProjectFileContentEditorLockedStringsBody = z.infer<
  typeof projectFileCatLockedStringsBodySchema
>;
export type ProjectFileContentEditorLockedStringsResponse = z.infer<
  typeof projectFileCatLockedStringsResponseSchema
>;
export type ProjectFileContentEditorMaxLengthBody = z.infer<
  typeof projectFileCatMaxLengthBodySchema
>;
export type ProjectFileContentEditorMaxLengthResponse = z.infer<
  typeof projectFileCatMaxLengthResponseSchema
>;
export type ProjectFileContentEditorImageRegenerateBody = z.infer<
  typeof projectFileCatImageRegenerateBodySchema
>;
export type ProjectFileCatStatusBody = z.infer<typeof projectFileCatStatusBodySchema>;
export type ProjectFileContentEditorImageStatusBody = z.infer<
  typeof projectFileCatImageStatusBodySchema
>;
export type ProjectFileContentEditorTreatAsImageBody = z.infer<
  typeof projectFileCatTreatAsImageBodySchema
>;
export type ProjectFileContentEditorTreatAsVideoBody = z.infer<
  typeof projectFileCatTreatAsVideoBodySchema
>;
export type ProjectFileContentEditorRecommendationBody = z.infer<
  typeof projectFileCatRecommendationBodySchema
>;
export type ProjectFileContentEditorConcordanceBody = z.infer<
  typeof projectFileCatConcordanceBodySchema
>;
export type ProjectFileContentEditorConcordanceResponse = z.infer<
  typeof projectFileCatConcordanceResponseSchema
>;
export type ProjectFileCatTmSegment = z.infer<typeof projectFileCatTmSegmentSchema>;
export type ProjectFileCatTmSegmentResponse = z.infer<typeof projectFileCatTmSegmentResponseSchema>;
export type ProjectFileCatTmSegmentPatchBody = z.infer<
  typeof projectFileCatTmSegmentPatchBodySchema
>;
export type ProjectFileContentEditorVisualContextBody = z.infer<
  typeof projectFileCatVisualContextBodySchema
>;
export type ProjectFileContentEditorVisualContextResponse = z.infer<
  typeof projectFileCatVisualContextResponseSchema
>;
export type ProjectFileContentEditorVisualContextUploadBody = z.infer<
  typeof projectFileCatVisualContextUploadBodySchema
>;
export type ProjectFileContentEditorVisualContextUploadResponse = z.infer<
  typeof projectFileCatVisualContextUploadResponseSchema
>;
export type ProjectFileContentEditorVisualContextFinalizeBody = z.infer<
  typeof projectFileCatVisualContextFinalizeBodySchema
>;
export type ProjectFileContentEditorVisualContextFinalizeResponse = z.infer<
  typeof projectFileCatVisualContextFinalizeResponseSchema
>;
export type ProjectFileContentEditorVisualContextMatchBody = z.infer<
  typeof projectFileCatVisualContextMatchBodySchema
>;
export type ProjectFileContentEditorVisualContextMatchResponse = z.infer<
  typeof projectFileCatVisualContextMatchResponseSchema
>;
export type ProjectFileContentEditorVisualContextBindBody = z.infer<
  typeof projectFileCatVisualContextBindBodySchema
>;
export type ProjectFileContentEditorVisualContextBindResponse = z.infer<
  typeof projectFileCatVisualContextBindResponseSchema
>;
export type ProjectSourceStringEntry = z.infer<typeof projectSourceStringEntrySchema>;
export type ProjectSourceStringsPreview = z.infer<typeof projectSourceStringsPreviewSchema>;
export type ProjectFileContent = z.infer<typeof projectFileContentSchema>;
export type ProjectFileStringContextBody = z.infer<typeof projectFileStringContextBodySchema>;
export type ProjectFileStringContextResponse = z.infer<
  typeof projectFileStringContextResponseSchema
>;
export type ProjectFileVersionRecord = z.infer<typeof projectFileVersionRecordSchema>;
export type ProjectFileOutputRecord = z.infer<typeof projectFileOutputRecordSchema>;
export type ProjectFileJobRecord = z.infer<typeof projectFileJobRecordSchema>;
export type ProjectFileProviderJobRecord = z.infer<typeof projectFileProviderJobRecordSchema>;
export type ProjectFileDetailResponse = z.infer<typeof projectFileDetailResponseSchema>;
export type ProjectFileContentEditorComment = z.infer<typeof projectFileCatCommentSchema>;
export type ProjectFileContentEditorCommentBody = z.infer<typeof projectFileCatCommentBodySchema>;
export type ProjectFileContentEditorCommentResponse = z.infer<
  typeof projectFileCatCommentResponseSchema
>;
export type ProjectFileContentEditorCommentResolveBody = z.infer<
  typeof projectFileCatCommentResolveBodySchema
>;
export type ProjectFileContentEditorCommentResolveResponse = z.infer<
  typeof projectFileCatCommentResolveResponseSchema
>;
export type ProjectFileContentEditorTranslation = z.infer<typeof projectFileCatTranslationSchema>;
export type ProjectFileContentEditorSegment = z.infer<typeof projectFileCatSegmentSchema>;
export type ProjectFileContentEditorQueueSegment = ProjectFileContentEditorSegment;
export type ProjectFileContentEditorSegmentParams = z.infer<
  typeof projectFileCatSegmentParamsSchema
>;
export type ProjectFileContentEditorSegmentQuery = z.infer<typeof projectFileCatSegmentQuerySchema>;
export type ProjectFileContentEditorSegmentCommentsResponse = z.infer<
  typeof projectFileCatSegmentCommentsResponseSchema
>;
export type ProjectFileContentEditorSegmentTargetResponse = z.infer<
  typeof projectFileCatSegmentTargetResponseSchema
>;
export type ProjectFileContentEditorQueueResponse = z.infer<
  typeof projectFileCatQueueResponseSchema
>;
export type ProjectFileContentEditorQueueFile = z.infer<typeof projectFileCatQueueFileSchema>;
export type ProjectFileContentEditorResponse = z.infer<typeof projectFileCatResponseSchema>;
export type ProjectFileContentEditorTranslationResponse = z.infer<
  typeof projectFileCatTranslationResponseSchema
>;
export type ProjectFileContentEditorRecommendationResponse = z.infer<
  typeof projectFileCatRecommendationResponseSchema
>;
export type WorkspaceFileRecord = z.infer<typeof workspaceFileRecordSchema>;
export type WorkspaceFilesResponse = z.infer<typeof workspaceFilesResponseSchema>;
