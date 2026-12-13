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
import path from "node:path";

import { and, eq, inArray, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { validator } from "hono/validator";

import { isInVendorTeam } from "@/api/auth/vendor-access";
import {
  resolveTaskRouteProjectAccess,
  taskRouteAccessCovers,
  taskRouteAccessIsTaskScoped,
  taskRouteAccessHasSourceText,
} from "@/lib/projects/jobs/task-access";
import { workosAuthMiddleware, type ApiAuthContext, type AuthVariables } from "@/api/auth/workos";
import { rejectIfAiFeaturesUnavailable } from "@/api/billing/ai-features-response";
import {
  apiErrorResponse,
  badRequestResponse,
  conflictResponse,
  forbiddenResponse as sharedForbiddenResponse,
  internalErrorResponse,
  notFoundResponse,
  serviceUnavailableResponse,
} from "@/api/response.schema";
import { createOtaDistributionRoutes } from "@/api/routes/ota-distribution/ota-distribution.route";
import { createProjectQaReportScanRoutes } from "@/api/routes/project/qa-report-scan.route";
import { createProjectContentSyncRoutes } from "@/api/routes/project/project-content-sync.route";
import { createProjectRepositoryRoutes } from "@/api/routes/project/project-repositories.route";
import { translationsNotFoundResponse } from "@/api/routes/public-translations/public-translations.shared";
import {
  enqueueFileUploadedActivity,
  enqueueStringSegmentApprovedActivity,
  enqueueStringSegmentCommentedActivity,
  enqueueStringSegmentHiddenActivity,
  enqueueStringSegmentLockedActivity,
  enqueueStringSegmentTranslationUpdatedActivity,
  sessionActivityActor,
} from "@/lib/activity-log/file-segment-events";
import { enqueueActivityLogEvent } from "@/lib/activity-log/activity-log-writer";
import { db, schema } from "@/lib/database/client";
import type { Project } from "@/lib/database/types";
import { getFileStorageAdapter } from "@/lib/file-storage/get-file-storage-adapter";
import type { FileStorageAdapter } from "@/lib/file-storage/types";
import { PRODUCT_USAGE_ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { serverAnalytics } from "@/lib/analytics/server";
import { isReleaseContentEditorAllFilesEnabled } from "@/lib/flags/release-flags";
import { createLogger } from "@/lib/log";
import { isProjectIdentifierTaken } from "@/lib/projects/issue-identifier/allocate-issue-identifier";
import { projectIssueIdentifierSchema } from "@/lib/projects/issue-identifier/project-issue-identifier";
import {
  projectHasContent,
  sameLocale,
} from "@/lib/projects/source-locale-lock/project-has-content";
import {
  createRepositorySourceFileVersion,
  createStoredFile,
  getLatestRepositorySourceFileVersion,
} from "@/lib/file-storage/records";
import { sourceContentType } from "@/lib/file-storage/source-file-metadata";
import {
  isContentEditorAllFilesSourcePath,
  parseCatSourcePathsFilter,
} from "@/lib/projects/content-editor-all-files";
import { importCatBilingualRows } from "@/lib/projects/content-editor/content-editor-bilingual-import-apply";
import { isTranslationFileCompatible } from "@/lib/projects/files/bilingual-file-inspection";
import { getTranslationFileImport } from "@/lib/projects/files/translation-file-import-state";
import {
  inferCatBilingualFormat,
  maxCatFilteredExportSegments,
} from "@/lib/projects/content-editor/content-editor-filtered-export";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import { projectBranchService } from "@/lib/projects/branches/project-branch-service";
import { listProjectKeyTags } from "@/lib/projects/jobs/key-job";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";

import {
  getTmsProviderLiveContentEditorAllFiles,
  getTmsProviderLiveCatFile,
  getTmsProviderLiveCatLabels,
  getTmsProviderLiveCatSegmentComments,
  getTmsProviderLiveCatSegmentTarget,
  getTmsProviderLiveFileDetail,
  getTmsProviderLiveProject,
  getTmsProviderLiveProjectLocaleReadiness,
  listTmsProviderLiveFileProgress,
  listTmsProviderLiveFilesForProject,
  listTmsProviderLiveHiddenFiles,
  listTmsProviderLiveProjectBranches,
  saveTmsProviderLiveCatTranslation,
  saveTmsProviderLiveCatComment,
  setTmsProviderLiveCatStringsHidden,
  resolveTmsProviderLiveCatComment,
} from "@/lib/providers/jobs/tms-provider-live";
import { normalizeProviderLocaleProgress } from "@/lib/projects/locale-progress/provider-locale-progress";
import { listOrganizationProjects } from "@/lib/projects/organization/organization-project-service";
import {
  getNativeProjectContentEditorFile,
  getNativeProjectContentEditorSegmentComments,
  fileBackedCatSegmentIds,
  getNativeProjectContentEditorSegmentTarget,
  resolveNativeProjectContentEditorLegacyIssueComment,
  saveNativeProjectContentEditorComment,
  saveNativeProjectContentEditorTranslation,
  setNativeProjectContentEditorStringsHidden,
  setNativeProjectContentEditorKeyMaxLength,
} from "@/lib/projects/content-editor/native-content-editor-service";
import {
  trackNativeCatCommentProductUsage,
  trackNativeCatTranslationProductUsage,
} from "@/lib/projects/content-editor/native-cat-product-analytics";
import {
  enrichExternalContentEditorFileImageFields,
  enrichExternalContentEditorTranslationImageFields,
  getExternalContentEditorStringOverlay,
  setExternalContentEditorStringTreatAsImage,
  storeExternalContentEditorImageUpload,
  cleanupFailedExternalContentEditorImageUpload,
} from "@/lib/projects/content-editor/external-content-editor-string-overlay-service";
import {
  attachCatSegmentLocks,
  listLockedCatSegmentIds,
  setCatSegmentLocks,
} from "@/lib/projects/content-editor/content-editor-segment-lock-service";
import { resolveProjectFileContentEditorPagination } from "@/lib/projects/content-editor/project-file-content-editor-pagination";
import { listContentEditorActivityLogs } from "@/lib/projects/content-editor/content-editor-activity-log-service";
import {
  getProjectFileDetail,
  listFilteredProjectFiles,
} from "@/lib/projects/files/project-file-service";
import { enqueueSourceFileIngestAfterUpload } from "@/lib/projects/files/source-file-ingest";
import { deleteRepositorySourceFile } from "@/lib/projects/files/source-file-delete";
import { moveRepositorySourceFile } from "@/lib/projects/files/source-file-move";
import {
  getRepositorySourceFileSegmentation,
  updateRepositorySourceFileSegmentation,
} from "@/lib/projects/files/source-file-segmentation";
import {
  getProjectPlaceholderPatterns,
  getRepositorySourceFilePlaceholderSettings,
  type RepositorySourceFilePlaceholderSettings,
  updateProjectPlaceholderPatterns,
  updateRepositorySourceFilePlaceholderSettings,
} from "@/lib/projects/files/source-file-message-format";
import {
  getRepositorySourceFileImportSettings,
  updateRepositorySourceFileImportSettings,
} from "@/lib/projects/files/source-file-import-settings";
import { localizeAndStoreDocumentVariant } from "@/lib/projects/files/document-variant-service";
import {
  imageEditReferenceCount,
  imageEditRequestSchema,
  imageEditUsesMask,
} from "@/lib/projects/files/image-edit";
import {
  editAndStoreImageVariant,
  localizeAndStoreImageVariant,
  projectImageAssetPath,
  replaceImageVariantBytes,
  updateImageVariantStatus,
} from "@/lib/projects/files/image-variant-service";
import {
  isImageUrlContentKind,
  localizeImageUrlTranslation,
  replaceImageUrlTranslationBytes,
  setTranslationKeyTreatAsImage,
} from "@/lib/projects/files/image-url-translation-service";
import {
  localizeAndStoreVideoVariant,
  projectVideoAssetPath,
  replaceVideoVariantBytes,
  updateVideoVariantStatus,
} from "@/lib/projects/files/video-variant-service";
import {
  isVideoUrlContentKind,
  localizeVideoUrlTranslation,
  replaceVideoUrlTranslationBytes,
  setTranslationKeyTreatAsVideo,
} from "@/lib/projects/files/video-url-translation-service";
import { loadProjectLottieTranslationDownload } from "@/lib/projects/files/lottie-translation-download";
import { loadProjectSubtitleTranslationDownload } from "@/lib/projects/files/subtitle-translation-download";
import {
  loadProjectTxtTranslationDownload,
  txtTranslationDownloadFailure,
} from "@/lib/projects/files/txt-translation-download";
import { loadProjectHtmlTranslationDownload } from "@/lib/projects/files/html-translation-download";
import { loadProjectSourceFormatTranslationDownload } from "@/lib/projects/files/source-format-translation-download";
import { translationFileUnavailableResponse } from "@/api/routes/public-translations/public-translations.shared";
import {
  loadProjectOfficeTranslationDownload,
  officeTranslationDownloadFailure,
  officeTranslationDownloadFilename,
} from "@/lib/projects/files/office-translation-download";
import {
  loadProjectPdfTranslationDownload,
  pdfTranslationDownloadFailure,
} from "@/lib/projects/files/pdf-translation-download";
import {
  fileVariantDownloadName,
  loadProjectFileVariant,
} from "@/lib/projects/files/file-variant-download";
import {
  lookupCachedProjectFileStringRepositoryContext,
  lookupProjectFileStringRepositoryContext,
} from "@/lib/projects/string-context/project-string-context-service";
import {
  getRepositorySourceFileByPath,
  loadProjectTranslationsAsPrefilledEntries,
} from "@/lib/projects/translations/project-translation-service";
import type { ExternalTmsFileKeyMetadata } from "@/lib/providers/jobs/tms-provider-types";
import type {
  JobQueue,
  TranslationFileImportQueue,
  TranslationJobEventData,
  ProjectContentSyncQueue,
  TranslationQaScanQueue,
} from "@/lib/workflow/types";
import {
  createTranslationFileImportQueue,
  createTranslationJobEventQueue,
  createTranslationQaScanQueue,
} from "@/workflows/adapters";

import {
  maxProjectFileUploadBytes,
  projectFileCatSegmentParamsSchema,
  projectFileCatSegmentQuerySchema,
  projectFileCatProviderActivityLogQuerySchema,
  projectFileCatQuerySchema,
  projectFileCatConcordanceBodySchema,
  projectFileCatTmSegmentGetQuerySchema,
  projectFileCatTmSegmentPatchBodySchema,
  projectFileCatTmSegmentDeleteQuerySchema,
  projectFileCatTmSegmentRecordParamsSchema,
  projectFileCatCommentBodySchema,
  projectFileCatCommentResolveBodySchema,
  projectFileCatHiddenStringsBodySchema,
  projectFileCatLockedStringsBodySchema,
  projectFileCatMaxLengthBodySchema,
  projectFileCatBranchQuerySchema,
  projectFileCatImageRegenerateBodySchema,
  projectFileCatImageStatusBodySchema,
  projectFileCatRecommendationBodySchema,
  projectFileCatTreatAsImageBodySchema,
  projectFileCatTreatAsVideoBodySchema,
  projectFileCatTranslationBodySchema,
  projectFileCatVisualContextBodySchema,
  projectFileDetailQuerySchema,
  projectFileSegmentationQuerySchema,
  projectFileDeleteQuerySchema,
  moveProjectFileBodySchema,
  updateProjectFileSegmentationBodySchema,
  projectFileMessageFormatQuerySchema,
  updateProjectFileMessageFormatBodySchema,
  updateProjectPlaceholderPatternsBodySchema,
  projectFileImportSettingsQuerySchema,
  updateProjectFileImportSettingsBodySchema,
  projectFileStringContextBodySchema,
  projectFileUploadBodySchema,
  projectFileTranslationImportBodySchema,
  projectFileTranslationImportParamsSchema,
  projectFileTranslationDownloadQuerySchema,
  projectFileProgressQuerySchema,
  projectFilesQuerySchema,
  projectIdParamsSchema,
  projectFileCatCommentIdParamsSchema,
  updateProjectBodySchema,
  type ProjectFileContentEditorQuery,
  type ProjectFileContentEditorQueueFile,
  type UpdateProjectBody,
} from "./project.schema";
import {
  getVisibleTeamIds,
  hasOrganizationWideProjectAccess,
  resolveCallerProjectAccessLevel,
} from "@/api/auth/team-access";
import {
  canApproveImportedTranslations,
  effectiveTranslationImportStatus,
} from "@/lib/projects/files/translation-import-policy";
import { normalizeProjectLocalePatch, type ProjectLocalePatchError } from "@/lib/i18n/locales";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { env } from "@/lib/env";
import {
  deleteStagedProjectUpload,
  isClientTokenRequest,
  issueStagedProjectUploadToken,
  readStagedProjectUpload,
} from "@/api/routes/project/project-file-staged-upload";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";
import { ensureOrganizationProjectRecord } from "@/lib/projects/organization/organization-project-service";
import { normalizeProjectId } from "@/lib/projects/identity/project-id";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

import {
  getProjectTeamContext,
  hasAttachedGlossarySourceLocaleConflict,
  listAttachedTeamGlossaries,
  listContributorTeams,
} from "@/lib/glossary/attached-team-glossaries";
import {
  isGlossaryContributorRole,
  isGlossaryManageAllowed,
} from "@/api/routes/glossary/glossary.shared";
import {
  isAiActionAllowed,
  isMemoryWriteAllowed,
  isReviewApproveAllowed,
  isWriteBackTranslationAllowed,
  isProjectContentEditorBehaviorMutationAllowed,
} from "@/api/auth/capability-guards";
import {
  projectForbiddenResponse,
  getOwnedProject,
  getOwnedProjectRecord,
  invalidProjectPayloadResponse,
  isProjectMutationAllowed,
  ownedProjectWhere,
  projectNotFoundResponse,
  providerProjectUnavailableResponse,
  contentEditorAllFilesProviderKindFromTarget,
  resolveProjectResourceTarget,
  scheduleProjectNotFoundDiagnostics,
  tmsProviderLiveErrorResponse,
  unsupportedProjectFileResponse,
} from "./project.shared";
import { createJobRoutes } from "./job.route";
import { createIssueSheetRoutes } from "./issue-sheet.route";
import { createProjectAssetRoutes } from "./project-assets.route";
import { createTranslationAsSourceRoutes } from "./translation-as-source.route";
import { createProjectBranchRoutes } from "./project-branches.route";
import {
  generateContentEditorAiRecommendation,
  loadContentEditorSegmentConcordance,
  toLookupOnlyConcordance,
  loadContentEditorSegmentVisualContext,
} from "@/lib/translation/content-editor-core";
import {
  deleteContentEditorExternalTmSegmentRecord,
  loadContentEditorExternalTmSegment,
  updateContentEditorExternalTmSegment,
  type ContentEditorExternalTmSegmentError,
} from "@/lib/translation/content-editor-external-tm-segment";
import {
  inferSupportedDocumentTranslationFileFormat,
  inferSupportedFileTranslationFileFormat,
  inferSupportedImageTranslationFileFormat,
  inferSupportedOfficeTranslationFileFormat,
  inferSupportedSourceUploadFormat,
  inferSupportedTranslationFileFormat,
  inferSupportedVideoTranslationFileFormat,
  inferSupportedWholeFileTranslationFileFormat,
  looksLikeImageUrl,
  looksLikeVideoUrl,
} from "@/lib/translation/file-formats";

type ProjectUpdateErrorCode =
  | "invalid_project_team"
  | "external_project_locales_readonly"
  | "project_source_locale_attached_glossaries"
  | "source_locale_locked"
  | "identifier_taken"
  | "invalid_identifier"
  | ProjectLocalePatchError;

type ProjectUpdateError = {
  code: ProjectUpdateErrorCode;
  message?: string;
};

type ProjectUpdateResult = Result<Project | null, ProjectUpdateError>;

const projectLocalePatchErrorMessages: Record<
  Exclude<
    ProjectUpdateErrorCode,
    "invalid_project_team" | "identifier_taken" | "invalid_identifier" | "source_locale_locked"
  >,
  string
> = {
  external_project_locales_readonly: "External TMS project locales are read-only",
  project_source_locale_attached_glossaries:
    "Cannot change the project source locale while attached glossaries use a different source locale",
  invalid_source_locale: "Invalid source locale",
  invalid_target_locales: "Invalid target locales",
  source_in_targets: "Source locale cannot also be a target locale",
};

type ProjectStore = {
  getById(auth: ApiAuthContext, projectId: string): Promise<Project | null>;
  update(
    auth: ApiAuthContext,
    projectId: string,
    payload: UpdateProjectBody,
  ): Promise<ProjectUpdateResult>;
};

async function countOpenJobs(auth: ApiAuthContext, projectId: string): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(schema.jobs)
    .where(
      and(
        eq(schema.jobs.organizationId, auth.organization.localOrganizationId),
        eq(schema.jobs.projectId, projectId),
        inArray(schema.jobs.status, ["queued", "running", "waiting_for_review"]),
      ),
    );
  return row?.count ?? 0;
}

async function resolveProjectTeamId(auth: ApiAuthContext, requestedTeamId?: string) {
  if (requestedTeamId) {
    if (!hasOrganizationWideProjectAccess(auth)) {
      const visibleTeamIds = await getVisibleTeamIds(auth);
      if (!visibleTeamIds.includes(requestedTeamId)) {
        return null;
      }
    }

    const [team] = await db
      .select({ id: schema.teams.id })
      .from(schema.teams)
      .where(
        and(
          eq(schema.teams.id, requestedTeamId),
          eq(schema.teams.organizationId, auth.organization.localOrganizationId),
          // A vendor team owns no projects (`vendor-access.ts`).
          eq(schema.teams.isVendor, false),
        ),
      )
      .limit(1);

    return team?.id ?? null;
  }

  if (auth.activeTeam) {
    return auth.activeTeam.id;
  }

  const defaultTeam = await ensureDefaultWorkspaceTeam(auth.organization.localOrganizationId);
  return defaultTeam.id;
}

const projectStore: ProjectStore = {
  async getById(auth, projectId) {
    const [project] = await db
      .select()
      .from(schema.projects)
      .where(await ownedProjectWhere(auth, projectId))
      .limit(1);

    return project ?? null;
  },
  async update(auth, projectId, payload): Promise<ProjectUpdateResult> {
    const existing = await this.getById(auth, projectId);
    if (!existing) {
      return ok(null);
    }

    const { teamId, sourceLocale, targetLocales, identifier, ...updates } = payload;
    const updateValues: typeof updates & {
      teamId?: string;
      sourceLocale?: string;
      targetLocales?: string[];
      identifier?: string;
    } = { ...updates };

    if (existing.source === "external_tms") {
      delete updateValues.name;
      delete updateValues.description;
      delete updateValues.translationContext;
    }

    if (identifier !== undefined) {
      const parsedIdentifier = projectIssueIdentifierSchema.safeParse(identifier);
      if (!parsedIdentifier.success) {
        return err({
          code: "invalid_identifier",
          message: "Invalid project identifier",
        });
      }

      if (parsedIdentifier.data !== existing.identifier) {
        const taken = await isProjectIdentifierTaken({
          organizationId: existing.organizationId,
          identifier: parsedIdentifier.data,
          excludeProjectId: projectId,
        });

        if (taken) {
          return err({
            code: "identifier_taken",
            message: "Project identifier is already in use in this organization",
          });
        }

        updateValues.identifier = parsedIdentifier.data;
      }
    }

    if (teamId !== undefined) {
      const resolvedTeamId = await resolveProjectTeamId(auth, teamId);
      if (!resolvedTeamId) {
        return err({ code: "invalid_project_team" });
      }

      updateValues.teamId = resolvedTeamId;
    }

    if (
      existing.source === "external_tms" &&
      (sourceLocale !== undefined || targetLocales !== undefined)
    ) {
      return err({
        code: "external_project_locales_readonly",
        message: projectLocalePatchErrorMessages.external_project_locales_readonly,
      });
    }

    if (sourceLocale !== undefined || targetLocales !== undefined) {
      const normalized = normalizeProjectLocalePatch({
        existingSourceLocale: existing.sourceLocale,
        existingTargetLocales: existing.targetLocales,
        sourceLocale,
        targetLocales,
      });

      if ("error" in normalized) {
        return err({
          code: normalized.error,
          message: projectLocalePatchErrorMessages[normalized.error],
        });
      }

      if (normalized.sourceLocale !== undefined) {
        updateValues.sourceLocale = normalized.sourceLocale;
      }
      if (normalized.targetLocales !== undefined) {
        updateValues.targetLocales = normalized.targetLocales;
      }
    }

    if (Object.keys(updateValues).length === 0) {
      return ok(existing);
    }

    if (updateValues.sourceLocale !== undefined) {
      const projectWhere = await ownedProjectWhere(auth, projectId);
      return db.transaction(async (tx) => {
        const [lockedProject] = await tx
          .select({ id: schema.projects.id })
          .from(schema.projects)
          .where(projectWhere)
          .limit(1)
          .for("update");

        if (!lockedProject) {
          return ok(null);
        }

        if (
          !sameLocale(updateValues.sourceLocale, existing.sourceLocale) &&
          (await projectHasContent(projectId, tx))
        ) {
          return err({
            code: "source_locale_locked",
            message:
              "The source locale cannot change once the project has strings, translations or source files",
          });
        }

        if (
          await hasAttachedGlossarySourceLocaleConflict(projectId, updateValues.sourceLocale!, tx)
        ) {
          return err({
            code: "project_source_locale_attached_glossaries",
            message: projectLocalePatchErrorMessages.project_source_locale_attached_glossaries,
          });
        }

        const [project] = await tx
          .update(schema.projects)
          .set(updateValues)
          .where(projectWhere)
          .returning();

        return ok(project ?? null);
      });
    }

    const [project] = await db
      .update(schema.projects)
      .set(updateValues)
      .where(await ownedProjectWhere(auth, projectId))
      .returning();

    return ok(project ?? null);
  },
};

const validateProjectParams = validator("param", (value, c) => {
  const parsed = projectIdParamsSchema.safeParse(value);
  const rawProjectId =
    typeof value === "object" && value !== null && "projectId" in value
      ? typeof (value as { projectId?: unknown }).projectId === "string"
        ? (value as { projectId: string }).projectId
        : ""
      : "";

  if (!parsed.success) {
    projectDetailRouteLogger.warn(
      {
        route: "project.detail.params",
        organizationId: c.var.auth?.organization.localOrganizationId ?? null,
        ...projectIdEncodingDiagnostics(rawProjectId, normalizeProjectId(rawProjectId) as string),
        validationIssueCodes: parsed.error.issues.map((issue) => issue.code),
      },
      "project id param validation failed",
    );
    return projectNotFoundResponse(c);
  }

  return parsed.data;
});

const validateProjectFileTranslationImportParams = validator("param", (value, c) => {
  const parsed = projectFileTranslationImportParamsSchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileContentEditorCommentIdParams = validator("param", (value, c) => {
  const parsed = projectFileCatCommentIdParamsSchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileDetailQuery = validator("query", (value, c) => {
  const parsed = projectFileDetailQuerySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileSegmentationQuery = validator("query", (value, c) => {
  const parsed = projectFileSegmentationQuerySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileDeleteQuery = validator("query", (value, c) => {
  const parsed = projectFileDeleteQuerySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateMoveProjectFileBody = validator("json", (value, c) => {
  const parsed = moveProjectFileBodySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateUpdateProjectFileSegmentationBody = validator("json", (value, c) => {
  const parsed = updateProjectFileSegmentationBodySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileMessageFormatQuery = validator("query", (value, c) => {
  const parsed = projectFileMessageFormatQuerySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateUpdateProjectFileMessageFormatBody = validator("json", (value, c) => {
  const parsed = updateProjectFileMessageFormatBodySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateUpdateProjectPlaceholderPatternsBody = validator("json", (value, c) => {
  const parsed = updateProjectPlaceholderPatternsBodySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

function placeholderSettingsResponse(settings: RepositorySourceFilePlaceholderSettings) {
  return {
    messageFormat: settings.messageFormat,
    placeholderPatterns: settings.placeholderPatterns,
    usesProjectPlaceholderPatterns: settings.filePlaceholderPatterns === null,
    projectPlaceholderPatterns: settings.projectPlaceholderPatterns,
  };
}

const validateProjectFileImportSettingsQuery = validator("query", (value, c) => {
  const parsed = projectFileImportSettingsQuerySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateUpdateProjectFileImportSettingsBody = validator("json", (value, c) => {
  const parsed = updateProjectFileImportSettingsBodySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileContentEditorSegmentParams = validator("param", (value, c) => {
  const parsed = projectFileCatSegmentParamsSchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileContentEditorSegmentQuery = validator("query", (value, c) => {
  const parsed = projectFileCatSegmentQuerySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileContentEditorProviderActivityLogQuery = validator("query", (value, c) => {
  const parsed = projectFileCatProviderActivityLogQuerySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileContentEditorQuery = validator("query", (value, c) => {
  const parsed = projectFileCatQuerySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileContentEditorTranslationBody = validator("json", (value, c) => {
  const parsed = projectFileCatTranslationBodySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileContentEditorCommentBody = validator("json", (value, c) => {
  const parsed = projectFileCatCommentBodySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileContentEditorCommentResolveBody = validator("json", (value, c) => {
  const parsed = projectFileCatCommentResolveBodySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileContentEditorConcordanceBody = validator("json", (value, c) => {
  const parsed = projectFileCatConcordanceBodySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileCatTmSegmentQuery = validator("query", (value, c) => {
  const parsed = projectFileCatTmSegmentGetQuerySchema.safeParse(value);
  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }
  return parsed.data;
});

const validateProjectFileCatTmSegmentPatchBody = validator("json", (value, c) => {
  const parsed = projectFileCatTmSegmentPatchBodySchema.safeParse(value);
  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }
  return parsed.data;
});

const validateProjectFileCatTmSegmentDeleteQuery = validator("query", (value, c) => {
  const parsed = projectFileCatTmSegmentDeleteQuerySchema.safeParse(value);
  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }
  return parsed.data;
});

const validateProjectFileCatTmSegmentRecordParams = validator("param", (value, c) => {
  const parsed = projectFileCatTmSegmentRecordParamsSchema.safeParse(value);
  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }
  return parsed.data;
});

function contentEditorExternalTmSegmentErrorResponse(
  c: Parameters<typeof notFoundResponse>[0],
  error: ContentEditorExternalTmSegmentError,
) {
  if (error.code === "invalid_tm_segment") {
    return badRequestResponse(c, error.code, error.message);
  }
  if (error.code === "tm_segment_unsupported") {
    return badRequestResponse(c, error.code, error.message);
  }
  return notFoundResponse(c, error.code, error.message);
}

const validateProjectFileContentEditorVisualContextBody = validator("json", (value, c) => {
  const parsed = projectFileCatVisualContextBodySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileContentEditorRecommendationBody = validator("json", (value, c) => {
  const parsed = projectFileCatRecommendationBodySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileContentEditorHiddenStringsBody = validator("json", (value, c) => {
  const parsed = projectFileCatHiddenStringsBodySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileContentEditorLockedStringsBody = validator("json", (value, c) => {
  const parsed = projectFileCatLockedStringsBodySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileContentEditorMaxLengthBody = validator("json", (value, c) => {
  const parsed = projectFileCatMaxLengthBodySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileContentEditorBranchQuery = validator("query", (value, c) => {
  const parsed = projectFileCatBranchQuerySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileContentEditorImageRegenerateBody = validator("json", (value, c) => {
  const parsed = projectFileCatImageRegenerateBodySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileContentEditorImageStatusBody = validator("json", (value, c) => {
  const parsed = projectFileCatImageStatusBodySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileContentEditorTreatAsImageBody = validator("json", (value, c) => {
  const parsed = projectFileCatTreatAsImageBodySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileContentEditorTreatAsVideoBody = validator("json", (value, c) => {
  const parsed = projectFileCatTreatAsVideoBodySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileStringContextBody = validator("json", (value, c) => {
  const parsed = projectFileStringContextBodySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

function asString(value: unknown) {
  return typeof value === "string" ? value : undefined;
}

function asFile(value: unknown) {
  return asFiles(value)[0] ?? null;
}

function asFiles(value: unknown) {
  const values = Array.isArray(value) ? value : value ? [value] : [];
  return values.filter((item): item is File => item instanceof File && item.size > 0);
}

function asStrings(value: unknown) {
  const values = Array.isArray(value) ? value : value === undefined ? [] : [value];
  return values.filter((item): item is string => typeof item === "string");
}

type UploadedProjectFile = {
  name: string;
  type: string;
  content: ArrayBuffer;
};

type UploadedProjectFileError = "file_required" | "staged_upload_not_found" | "file_too_large";

/** Reads the file from the form body, or from blob storage when the browser staged it there. */
async function resolveUploadedProjectFile(input: {
  body: Record<string, unknown>;
  projectId: string;
  adapter: FileStorageAdapter;
}): Promise<Result<UploadedProjectFile, UploadedProjectFileError>> {
  const file = asFile(input.body.file);
  if (file) {
    return ok({ name: file.name, type: file.type, content: await file.arrayBuffer() });
  }

  const pathname = asString(input.body.uploadPathname)?.trim();
  const filename = asString(input.body.filename)?.trim();
  if (!pathname || !filename || filename.length > 512) {
    return err("file_required");
  }

  const staged = await readStagedProjectUpload({
    adapter: input.adapter,
    projectId: input.projectId,
    pathname,
    maxBytes: maxProjectFileUploadBytes,
  });
  if (!staged.ok && staged.error === "invalid_pathname") {
    return err("file_required");
  }
  // The bytes are in memory now, and a retry uploads again, so the staged copy is no longer needed.
  await deleteStagedProjectUpload(input.adapter, pathname);
  if (!staged.ok) {
    return err(staged.error === "too_large" ? "file_too_large" : "staged_upload_not_found");
  }
  if (staged.content.byteLength === 0) {
    return err("file_required");
  }

  return ok({
    name: filename,
    type: asString(input.body.contentType)?.trim() || staged.contentType || "",
    content: staged.content,
  });
}

function uploadedProjectFileErrorResponse(c: Context, error: UploadedProjectFileError) {
  switch (error) {
    case "file_required":
      return invalidProjectPayloadResponse(c);
    case "staged_upload_not_found":
      return badRequestResponse(
        c,
        "staged_upload_not_found",
        "The uploaded file could not be found. Upload it again.",
      );
    case "file_too_large":
      return badRequestResponse(c, "file_upload_too_large", "File upload is too large");
    default:
      return assertNever(error);
  }
}

async function getNativeContentEditorTranslationKey(input: {
  organizationId: string;
  projectId: string;
  translationKeyId: string;
}) {
  const [key] = await db
    .select({
      id: schema.projectTranslationKeys.id,
      sourceText: schema.projectTranslationKeys.sourceText,
      metadata: schema.projectTranslationKeys.metadata,
    })
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.id, input.translationKeyId),
        eq(schema.projectTranslationKeys.organizationId, input.organizationId),
        eq(schema.projectTranslationKeys.projectId, input.projectId),
      ),
    )
    .limit(1);
  return key ?? null;
}

function isNativeVideoUrlKey(key: {
  sourceText: string;
  metadata: Record<string, unknown> | null;
}) {
  return isVideoUrlContentKind(key.metadata) || looksLikeVideoUrl(key.sourceText);
}

const stringContextRouteLogger = createLogger("project-file-string-context-route");
const projectDetailRouteLogger = createLogger("project-detail-route");
const projectFileRouteLogger = createLogger("project-file-route");

function projectIdEncodingDiagnostics(rawProjectId: string, validatedProjectId: string) {
  let singleDecodedProjectId: string | undefined;
  try {
    const decoded = decodeURIComponent(rawProjectId);
    if (decoded !== rawProjectId) {
      singleDecodedProjectId = decoded;
    }
  } catch {
    singleDecodedProjectId = undefined;
  }

  return {
    rawPathProjectId: rawProjectId,
    validatedProjectId,
    singleDecodedProjectId,
    validatedMatchesRaw: validatedProjectId === rawProjectId,
    validatedMatchesSingleDecoded:
      singleDecodedProjectId !== undefined
        ? validatedProjectId === singleDecodedProjectId
        : undefined,
  };
}

const validateProjectFilesQuery = validator("query", (value, c) => {
  const parsed = projectFilesQuerySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateProjectFileProgressQuery = validator("query", (value, c) => {
  const parsed = projectFileProgressQuerySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

const validateUpdateProjectBody = validator("json", (value, c) => {
  const parsed = updateProjectBodySchema.safeParse(value);

  if (!parsed.success) {
    return invalidProjectPayloadResponse(c);
  }

  return parsed.data;
});

type CreateProjectRoutesOptions = {
  jobQueue?: JobQueue<TranslationJobEventData>;
  fileStorageAdapter?: FileStorageAdapter;
  translationFileImportQueue?: TranslationFileImportQueue;
  translationQaScanQueue?: TranslationQaScanQueue;
  projectContentSyncQueue?: ProjectContentSyncQueue;
  deferAfterResponse?: (task: () => Promise<unknown>) => void;
};

async function withCatTeamGlossaryContext(
  auth: AuthVariables["auth"],
  projectId: string,
  contentEditorQueue: ProjectFileContentEditorQueueFile,
): Promise<ProjectFileContentEditorQueueFile> {
  const [teamGlossaries, projectTeam, contributorTeams] = await Promise.all([
    listAttachedTeamGlossaries(projectId),
    getProjectTeamContext(projectId),
    listContributorTeams(auth.user.localUserId, auth.organization.localOrganizationId, {
      organizationWideAccess: isGlossaryManageAllowed(auth.membership.role),
    }),
  ]);
  return {
    ...contentEditorQueue,
    teamGlossaries,
    contributorTeams,
    canContributeTeamGlossary:
      contentEditorQueue.provider == null && isGlossaryContributorRole(auth.membership.role),
    ...(projectTeam?.teamId ? { projectTeamId: projectTeam.teamId } : {}),
    ...(projectTeam?.teamName ? { teamName: projectTeam.teamName } : {}),
    ...(projectTeam?.teamSlug ? { projectTeamSlug: projectTeam.teamSlug } : {}),
  };
}

export async function loadProjectFileContentEditorQueue(
  auth: AuthVariables["auth"],
  projectId: string,
  query: ProjectFileContentEditorQuery,
) {
  const pagination = resolveProjectFileContentEditorPagination(query);
  const target = await resolveProjectResourceTarget(auth, projectId);
  const organizationSlug = auth.organization.slug ?? auth.organization.localOrganizationId;
  const allFiles = isContentEditorAllFilesSourcePath(query.sourcePath);
  const sourcePathsFilter = allFiles ? parseCatSourcePathsFilter(query.sourcePaths) : null;

  if (allFiles) {
    const providerKind = contentEditorAllFilesProviderKindFromTarget(target);
    // Provider support lives in decide(); Flags Explorer overrides still win.
    if (!(await isReleaseContentEditorAllFilesEnabled(providerKind))) {
      return { kind: "feature_unavailable" as const };
    }
  }

  if (target.kind === "provider_unavailable") {
    return { kind: "provider_unavailable" as const, target };
  }

  if (target.kind !== "provider") {
    const project = await getOwnedProject(auth, projectId);
    if (!project) {
      return { kind: "project_not_found" as const };
    }

    const contentEditorQueue = await getNativeProjectContentEditorFile({
      organizationId: auth.organization.localOrganizationId,
      projectId,
      sourcePath: query.sourcePath,
      targetLocale: query.targetLocale,
      canEditTranslations: isWriteBackTranslationAllowed(auth.membership.role),
      organizationSlug,
      pagination,
      sourcePaths: sourcePathsFilter,
      branchName: query.branch,
    });

    if (!contentEditorQueue) {
      return { kind: "source_file_not_found" as const };
    }

    return {
      kind: "ok" as const,
      contentEditorQueue: await withCatTeamGlossaryContext(
        auth,
        projectId,
        await attachCatSegmentLocks({
          organizationId: auth.organization.localOrganizationId,
          projectId,
          contentEditorQueue,
        }),
      ),
    };
  }

  try {
    const contentEditorQueue = allFiles
      ? await getTmsProviderLiveContentEditorAllFiles(
          auth.organization.localOrganizationId,
          target.externalProjectId,
          query.targetLocale,
          {
            actorUserId: auth.user.localUserId,
            canEditTranslations: isWriteBackTranslationAllowed(auth.membership.role),
            pagination,
            sourcePaths: sourcePathsFilter,
          },
        )
      : await getTmsProviderLiveCatFile(
          auth.organization.localOrganizationId,
          target.externalProjectId,
          query.sourcePath,
          query.targetLocale,
          {
            actorUserId: auth.user.localUserId,
            canEditTranslations: isWriteBackTranslationAllowed(auth.membership.role),
            externalResourceId: query.externalResourceId,
            resourceType: query.resourceType,
            pagination,
          },
        );

    if (!contentEditorQueue) {
      return { kind: "project_not_found" as const };
    }

    const enrichedCatQueue = await enrichExternalContentEditorFileImageFields({
      organizationId: auth.organization.localOrganizationId,
      projectId,
      contentEditorFile: contentEditorQueue,
    });

    return {
      kind: "ok" as const,
      contentEditorQueue: await withCatTeamGlossaryContext(
        auth,
        projectId,
        await attachCatSegmentLocks({
          organizationId: auth.organization.localOrganizationId,
          projectId,
          contentEditorQueue: enrichedCatQueue,
        }),
      ),
    };
  } catch (error) {
    return { kind: "provider_error" as const, error };
  }
}

async function contentEditorSegmentLockedResponse(
  c: Parameters<typeof conflictResponse>[0],
  input: {
    organizationId: string;
    projectId: string;
    targetLocale: string;
    externalStringId?: string | null;
    externalStringIds?: string[];
  },
) {
  const externalStringIds = [
    ...new Set(
      [...(input.externalStringIds ?? []), input.externalStringId ?? ""]
        .map((id) => id.trim())
        .filter((id) => id.length > 0),
    ),
  ];
  if (externalStringIds.length === 0) {
    return null;
  }

  const lockedIds = await listLockedCatSegmentIds({
    organizationId: input.organizationId,
    projectId: input.projectId,
    targetLocale: input.targetLocale,
    externalStringIds,
  });
  if (lockedIds.size === 0) {
    return null;
  }

  return conflictResponse(c, "translation_locked", "This string is locked. Unlock it to edit.");
}

async function writableProjectFileBranch(
  c: Context<{ Variables: AuthVariables }>,
  projectId: string,
  branch?: string,
) {
  await projectBranchService.ensureDefaultBranch({
    organizationId: c.var.auth.organization.localOrganizationId,
    projectId,
    createdByUserId: c.var.auth.user.localUserId,
  });
  const writableBranch = await projectBranchService.assertWritable({
    projectId,
    branchName: branch,
  });
  if (!writableBranch.ok) {
    if (writableBranch.error === "protected_branch") {
      return {
        ok: false as const,
        response: conflictResponse(c, "protected_branch", "This branch is protected."),
      };
    }
    return {
      ok: false as const,
      response: notFoundResponse(c, "branch_not_found", "Branch not found."),
    };
  }
  return { ok: true as const, branchName: writableBranch.value };
}

function mediaVariantMutationErrorResponse(
  c: Context<{ Variables: AuthVariables }>,
  code: string,
  fallbackMessage: string,
) {
  if (code === "variant_branch_conflict") {
    return conflictResponse(c, code, "This localized file belongs to another version branch.");
  }
  return badRequestResponse(c, code, fallbackMessage);
}

export function createProjectRoutes(options: CreateProjectRoutesOptions = {}) {
  const jobQueue = options.jobQueue ?? createTranslationJobEventQueue();
  const translationFileImportQueue =
    options.translationFileImportQueue ?? createTranslationFileImportQueue();
  const translationQaScanQueue = options.translationQaScanQueue ?? createTranslationQaScanQueue();
  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .get("/", async (c) => {
      const projects = await listOrganizationProjects(c.var.auth);
      return c.json({ projects }, 200);
    })
    .route("/:projectId/jobs", createJobRoutes({ jobQueue }))
    .route("/:projectId/issue-sheet", createIssueSheetRoutes())
    .route("/:projectId/qa-reports", createProjectQaReportScanRoutes({ translationQaScanQueue }))
    .route(
      "/:projectId/content-sync",
      createProjectContentSyncRoutes({ projectContentSyncQueue: options.projectContentSyncQueue }),
    )
    .route("/:projectId/repositories", createProjectRepositoryRoutes())
    .route(
      "/:projectId/assets",
      createProjectAssetRoutes({ fileStorageAdapter: options.fileStorageAdapter }),
    )
    .route(
      "/:projectId/files/translation-source",
      createTranslationAsSourceRoutes({
        fileStorageAdapter: options.fileStorageAdapter,
        deferAfterResponse: options.deferAfterResponse,
      }),
    )
    .route("/:projectId/branches", createProjectBranchRoutes())
    .route("/:projectId/ota-distributions", createOtaDistributionRoutes())
    .get(
      "/:projectId/files/detail/cat/queue",
      validateProjectParams,
      validateProjectFileContentEditorQuery,
      async (c) => {
        const params = c.req.valid("param");
        const query = c.req.valid("query");
        const result = await loadProjectFileContentEditorQueue(c.var.auth, params.projectId, query);

        if (result.kind === "feature_unavailable") {
          return sharedForbiddenResponse(
            c,
            "feature_unavailable",
            "All Files CAT is not enabled for this organization",
          );
        }
        if (result.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, result.target);
        }
        if (result.kind === "project_not_found") {
          return projectNotFoundResponse(c);
        }
        if (result.kind === "source_file_not_found") {
          return badRequestResponse(
            c,
            "source_file_not_found",
            "Source file not found for the given path",
          );
        }
        if (result.kind === "provider_error") {
          return tmsProviderLiveErrorResponse(c, result.error);
        }

        return c.json({ contentEditorQueue: result.contentEditorQueue }, 200);
      },
    )
    .get(
      "/:projectId/files/detail/cat/activity-logs",
      validateProjectParams,
      validateProjectFileContentEditorProviderActivityLogQuery,
      async (c) => {
        const params = c.req.valid("param");
        const query = c.req.valid("query");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }
        if (target.kind !== "provider" && !(await getOwnedProject(c.var.auth, params.projectId))) {
          return projectNotFoundResponse(c);
        }

        const result = await listContentEditorActivityLogs({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          sourcePath: query.sourcePath,
          segmentId: query.segmentId,
          targetLocale: query.targetLocale,
          eventTypes: query.eventTypes?.split(",").map((type) => type.trim()),
          actorKind: query.actorKind,
          since: query.since,
          cursor: query.cursor,
          limit: query.limit,
        });
        if (!result.ok) {
          return badRequestResponse(c, result.error, "Activity log cursor is invalid");
        }

        return c.json({ activityLogs: result.activityLogs, nextCursor: result.nextCursor }, 200);
      },
    )
    .get("/:projectId/files/detail/cat/labels", validateProjectParams, async (c) => {
      const params = c.req.valid("param");
      const auth = c.var.auth;
      const target = await resolveProjectResourceTarget(auth, params.projectId);

      if (target.kind === "provider_unavailable") {
        return providerProjectUnavailableResponse(c, target);
      }

      if (target.kind === "native") {
        if (!(await getOwnedProject(auth, target.projectId))) {
          return projectNotFoundResponse(c);
        }
        const tags = await listProjectKeyTags(
          auth.organization.localOrganizationId,
          target.projectId,
        );
        return c.json({ labels: tags.map((tag) => ({ id: tag, title: tag })) }, 200);
      }

      if (target.kind !== "provider") {
        return c.json({ labels: [] }, 200);
      }

      try {
        const labels = await getTmsProviderLiveCatLabels(
          auth.organization.localOrganizationId,
          target.externalProjectId,
          { actorUserId: auth.user.localUserId },
        );
        return c.json({ labels }, 200);
      } catch (error) {
        return tmsProviderLiveErrorResponse(c, error);
      }
    })
    .get(
      "/:projectId/files/detail/cat/segments/:externalStringId/target",
      validateProjectParams,
      validateProjectFileContentEditorSegmentParams,
      validateProjectFileContentEditorSegmentQuery,
      async (c) => {
        const params = c.req.valid("param");
        const query = c.req.valid("query");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }

        if (target.kind !== "provider") {
          const project = await getOwnedProject(c.var.auth, params.projectId);
          if (!project) {
            return projectNotFoundResponse(c);
          }

          const segmentTarget = await getNativeProjectContentEditorSegmentTarget({
            organizationId: c.var.auth.organization.localOrganizationId,
            projectId: params.projectId,
            sourcePath: query.sourcePath,
            targetLocale: query.targetLocale,
            externalStringId: params.externalStringId,
            organizationSlug:
              c.var.auth.organization.slug ?? c.var.auth.organization.localOrganizationId,
          });

          if (segmentTarget === "not_found") {
            return notFoundResponse(c, "cat_segment_not_found");
          }

          return c.json({ target: segmentTarget }, 200);
        }

        try {
          const segmentTarget = await getTmsProviderLiveCatSegmentTarget(
            c.var.auth.organization.localOrganizationId,
            target.externalProjectId,
            query.sourcePath,
            query.targetLocale,
            params.externalStringId,
            {
              actorUserId: c.var.auth.user.localUserId,
              externalResourceId: query.externalResourceId,
              resourceType: query.resourceType,
            },
          );
          if (segmentTarget === "not_found") {
            return notFoundResponse(c, "cat_segment_not_found");
          }

          if (!query.externalResourceId) {
            return c.json({ target: segmentTarget }, 200);
          }

          const overlay = await getExternalContentEditorStringOverlay({
            organizationId: c.var.auth.organization.localOrganizationId,
            projectId: params.projectId,
            sourcePath: query.sourcePath,
            externalResourceId: query.externalResourceId,
            externalStringId: params.externalStringId,
          });

          return c.json(
            {
              target: segmentTarget
                ? enrichExternalContentEditorTranslationImageFields(segmentTarget, overlay)
                : segmentTarget,
            },
            200,
          );
        } catch (error) {
          return tmsProviderLiveErrorResponse(c, error);
        }
      },
    )
    .get(
      "/:projectId/files/detail/cat/segments/:externalStringId/comments",
      validateProjectParams,
      validateProjectFileContentEditorSegmentParams,
      validateProjectFileContentEditorSegmentQuery,
      async (c) => {
        const params = c.req.valid("param");
        const query = c.req.valid("query");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }

        if (target.kind !== "provider") {
          const project = await getOwnedProject(c.var.auth, params.projectId);
          if (!project) {
            return projectNotFoundResponse(c);
          }

          const comments = await getNativeProjectContentEditorSegmentComments({
            organizationId: c.var.auth.organization.localOrganizationId,
            projectId: params.projectId,
            sourcePath: query.sourcePath,
            targetLocale: query.targetLocale,
            externalStringId: params.externalStringId,
          });

          return c.json({ comments }, 200);
        }

        try {
          const comments = await getTmsProviderLiveCatSegmentComments(
            c.var.auth.organization.localOrganizationId,
            target.externalProjectId,
            query.sourcePath,
            query.targetLocale,
            params.externalStringId,
            {
              actorUserId: c.var.auth.user.localUserId,
              externalResourceId: query.externalResourceId,
              resourceType: query.resourceType,
            },
          );

          return c.json({ comments }, 200);
        } catch (error) {
          return tmsProviderLiveErrorResponse(c, error);
        }
      },
    )
    .post(
      "/:projectId/files/detail/cat/translations/reporting-capture",
      validateProjectParams,
      validateProjectFileContentEditorTranslationBody,
      async (c) => {
        if (!isWriteBackTranslationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }
        if (target.kind === "provider") {
          return badRequestResponse(
            c,
            "provider_cat_deferred",
            "Reporting capture applies to native CAT only",
          );
        }

        // Reports records Go-service saves from their activity events (reporting-capture cron);
        // this route only keeps the product analytics event the browser sends after a save.
        trackNativeCatTranslationProductUsage({ approve: body.approve });

        return c.body(null, 204);
      },
    )
    .post(
      "/:projectId/files/detail/cat/comments/product-usage-capture",
      validateProjectParams,
      validateProjectFileContentEditorCommentBody,
      async (c) => {
        if (!isWriteBackTranslationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }
        if (target.kind === "provider") {
          return badRequestResponse(
            c,
            "provider_cat_deferred",
            "Product usage capture applies to native CAT only",
          );
        }
        if (body.type === "issue") {
          return badRequestResponse(
            c,
            "native_cat_issue_unsupported",
            "Native CAT issues are tracked in Issues.",
          );
        }

        trackNativeCatCommentProductUsage({ type: body.type });

        return c.body(null, 204);
      },
    )
    .post(
      "/:projectId/files/detail/cat/translations",
      validateProjectParams,
      validateProjectFileContentEditorTranslationBody,
      async (c) => {
        if (!isWriteBackTranslationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }

        const lockedResponse = await contentEditorSegmentLockedResponse(c, {
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          targetLocale: body.targetLocale,
          externalStringId: body.externalStringId,
        });
        if (lockedResponse) {
          return lockedResponse;
        }

        if (target.kind !== "provider") {
          const project = await getOwnedProject(c.var.auth, params.projectId);
          if (!project) {
            return projectNotFoundResponse(c);
          }

          const sourceFile = await getRepositorySourceFileByPath({
            organizationId: c.var.auth.organization.localOrganizationId,
            projectId: params.projectId,
            sourcePath: body.sourcePath,
          });

          if (!sourceFile) {
            return badRequestResponse(
              c,
              "source_file_not_found",
              "Source file not found for the given path",
            );
          }

          const translation = await saveNativeProjectContentEditorTranslation({
            organizationId: c.var.auth.organization.localOrganizationId,
            projectId: params.projectId,
            sourcePath: body.sourcePath,
            targetLocale: body.targetLocale,
            translationKeyId: body.externalStringId,
            text: body.text,
            approve: body.approve,
            actorUserId: c.var.auth.user.localUserId,
          });

          if (!translation) {
            return badRequestResponse(c, "translation_key_not_found", "Translation key not found");
          }

          trackNativeCatTranslationProductUsage({ approve: body.approve });

          if (body.approve) {
            await enqueueStringSegmentApprovedActivity({
              ...sessionActivityActor(c.var.auth.user.localUserId),
              organizationId: c.var.auth.organization.localOrganizationId,
              projectId: params.projectId,
              segmentId: body.externalStringId,
              sourcePath: body.sourcePath,
              targetLocale: body.targetLocale,
            });
          }

          return c.json({ translation }, 200);
        }

        try {
          const translation = await saveTmsProviderLiveCatTranslation(
            c.var.auth.organization.localOrganizationId,
            target.externalProjectId,
            body.sourcePath,
            {
              targetLocale: body.targetLocale,
              externalStringId: body.externalStringId,
              externalResourceId: body.externalResourceId,
              text: body.text,
            },
            { actorUserId: c.var.auth.user.localUserId },
          );
          if (!translation) {
            return projectNotFoundResponse(c);
          }

          serverAnalytics.track(
            translation.isApproved
              ? PRODUCT_USAGE_ANALYTICS_EVENTS.contentEditorSegmentApproved
              : PRODUCT_USAGE_ANALYTICS_EVENTS.contentEditorSegmentDraftSaved,
            {
              source: "external_tms",
              status: translation.isApproved ? "approved" : "draft",
            },
          );

          await enqueueStringSegmentTranslationUpdatedActivity({
            ...sessionActivityActor(c.var.auth.user.localUserId),
            organizationId: c.var.auth.organization.localOrganizationId,
            projectId: params.projectId,
            segmentId: body.externalStringId,
            sourcePath: body.sourcePath,
            targetLocale: body.targetLocale,
            nextStatus: translation.isApproved ? "approved" : "translated",
          });

          if (translation.isApproved) {
            await enqueueStringSegmentApprovedActivity({
              ...sessionActivityActor(c.var.auth.user.localUserId),
              organizationId: c.var.auth.organization.localOrganizationId,
              projectId: params.projectId,
              segmentId: body.externalStringId,
              sourcePath: body.sourcePath,
              targetLocale: body.targetLocale,
            });
          }

          return c.json({ translation }, 200);
        } catch (error) {
          return tmsProviderLiveErrorResponse(c, error);
        }
      },
    )
    .post(
      "/:projectId/files/detail/cat/comments",
      validateProjectParams,
      validateProjectFileContentEditorCommentBody,
      async (c) => {
        if (!isWriteBackTranslationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }

        if (target.kind !== "provider") {
          const project = await getOwnedProject(c.var.auth, params.projectId);
          if (!project) {
            return projectNotFoundResponse(c);
          }

          if (body.type === "issue") {
            return badRequestResponse(
              c,
              "native_cat_issue_unsupported",
              "Native CAT issues are tracked in Issues. Create an issue from the Issues section.",
            );
          }

          const comment = await saveNativeProjectContentEditorComment({
            organizationId: c.var.auth.organization.localOrganizationId,
            projectId: params.projectId,
            sourcePath: body.sourcePath,
            targetLocale: body.targetLocale,
            translationKeyId: body.externalStringId,
            text: body.text,
            type: "comment",
            actorUserId: c.var.auth.user.localUserId,
          });

          if (!comment) {
            return badRequestResponse(
              c,
              "translation_key_not_found",
              "Translation key not found for the given file.",
            );
          }

          trackNativeCatCommentProductUsage({ type: body.type });

          await enqueueStringSegmentCommentedActivity({
            ...sessionActivityActor(c.var.auth.user.localUserId),
            organizationId: c.var.auth.organization.localOrganizationId,
            projectId: params.projectId,
            segmentId: body.externalStringId,
            sourcePath: body.sourcePath,
            targetLocale: body.targetLocale,
          });

          return c.json({ comment }, 200);
        }

        try {
          const comment = await saveTmsProviderLiveCatComment(
            c.var.auth.organization.localOrganizationId,
            target.externalProjectId,
            body.sourcePath,
            {
              targetLocale: body.targetLocale,
              externalStringId: body.externalStringId,
              externalResourceId: body.externalResourceId,
              text: body.text,
              type: body.type,
              issueType: body.issueType,
            },
            { actorUserId: c.var.auth.user.localUserId },
          );
          if (!comment) {
            return projectNotFoundResponse(c);
          }

          serverAnalytics.track(PRODUCT_USAGE_ANALYTICS_EVENTS.contentEditorCommentCreated, {
            source: "external_tms",
            feature: body.type === "issue" ? "issue" : "comment",
          });

          await enqueueStringSegmentCommentedActivity({
            ...sessionActivityActor(c.var.auth.user.localUserId),
            organizationId: c.var.auth.organization.localOrganizationId,
            projectId: params.projectId,
            segmentId: body.externalStringId,
            sourcePath: body.sourcePath,
            targetLocale: body.targetLocale,
          });

          return c.json({ comment }, 200);
        } catch (error) {
          return tmsProviderLiveErrorResponse(c, error);
        }
      },
    )
    .patch(
      "/:projectId/files/detail/cat/comments/:commentId/resolve",
      validateProjectFileContentEditorCommentIdParams,
      validateProjectFileContentEditorCommentResolveBody,
      async (c) => {
        if (!isWriteBackTranslationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }

        if (target.kind !== "provider") {
          const project = await getOwnedProject(c.var.auth, params.projectId);
          if (!project) {
            return projectNotFoundResponse(c);
          }

          // Native issues live in the issue sheet now. Only comments raised as
          // issues before that change are still resolvable here.
          const comment = await resolveNativeProjectContentEditorLegacyIssueComment({
            organizationId: c.var.auth.organization.localOrganizationId,
            projectId: params.projectId,
            commentId: params.commentId,
            actorUserId: c.var.auth.user.localUserId,
            canResolveOthersIssues: isReviewApproveAllowed(c.var.auth.membership.role),
          });

          if (!comment) {
            return badRequestResponse(
              c,
              "native_cat_issue_unsupported",
              "Native CAT issues are tracked in Issues. Resolve them from the Issues section.",
            );
          }

          return c.json({ comment }, 200);
        }

        try {
          const comment = await resolveTmsProviderLiveCatComment(
            c.var.auth.organization.localOrganizationId,
            target.externalProjectId,
            body.sourcePath,
            {
              externalCommentId: params.commentId,
              externalResourceId: body.externalResourceId,
            },
            { actorUserId: c.var.auth.user.localUserId },
          );
          if (!comment) {
            return projectNotFoundResponse(c);
          }

          return c.json({ comment }, 200);
        } catch (error) {
          return tmsProviderLiveErrorResponse(c, error);
        }
      },
    )
    .post(
      "/:projectId/files/detail/cat/concordance",
      validateProjectParams,
      validateProjectFileContentEditorConcordanceBody,
      async (c) => {
        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind !== "native" && isInVendorTeam(c.var.auth)) {
          return projectNotFoundResponse(c);
        }
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }

        // Open to the owner of an open task in the project, a vendor included
        // (`vendor-access.ts`): lookup only, for the task's languages.
        let lookupOnly = false;
        if (target.kind === "native") {
          const access = await resolveTaskRouteProjectAccess(c.var.auth, params.projectId);
          if (
            !access ||
            !taskRouteAccessCovers(access, { locale: body.targetLocale }) ||
            // Only for the text of a string in the task's file, so it cannot be used to browse.
            !(await taskRouteAccessHasSourceText(access, {
              organizationId: c.var.auth.organization.localOrganizationId,
              projectId: params.projectId,
              sourceText: body.sourceText,
              locale: body.targetLocale,
            }))
          ) {
            return projectNotFoundResponse(c);
          }
          lookupOnly = taskRouteAccessIsTaskScoped(access, body.targetLocale);
        }

        try {
          const found = await loadContentEditorSegmentConcordance({
            organizationId: c.var.auth.organization.localOrganizationId,
            organizationSlug: c.var.auth.organization.slug ?? undefined,
            projectId: params.projectId,
            providerKind: target.kind === "provider" ? target.providerKind : null,
            actorUserId: c.var.auth.user.localUserId,
            sourceLocale: body.sourceLocale,
            targetLocale: body.targetLocale,
            sourceText: body.sourceText,
            sourceContext:
              body.key || body.context
                ? { segmentKey: body.key ?? null, context: body.context ?? null }
                : undefined,
          });
          const concordance = lookupOnly ? toLookupOnlyConcordance(found) : found;

          return c.json({ concordance }, 200);
        } catch (error) {
          return tmsProviderLiveErrorResponse(c, error);
        }
      },
    )
    .get(
      "/:projectId/files/detail/cat/tm-segments",
      validateProjectParams,
      validateProjectFileCatTmSegmentQuery,
      async (c) => {
        if (!isWriteBackTranslationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const query = c.req.valid("query");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }
        if (target.kind !== "provider" || target.providerKind !== "crowdin") {
          return badRequestResponse(
            c,
            "tm_segment_unsupported",
            "This translation memory cannot be edited here",
          );
        }

        try {
          const result = await loadContentEditorExternalTmSegment({
            organizationId: c.var.auth.organization.localOrganizationId,
            actorUserId: c.var.auth.user.localUserId,
            sourceLocale: query.sourceLocale,
            externalProjectId: target.externalProjectId,
            ref: {
              providerKind: "crowdin",
              resourceId: query.resourceId,
              externalResourceId: query.externalResourceId,
              externalSegmentId: query.externalSegmentId,
            },
          });
          if (isErr(result)) {
            return contentEditorExternalTmSegmentErrorResponse(c, result.error);
          }
          return c.json({ tmSegment: result.value }, 200);
        } catch (error) {
          return tmsProviderLiveErrorResponse(c, error);
        }
      },
    )
    .patch(
      "/:projectId/files/detail/cat/tm-segments",
      validateProjectParams,
      validateProjectFileCatTmSegmentPatchBody,
      async (c) => {
        // The provider's memory is shared across projects: editing an entry needs memory-write
        // rights, as deleting one does.
        if (!isMemoryWriteAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }
        if (target.kind !== "provider" || target.providerKind !== "crowdin") {
          return badRequestResponse(
            c,
            "tm_segment_unsupported",
            "This translation memory cannot be edited here",
          );
        }

        try {
          const result = await updateContentEditorExternalTmSegment({
            organizationId: c.var.auth.organization.localOrganizationId,
            actorUserId: c.var.auth.user.localUserId,
            sourceLocale: body.sourceLocale,
            externalProjectId: target.externalProjectId,
            ref: {
              providerKind: "crowdin",
              resourceId: body.resourceId,
              externalResourceId: body.externalResourceId,
              externalSegmentId: body.externalSegmentId,
            },
            sourceText: body.sourceText,
            records: body.records,
          });
          if (isErr(result)) {
            return contentEditorExternalTmSegmentErrorResponse(c, result.error);
          }
          return c.json({ tmSegment: result.value }, 200);
        } catch (error) {
          return tmsProviderLiveErrorResponse(c, error);
        }
      },
    )
    .delete(
      "/:projectId/files/detail/cat/tm-segments/records/:recordId",
      validateProjectFileCatTmSegmentRecordParams,
      validateProjectFileCatTmSegmentDeleteQuery,
      async (c) => {
        if (!isMemoryWriteAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const query = c.req.valid("query");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }
        if (target.kind !== "provider" || target.providerKind !== "crowdin") {
          return badRequestResponse(
            c,
            "tm_segment_unsupported",
            "This translation memory cannot be edited here",
          );
        }

        try {
          const result = await deleteContentEditorExternalTmSegmentRecord({
            organizationId: c.var.auth.organization.localOrganizationId,
            actorUserId: c.var.auth.user.localUserId,
            sourceLocale: query.sourceLocale,
            externalProjectId: target.externalProjectId,
            ref: {
              providerKind: "crowdin",
              resourceId: query.resourceId,
              externalResourceId: query.externalResourceId,
              externalSegmentId: query.externalSegmentId,
            },
            recordId: params.recordId,
          });
          if (isErr(result)) {
            return contentEditorExternalTmSegmentErrorResponse(c, result.error);
          }
          return c.body(null, 204);
        } catch (error) {
          return tmsProviderLiveErrorResponse(c, error);
        }
      },
    )
    .post(
      "/:projectId/files/detail/cat/visual-context",
      validateProjectParams,
      validateProjectFileContentEditorVisualContextBody,
      async (c) => {
        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }

        if (target.kind !== "provider") {
          return badRequestResponse(
            c,
            "visual_context_unavailable",
            "Visual Context is only available for connected TMS provider projects.",
          );
        }

        try {
          const visualContext = await loadContentEditorSegmentVisualContext({
            organizationId: c.var.auth.organization.localOrganizationId,
            providerKind: target.providerKind,
            externalProjectId: target.externalProjectId,
            externalStringId: body.externalStringId,
            sourcePath: body.sourcePath,
            actorUserId: c.var.auth.user.localUserId,
          });

          return c.json({ visualContext }, 200);
        } catch (error) {
          return tmsProviderLiveErrorResponse(c, error);
        }
      },
    )
    .post(
      "/:projectId/files/detail/cat/recommendation",
      validateProjectParams,
      validateProjectFileContentEditorRecommendationBody,
      async (c) => {
        if (!isAiActionAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const aiFeaturesDenied = await rejectIfAiFeaturesUnavailable(
          c,
          c.var.auth.organization.localOrganizationId,
        );
        if (aiFeaturesDenied) {
          return aiFeaturesDenied;
        }

        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        // A vendor's tasks are on native projects; nothing about providers is theirs to learn.
        if (target.kind !== "native" && isInVendorTeam(c.var.auth)) {
          return projectNotFoundResponse(c);
        }
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }

        let recommendationProjectId = params.projectId;

        if (target.kind === "native") {
          // Open to the owner of an open task in the project, a vendor included
          // (`vendor-access.ts`): only for the text of a string of the task, in its languages.
          const access = await resolveTaskRouteProjectAccess(c.var.auth, params.projectId);
          if (
            !access ||
            !taskRouteAccessCovers(access, { locale: body.targetLocale }) ||
            !(await taskRouteAccessHasSourceText(access, {
              organizationId: c.var.auth.organization.localOrganizationId,
              projectId: params.projectId,
              sourceText: body.sourceText,
              locale: body.targetLocale,
            }))
          ) {
            return projectNotFoundResponse(c);
          }
        } else {
          const ensured = await ensureOrganizationProjectRecord({
            organizationId: c.var.auth.organization.localOrganizationId,
            projectId: params.projectId,
            userId: c.var.auth.user.localUserId,
          });
          if (isErr(ensured)) {
            return projectNotFoundResponse(c);
          }
          recommendationProjectId = ensured.value;
        }

        const filename = body.sourcePath.split("/").pop() ?? body.sourcePath;
        const result = await generateContentEditorAiRecommendation(
          {
            projectId: recommendationProjectId,
            organizationId: c.var.auth.organization.localOrganizationId,
            sourcePath: body.sourcePath,
            filename,
            sourceLocale: body.sourceLocale,
            targetLocale: body.targetLocale,
            displayLocale: body.displayLocale,
            key: body.key,
            sourceText: body.sourceText,
            targetText: body.targetText,
            context: body.context ?? null,
            agentContext: body.agentContext ?? null,
            maxLength: body.maxLength,
            glossaryTerms: body.glossaryTerms,
            translationMemoryMatches: body.translationMemoryMatches,
          },
          { deferBilling: options.deferAfterResponse },
        );

        if (isErr(result)) {
          if (result.error.code === "ai_features_check_failed") {
            return serviceUnavailableResponse(c, result.error.code, result.error.message);
          }
          if (result.error.code === "ai_features_required") {
            return sharedForbiddenResponse(c, result.error.code, result.error.message);
          }
          if (result.error.code === "ai_credit_exhausted") {
            return apiErrorResponse(c, 402, result.error.code, result.error.message);
          }
          return badRequestResponse(c, result.error.code, result.error.message);
        }

        serverAnalytics.track(
          PRODUCT_USAGE_ANALYTICS_EVENTS.contentEditorAiRecommendationRequested,
          {
            source: target.kind === "provider" ? "external_tms" : "native",
          },
        );

        return c.json({ recommendation: result.value }, 200);
      },
    )
    .post(
      "/:projectId/files/detail/cat/strings/hidden",
      validateProjectParams,
      validateProjectFileContentEditorHiddenStringsBody,
      async (c) => {
        if (!isWriteBackTranslationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }

        if (target.kind === "provider") {
          if (target.providerKind !== "crowdin") {
            return badRequestResponse(
              c,
              "provider_cat_unsupported",
              "Hidden strings can only be updated for Crowdin CAT.",
            );
          }

          try {
            const result = await setTmsProviderLiveCatStringsHidden(
              c.var.auth.organization.localOrganizationId,
              target.externalProjectId,
              {
                externalStringIds: body.externalStringIds,
                isHidden: body.isHidden,
              },
              { actorUserId: c.var.auth.user.localUserId },
            );

            await enqueueStringSegmentHiddenActivity({
              ...sessionActivityActor(c.var.auth.user.localUserId),
              isHidden: result.isHidden,
              itemCount: result.updatedCount,
              organizationId: c.var.auth.organization.localOrganizationId,
              projectId: params.projectId,
              segmentId: body.externalStringIds[0]!,
              segmentIds: body.externalStringIds,
              sourcePath: body.sourcePath,
            });

            return c.json(
              {
                updatedCount: result.updatedCount,
                isHidden: result.isHidden,
              },
              200,
            );
          } catch (error) {
            return tmsProviderLiveErrorResponse(c, error);
          }
        }

        const project = await getOwnedProject(c.var.auth, params.projectId);
        if (!project) {
          return projectNotFoundResponse(c);
        }

        const result = await setNativeProjectContentEditorStringsHidden({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          translationKeyIds: body.externalStringIds,
          isHidden: body.isHidden,
          sourcePath: body.sourcePath,
        });

        await enqueueStringSegmentHiddenActivity({
          ...sessionActivityActor(c.var.auth.user.localUserId),
          isHidden: body.isHidden,
          itemCount: result.updatedCount,
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          segmentId: body.externalStringIds[0]!,
          segmentIds: body.externalStringIds,
          sourcePath: body.sourcePath,
        });

        return c.json(
          {
            updatedCount: result.updatedCount,
            isHidden: body.isHidden,
          },
          200,
        );
      },
    )
    .post(
      "/:projectId/files/detail/cat/strings/locked",
      validateProjectParams,
      validateProjectFileContentEditorLockedStringsBody,
      async (c) => {
        if (!isWriteBackTranslationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }

        if (target.kind !== "provider") {
          const project = await getOwnedProject(c.var.auth, params.projectId);
          if (!project) {
            return projectNotFoundResponse(c);
          }
        }

        const result = await setCatSegmentLocks({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          targetLocale: body.targetLocale,
          externalStringIds: body.externalStringIds,
          isLocked: body.isLocked,
          actorUserId: c.var.auth.user.localUserId,
        });

        const changedIds = result.externalStringIds;
        if (changedIds.length > 0) {
          await enqueueStringSegmentLockedActivity({
            ...sessionActivityActor(c.var.auth.user.localUserId),
            isLocked: body.isLocked,
            itemCount: result.updatedCount,
            organizationId: c.var.auth.organization.localOrganizationId,
            projectId: params.projectId,
            segmentId: changedIds[0]!,
            segmentIds: changedIds,
            sourcePath: body.sourcePath,
            targetLocale: body.targetLocale,
          });
        }

        return c.json(
          {
            contentEditorSegmentLock: {
              updatedCount: result.updatedCount,
              isLocked: result.isLocked,
            },
          },
          200,
        );
      },
    )
    .post(
      "/:projectId/files/detail/cat/segments/:externalStringId/max-length",
      validateProjectParams,
      validateProjectFileContentEditorSegmentParams,
      validateProjectFileContentEditorMaxLengthBody,
      async (c) => {
        if (!isWriteBackTranslationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const body = c.req.valid("json");
        if (params.externalStringId !== body.externalStringId) {
          return invalidProjectPayloadResponse(c);
        }

        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }

        if (target.kind === "provider") {
          return badRequestResponse(
            c,
            "provider_cat_unsupported",
            "Max length can only be updated for native CAT.",
          );
        }

        const project = await getOwnedProject(c.var.auth, params.projectId);
        if (!project) {
          return projectNotFoundResponse(c);
        }

        const result = await setNativeProjectContentEditorKeyMaxLength({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          translationKeyId: body.externalStringId,
          maxLength: body.maxLength,
          sourcePath: body.sourcePath,
        });

        if (!result.updated) {
          return notFoundResponse(c, "translation_key_not_found");
        }

        return c.json(
          {
            segment: {
              externalStringId: body.externalStringId,
              ...(result.maxLength != null && result.maxLength > 0
                ? { maxLength: result.maxLength }
                : {}),
            },
          },
          200,
        );
      },
    )
    .post(
      "/:projectId/files/detail/cat/images/regenerate",
      validateProjectParams,
      validateProjectFileContentEditorBranchQuery,
      validateProjectFileContentEditorImageRegenerateBody,
      async (c) => {
        if (!isAiActionAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const aiFeaturesDenied = await rejectIfAiFeaturesUnavailable(
          c,
          c.var.auth.organization.localOrganizationId,
        );
        if (aiFeaturesDenied) {
          return aiFeaturesDenied;
        }

        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const branchName = c.req.valid("query").branch;
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }
        if (target.kind === "provider") {
          return badRequestResponse(
            c,
            "provider_cat_unsupported",
            "Image regeneration is only available for workspace files.",
          );
        }

        const project = await getOwnedProjectRecord(c.var.auth, params.projectId);
        if (!project) {
          return projectNotFoundResponse(c);
        }

        const organizationSlug =
          c.var.auth.organization.slug ?? c.var.auth.organization.localOrganizationId;
        const organizationId = c.var.auth.organization.localOrganizationId;

        // File-backed segments may be locked under sourceFile.id or binary:/image:/video:
        // aliases. Expand aliases before the write so omitting or aliasing externalStringId
        // cannot bypass a lock (status already uses fileBackedCatSegmentIds).
        const fileBackedSourceFile = inferSupportedWholeFileTranslationFileFormat(body.sourcePath)
          ? await getRepositorySourceFileByPath({
              organizationId,
              projectId: params.projectId,
              sourcePath: body.sourcePath,
              branchName,
            })
          : null;
        const isFileBackedAsset = Boolean(
          inferSupportedWholeFileTranslationFileFormat(body.sourcePath),
        );
        const lockedImageResponse = await contentEditorSegmentLockedResponse(c, {
          organizationId,
          projectId: params.projectId,
          targetLocale: body.targetLocale,
          externalStringId: body.externalStringId,
          ...(isFileBackedAsset
            ? {
                externalStringIds: fileBackedCatSegmentIds(
                  fileBackedSourceFile?.id,
                  body.sourcePath,
                ),
              }
            : {}),
        });
        if (lockedImageResponse) {
          return lockedImageResponse;
        }

        if (inferSupportedVideoTranslationFileFormat(body.sourcePath)) {
          const sourceFile = fileBackedSourceFile;
          if (!sourceFile) {
            return badRequestResponse(
              c,
              "source_file_not_found",
              "Source file not found for the given path",
            );
          }

          const latestVersion = await getLatestRepositorySourceFileVersion({
            organizationId,
            projectId: params.projectId,
            sourcePath: body.sourcePath,
            branchName,
          });
          if (!latestVersion?.storedFileId) {
            return badRequestResponse(c, "source_bytes_missing", "Source video bytes are missing");
          }

          const result = await localizeAndStoreVideoVariant({
            organizationId,
            projectId: params.projectId,
            sourcePath: body.sourcePath,
            targetLocale: body.targetLocale,
            sourceLocale: project.sourceLocale,
            sourceStoredFileId: latestVersion.storedFileId,
            repositorySourceFileId: sourceFile.id,
            instructions: body.instructions,
            provenance: "agent",
            createdByUserId: c.var.auth.user.localUserId,
            force: body.force,
          });

          if (!result.ok) {
            if (result.error.code === "ai_credit_insufficient") {
              return apiErrorResponse(
                c,
                402,
                result.error.code,
                "Insufficient AI credit for video regeneration",
                {
                  requiredAmountUsd: result.error.requiredAmountUsd,
                  remainingAmountUsd: result.error.remainingAmountUsd,
                  billingSection: "available-plans",
                },
              );
            }
            if (result.error.code === "ai_credit_unavailable") {
              return apiErrorResponse(c, 503, result.error.code, result.error.message);
            }
            return mediaVariantMutationErrorResponse(
              c,
              result.error.code,
              "Video regeneration failed",
            );
          }

          const targetAssetUrl = result.value.storedFileId
            ? projectVideoAssetPath({
                organizationSlug,
                projectId: params.projectId,
                fileId: result.value.storedFileId,
              })
            : null;

          return c.json(
            {
              imageVariant: {
                id: result.value.id,
                status: result.value.status,
                targetAssetUrl,
                storedFileId: result.value.storedFileId,
              },
            },
            200,
          );
        }

        if (inferSupportedDocumentTranslationFileFormat(body.sourcePath)) {
          const sourceFile = fileBackedSourceFile;
          if (!sourceFile) {
            return badRequestResponse(
              c,
              "source_file_not_found",
              "Source file not found for the given path",
            );
          }

          const latestVersion = await getLatestRepositorySourceFileVersion({
            organizationId,
            projectId: params.projectId,
            sourcePath: body.sourcePath,
            branchName,
          });
          if (!latestVersion?.storedFileId) {
            return badRequestResponse(
              c,
              "source_bytes_missing",
              "Source document bytes are missing",
            );
          }

          const result = await localizeAndStoreDocumentVariant({
            organizationId,
            projectId: params.projectId,
            sourcePath: body.sourcePath,
            targetLocale: body.targetLocale,
            sourceLocale: project.sourceLocale,
            sourceStoredFileId: latestVersion.storedFileId,
            repositorySourceFileId: sourceFile.id,
            instructions: body.instructions,
            provenance: "agent",
            createdByUserId: c.var.auth.user.localUserId,
            force: body.force,
            deferBilling: options.deferAfterResponse,
          });

          if (!result.ok) {
            return badRequestResponse(c, result.error.code, "Document regeneration failed");
          }

          const targetAssetUrl = result.value.storedFileId
            ? projectImageAssetPath({
                organizationSlug,
                projectId: params.projectId,
                fileId: result.value.storedFileId,
              })
            : null;

          return c.json(
            {
              imageVariant: {
                id: result.value.id,
                status: result.value.status,
                targetAssetUrl,
                storedFileId: result.value.storedFileId,
              },
            },
            200,
          );
        }

        if (inferSupportedImageTranslationFileFormat(body.sourcePath)) {
          const sourceFile = fileBackedSourceFile;
          if (!sourceFile) {
            return badRequestResponse(
              c,
              "source_file_not_found",
              "Source file not found for the given path",
            );
          }

          const latestVersion = await getLatestRepositorySourceFileVersion({
            organizationId,
            projectId: params.projectId,
            sourcePath: body.sourcePath,
            branchName,
          });
          if (!latestVersion?.storedFileId) {
            return badRequestResponse(c, "source_bytes_missing", "Source image bytes are missing");
          }

          const result = await localizeAndStoreImageVariant({
            organizationId,
            projectId: params.projectId,
            sourcePath: body.sourcePath,
            targetLocale: body.targetLocale,
            sourceLocale: project.sourceLocale,
            sourceStoredFileId: latestVersion.storedFileId,
            repositorySourceFileId: sourceFile.id,
            instructions: body.instructions,
            provenance: "agent",
            createdByUserId: c.var.auth.user.localUserId,
            force: body.force,
            signal: c.req.raw.signal,
          });

          if (!result.ok) {
            if (result.error.code === "ai_credit_insufficient") {
              return apiErrorResponse(
                c,
                402,
                result.error.code,
                "Insufficient AI credit for image regeneration",
                {
                  requiredAmountUsd: result.error.requiredAmountUsd,
                  remainingAmountUsd: result.error.remainingAmountUsd,
                  billingSection: "available-plans",
                },
              );
            }
            if (result.error.code === "ai_credit_unavailable") {
              return apiErrorResponse(c, 503, result.error.code, result.error.message);
            }
            return mediaVariantMutationErrorResponse(
              c,
              result.error.code,
              "Image regeneration failed",
            );
          }

          const targetAssetUrl = result.value.storedFileId
            ? projectImageAssetPath({
                organizationSlug,
                projectId: params.projectId,
                fileId: result.value.storedFileId,
              })
            : null;

          return c.json(
            {
              imageVariant: {
                id: result.value.id,
                status: result.value.status,
                targetAssetUrl,
                storedFileId: result.value.storedFileId,
              },
            },
            200,
          );
        }

        if (!body.externalStringId) {
          return badRequestResponse(
            c,
            "external_string_id_required",
            "externalStringId is required for URL-backed image regeneration",
          );
        }

        const translationKey = await getNativeContentEditorTranslationKey({
          organizationId,
          projectId: params.projectId,
          translationKeyId: body.externalStringId,
        });
        if (translationKey && isNativeVideoUrlKey(translationKey)) {
          const videoResult = await localizeVideoUrlTranslation({
            organizationId,
            projectId: params.projectId,
            translationKeyId: body.externalStringId,
            targetLocale: body.targetLocale,
            sourceLocale: project.sourceLocale,
            instructions: body.instructions,
            actorUserId: c.var.auth.user.localUserId,
            force: body.force,
          });

          if (!videoResult.ok) {
            if (videoResult.error.code === "ai_credit_insufficient") {
              return apiErrorResponse(
                c,
                402,
                videoResult.error.code,
                "Insufficient AI credit for video regeneration",
                {
                  requiredAmountUsd: videoResult.error.requiredAmountUsd,
                  remainingAmountUsd: videoResult.error.remainingAmountUsd,
                  billingSection: "available-plans",
                },
              );
            }
            if (videoResult.error.code === "ai_credit_unavailable") {
              return apiErrorResponse(c, 503, videoResult.error.code, videoResult.error.message);
            }
            return badRequestResponse(c, videoResult.error.code, "Video URL regeneration failed");
          }

          return c.json(
            {
              translation: {
                text: videoResult.value.translation.text,
                externalTranslationId: videoResult.value.translation.id,
                isApproved: videoResult.value.translation.status === "approved",
                contentKind: "video_url" as const,
                targetAssetUrl: videoResult.value.assetUrl,
                status: videoResult.value.translation.status,
              },
            },
            200,
          );
        }

        const result = await localizeImageUrlTranslation({
          organizationId,
          projectId: params.projectId,
          translationKeyId: body.externalStringId,
          targetLocale: body.targetLocale,
          sourceLocale: project.sourceLocale,
          instructions: body.instructions,
          actorUserId: c.var.auth.user.localUserId,
          force: body.force,
          signal: c.req.raw.signal,
        });

        if (!result.ok) {
          if (result.error.code === "ai_credit_insufficient") {
            return apiErrorResponse(
              c,
              402,
              result.error.code,
              "Insufficient AI credit for image regeneration",
              {
                requiredAmountUsd: result.error.requiredAmountUsd,
                remainingAmountUsd: result.error.remainingAmountUsd,
                billingSection: "available-plans",
              },
            );
          }
          if (result.error.code === "ai_credit_unavailable") {
            return apiErrorResponse(c, 503, result.error.code, result.error.message);
          }
          return badRequestResponse(c, result.error.code, "Image URL regeneration failed");
        }

        return c.json(
          {
            translation: {
              text: result.value.translation.text,
              externalTranslationId: result.value.translation.id,
              isApproved: result.value.translation.status === "approved",
              contentKind: "image_url" as const,
              targetAssetUrl: result.value.assetUrl,
              status: result.value.translation.status,
            },
          },
          200,
        );
      },
    )
    .post(
      "/:projectId/files/detail/cat/images/edit",
      validateProjectParams,
      validateProjectFileContentEditorBranchQuery,
      bodyLimit({
        maxSize: maxProjectFileUploadBytes,
        onError: (c) => badRequestResponse(c, "file_upload_too_large", "File upload is too large"),
      }),
      async (c) => {
        if (!isAiActionAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const aiFeaturesDenied = await rejectIfAiFeaturesUnavailable(
          c,
          c.var.auth.organization.localOrganizationId,
        );
        if (aiFeaturesDenied) {
          return aiFeaturesDenied;
        }

        const params = c.req.valid("param");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }
        if (target.kind === "provider") {
          return badRequestResponse(
            c,
            "provider_cat_unsupported",
            "Image editing is only available for workspace files.",
          );
        }

        const form = await c.req.parseBody({ all: true });
        const sourcePath = asString(form.sourcePath);
        const targetLocale = asString(form.targetLocale);
        const externalStringId = asString(form.externalStringId);
        const forceRaw = asString(form.force);
        const force = forceRaw === "true" || forceRaw === "1";
        const image = asFile(form.image);
        const mask = asFile(form.mask);
        const rawNotes = form.notes;
        const notes = (
          Array.isArray(rawNotes) ? rawNotes : rawNotes === undefined ? [] : [rawNotes]
        )
          .map((note) => asString(note))
          .filter((note): note is string => typeof note === "string");
        const noteReferences = asStrings(form.noteReferences).map(Number);
        const references = asFiles(form.references);
        const request = imageEditRequestSchema.safeParse({
          kind: asString(form.kind),
          instruction: asString(form.instruction) || undefined,
          notes: notes.length ? notes : undefined,
          noteReferences: noteReferences.length ? noteReferences : undefined,
        });

        if (
          !sourcePath ||
          !targetLocale ||
          !image ||
          !request.success ||
          imageEditReferenceCount(request.data) !== references.length
        ) {
          return invalidProjectPayloadResponse(c);
        }
        if (
          ![image, ...(mask ? [mask] : []), ...references].every((file) =>
            file.type.startsWith("image/"),
          )
        ) {
          return badRequestResponse(c, "unsupported_image_response", "Edits must be images");
        }
        if (imageEditUsesMask(request.data.kind) && !mask) {
          return badRequestResponse(c, "image_edit_mask_required", "This edit needs a mask");
        }
        if (!inferSupportedImageTranslationFileFormat(sourcePath)) {
          return badRequestResponse(
            c,
            "image_edit_unsupported",
            "Image editing is only available for image files.",
          );
        }

        const project = await getOwnedProjectRecord(c.var.auth, params.projectId);
        if (!project) {
          return projectNotFoundResponse(c);
        }

        const organizationSlug =
          c.var.auth.organization.slug ?? c.var.auth.organization.localOrganizationId;
        const organizationId = c.var.auth.organization.localOrganizationId;
        const sourceFile = await getRepositorySourceFileByPath({
          organizationId,
          projectId: params.projectId,
          sourcePath,
          branchName: c.req.valid("query").branch,
        });
        if (!sourceFile) {
          return badRequestResponse(
            c,
            "source_file_not_found",
            "Source file not found for the given path",
          );
        }

        const lockedResponse = await contentEditorSegmentLockedResponse(c, {
          organizationId,
          projectId: params.projectId,
          targetLocale,
          externalStringId,
          externalStringIds: fileBackedCatSegmentIds(sourceFile.id, sourcePath),
        });
        if (lockedResponse) {
          return lockedResponse;
        }

        const result = await editAndStoreImageVariant({
          organizationId,
          projectId: params.projectId,
          sourcePath,
          targetLocale,
          request: request.data,
          image: Buffer.from(await image.arrayBuffer()),
          mask: mask ? Buffer.from(await mask.arrayBuffer()) : null,
          references: await Promise.all(
            references.map(async (reference) => Buffer.from(await reference.arrayBuffer())),
          ),
          repositorySourceFileId: sourceFile.id,
          createdByUserId: c.var.auth.user.localUserId,
          force,
          signal: c.req.raw.signal,
        });

        if (!result.ok) {
          if (result.error.code === "ai_credit_insufficient") {
            return apiErrorResponse(
              c,
              402,
              result.error.code,
              "Insufficient AI credit for image editing",
              {
                requiredAmountUsd: result.error.requiredAmountUsd,
                remainingAmountUsd: result.error.remainingAmountUsd,
                billingSection: "available-plans",
              },
            );
          }
          if (result.error.code === "ai_credit_unavailable") {
            return apiErrorResponse(c, 503, result.error.code, result.error.message);
          }
          return mediaVariantMutationErrorResponse(c, result.error.code, "Image edit failed");
        }

        const targetAssetUrl = result.value.storedFileId
          ? projectImageAssetPath({
              organizationSlug,
              projectId: params.projectId,
              fileId: result.value.storedFileId,
            })
          : null;

        return c.json(
          {
            imageVariant: {
              id: result.value.id,
              status: result.value.status,
              targetAssetUrl,
              storedFileId: result.value.storedFileId,
            },
          },
          200,
        );
      },
    )
    .post(
      "/:projectId/files/detail/cat/images/upload",
      validateProjectParams,
      validateProjectFileContentEditorBranchQuery,
      bodyLimit({
        maxSize: maxProjectFileUploadBytes,
        onError: (c) => badRequestResponse(c, "file_upload_too_large", "File upload is too large"),
      }),
      async (c) => {
        if (!isWriteBackTranslationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }

        const form = await c.req.parseBody({ all: true });
        const sourcePath = asString(form.sourcePath);
        const targetLocale = asString(form.targetLocale);
        const externalStringId = asString(form.externalStringId);
        const externalResourceId = asString(form.externalResourceId);
        const forceRaw = asString(form.force);
        const force = forceRaw === "true" || forceRaw === "1";
        const file = asFile(form.file);

        if (!sourcePath || !targetLocale || !file) {
          return invalidProjectPayloadResponse(c);
        }

        const organizationSlug =
          c.var.auth.organization.slug ?? c.var.auth.organization.localOrganizationId;
        const organizationId = c.var.auth.organization.localOrganizationId;
        const isFileBackedUpload =
          target.kind !== "provider" &&
          Boolean(inferSupportedWholeFileTranslationFileFormat(sourcePath));
        const fileBackedUploadSourceFile = isFileBackedUpload
          ? await getRepositorySourceFileByPath({
              organizationId,
              projectId: params.projectId,
              sourcePath,
              branchName: c.req.valid("query").branch,
            })
          : null;
        const lockedUploadResponse = await contentEditorSegmentLockedResponse(c, {
          organizationId,
          projectId: params.projectId,
          targetLocale,
          externalStringId,
          ...(isFileBackedUpload
            ? {
                externalStringIds: fileBackedCatSegmentIds(
                  fileBackedUploadSourceFile?.id,
                  sourcePath,
                ),
              }
            : {}),
        });
        if (lockedUploadResponse) {
          return lockedUploadResponse;
        }

        const content = Buffer.from(await file.arrayBuffer());
        const contentType = file.type || sourceContentType(file.name || sourcePath);

        if (target.kind === "provider") {
          if (!externalStringId) {
            return badRequestResponse(
              c,
              "external_string_id_required",
              "externalStringId is required for URL-backed image upload",
            );
          }

          if (!externalResourceId) {
            return badRequestResponse(
              c,
              "external_resource_id_required",
              "externalResourceId is required for provider image upload",
            );
          }

          if (inferSupportedVideoTranslationFileFormat(sourcePath)) {
            return badRequestResponse(
              c,
              "provider_cat_unsupported",
              "File-backed video upload is only available for workspace files.",
            );
          }

          if (inferSupportedImageTranslationFileFormat(sourcePath)) {
            return badRequestResponse(
              c,
              "provider_cat_unsupported",
              "File-backed image upload is only available for workspace files.",
            );
          }

          const ensured = await ensureOrganizationProjectRecord({
            organizationId,
            projectId: params.projectId,
            userId: c.var.auth.user.localUserId,
          });
          if (isErr(ensured)) {
            return projectNotFoundResponse(c);
          }

          const stored = await storeExternalContentEditorImageUpload({
            organizationId,
            projectId: ensured.value,
            externalStringId,
            externalResourceId,
            sourcePath,
            targetLocale,
            content,
            contentType,
            filename: file.name || "image.png",
            actorUserId: c.var.auth.user.localUserId,
          });

          let translation;
          try {
            translation = await saveTmsProviderLiveCatTranslation(
              organizationId,
              target.externalProjectId,
              sourcePath,
              {
                targetLocale,
                externalStringId,
                text: stored.assetUrl,
                externalResourceId,
              },
              { actorUserId: c.var.auth.user.localUserId },
            );
          } catch (error) {
            await cleanupFailedExternalContentEditorImageUpload({
              organizationId,
              projectId: ensured.value,
              storedFileId: stored.storedFileId,
            });
            return tmsProviderLiveErrorResponse(c, error);
          }

          if (!translation) {
            await cleanupFailedExternalContentEditorImageUpload({
              organizationId,
              projectId: ensured.value,
              storedFileId: stored.storedFileId,
            });
            return projectNotFoundResponse(c);
          }

          // Overlay is local metadata after a committed provider write-back.
          // Never delete public media here — the provider already points at stored.assetUrl.
          try {
            await setExternalContentEditorStringTreatAsImage({
              organizationId,
              projectId: params.projectId,
              sourcePath,
              externalResourceId,
              externalStringId,
              treatAsImage: true,
              actorUserId: c.var.auth.user.localUserId,
            });
          } catch {
            // Best-effort: write-back already committed; CAT can still treat via URL heuristic.
          }

          return c.json(
            {
              translation: {
                text: translation.text,
                externalTranslationId: translation.externalTranslationId,
                isApproved: translation.isApproved,
                contentKind: "image_url" as const,
                targetAssetUrl: stored.assetUrl,
              },
            },
            200,
          );
        }

        const project = await getOwnedProject(c.var.auth, params.projectId);
        if (!project) {
          return projectNotFoundResponse(c);
        }

        if (inferSupportedVideoTranslationFileFormat(sourcePath)) {
          const sourceFile = fileBackedUploadSourceFile;
          if (!sourceFile) {
            return badRequestResponse(
              c,
              "source_file_not_found",
              "Source file not found for the given path",
            );
          }

          const result = await replaceVideoVariantBytes({
            organizationId,
            projectId: params.projectId,
            sourcePath,
            targetLocale,
            content,
            contentType,
            filename: file.name || path.basename(sourcePath),
            repositorySourceFileId: sourceFile.id,
            createdByUserId: c.var.auth.user.localUserId,
            force,
          });

          if (!result.ok) {
            return mediaVariantMutationErrorResponse(c, result.error.code, "File upload failed");
          }

          const targetAssetUrl = result.value.storedFileId
            ? projectVideoAssetPath({
                organizationSlug,
                projectId: params.projectId,
                fileId: result.value.storedFileId,
              })
            : null;

          return c.json(
            {
              imageVariant: {
                id: result.value.id,
                status: result.value.status,
                targetAssetUrl,
                storedFileId: result.value.storedFileId,
              },
            },
            200,
          );
        }

        if (inferSupportedWholeFileTranslationFileFormat(sourcePath)) {
          const sourceFile = fileBackedUploadSourceFile;
          if (!sourceFile) {
            return badRequestResponse(
              c,
              "source_file_not_found",
              "Source file not found for the given path",
            );
          }

          const result = await replaceImageVariantBytes({
            organizationId,
            projectId: params.projectId,
            sourcePath,
            targetLocale,
            content,
            contentType,
            filename: file.name || path.basename(sourcePath),
            repositorySourceFileId: sourceFile.id,
            createdByUserId: c.var.auth.user.localUserId,
            force,
          });

          if (!result.ok) {
            return mediaVariantMutationErrorResponse(c, result.error.code, "File upload failed");
          }

          const targetAssetUrl = result.value.storedFileId
            ? projectImageAssetPath({
                organizationSlug,
                projectId: params.projectId,
                fileId: result.value.storedFileId,
              })
            : null;

          return c.json(
            {
              imageVariant: {
                id: result.value.id,
                status: result.value.status,
                targetAssetUrl,
                storedFileId: result.value.storedFileId,
              },
            },
            200,
          );
        }

        if (!externalStringId) {
          return badRequestResponse(
            c,
            "external_string_id_required",
            "externalStringId is required for URL-backed image upload",
          );
        }

        const translationKey = await getNativeContentEditorTranslationKey({
          organizationId,
          projectId: params.projectId,
          translationKeyId: externalStringId,
        });
        if (translationKey && isNativeVideoUrlKey(translationKey)) {
          const videoResult = await replaceVideoUrlTranslationBytes({
            organizationId,
            projectId: params.projectId,
            translationKeyId: externalStringId,
            targetLocale,
            content,
            contentType,
            filename: file.name || "video.mp4",
            actorUserId: c.var.auth.user.localUserId,
            force,
          });

          if (!videoResult.ok) {
            return badRequestResponse(c, videoResult.error.code, "Video URL upload failed");
          }

          return c.json(
            {
              translation: {
                text: videoResult.value.translation.text,
                externalTranslationId: videoResult.value.translation.id,
                isApproved: videoResult.value.translation.status === "approved",
                contentKind: "video_url" as const,
                targetAssetUrl: videoResult.value.assetUrl,
                status: videoResult.value.translation.status,
              },
            },
            200,
          );
        }

        const result = await replaceImageUrlTranslationBytes({
          organizationId,
          projectId: params.projectId,
          translationKeyId: externalStringId,
          targetLocale,
          content,
          contentType,
          filename: file.name || "image.png",
          actorUserId: c.var.auth.user.localUserId,
          force,
        });

        if (!result.ok) {
          return badRequestResponse(c, result.error.code, "Image URL upload failed");
        }

        return c.json(
          {
            translation: {
              text: result.value.translation.text,
              externalTranslationId: result.value.translation.id,
              isApproved: result.value.translation.status === "approved",
              contentKind: "image_url" as const,
              targetAssetUrl: result.value.assetUrl,
              status: result.value.translation.status,
            },
          },
          200,
        );
      },
    )
    .patch(
      "/:projectId/files/detail/cat/images/status",
      validateProjectParams,
      validateProjectFileContentEditorBranchQuery,
      validateProjectFileContentEditorImageStatusBody,
      async (c) => {
        if (!isWriteBackTranslationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const branchName = c.req.valid("query").branch;
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }
        if (target.kind === "provider") {
          return badRequestResponse(
            c,
            "provider_cat_unsupported",
            "Image status updates are only available for workspace files.",
          );
        }

        const project = await getOwnedProject(c.var.auth, params.projectId);
        if (!project) {
          return projectNotFoundResponse(c);
        }

        const organizationId = c.var.auth.organization.localOrganizationId;
        const organizationSlug =
          c.var.auth.organization.slug ?? c.var.auth.organization.localOrganizationId;

        const sourceFile = await getRepositorySourceFileByPath({
          organizationId,
          projectId: params.projectId,
          sourcePath: body.sourcePath,
          branchName,
        });
        const lockedImageStatusResponse = await contentEditorSegmentLockedResponse(c, {
          organizationId,
          projectId: params.projectId,
          targetLocale: body.targetLocale,
          externalStringIds: fileBackedCatSegmentIds(sourceFile?.id, body.sourcePath),
        });
        if (lockedImageStatusResponse) {
          return lockedImageStatusResponse;
        }

        if (inferSupportedVideoTranslationFileFormat(body.sourcePath)) {
          const result = await updateVideoVariantStatus({
            organizationId,
            projectId: params.projectId,
            sourcePath: body.sourcePath,
            targetLocale: body.targetLocale,
            status: body.status,
            actorUserId: c.var.auth.user.localUserId,
            repositorySourceFileId: sourceFile?.id,
          });

          if (!result.ok) {
            return mediaVariantMutationErrorResponse(
              c,
              result.error.code,
              "File variant not found",
            );
          }

          const targetAssetUrl = result.value.storedFileId
            ? projectVideoAssetPath({
                organizationSlug,
                projectId: params.projectId,
                fileId: result.value.storedFileId,
              })
            : null;

          return c.json(
            {
              imageVariant: {
                id: result.value.id,
                status: result.value.status,
                targetAssetUrl,
                storedFileId: result.value.storedFileId,
              },
            },
            200,
          );
        }

        if (inferSupportedWholeFileTranslationFileFormat(body.sourcePath)) {
          const result = await updateImageVariantStatus({
            organizationId,
            projectId: params.projectId,
            sourcePath: body.sourcePath,
            targetLocale: body.targetLocale,
            status: body.status,
            actorUserId: c.var.auth.user.localUserId,
            repositorySourceFileId: sourceFile?.id,
          });

          if (!result.ok) {
            return mediaVariantMutationErrorResponse(
              c,
              result.error.code,
              "File variant not found",
            );
          }

          const targetAssetUrl = result.value.storedFileId
            ? projectImageAssetPath({
                organizationSlug,
                projectId: params.projectId,
                fileId: result.value.storedFileId,
              })
            : null;

          return c.json(
            {
              imageVariant: {
                id: result.value.id,
                status: result.value.status,
                targetAssetUrl,
                storedFileId: result.value.storedFileId,
              },
            },
            200,
          );
        }

        return badRequestResponse(
          c,
          "image_status_unsupported",
          "Use translations/status for URL-backed image keys.",
        );
      },
    )
    .post(
      "/:projectId/files/detail/cat/segments/:externalStringId/treat-as-image",
      validateProjectParams,
      validateProjectFileContentEditorSegmentParams,
      validateProjectFileContentEditorTreatAsImageBody,
      async (c) => {
        if (!isWriteBackTranslationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const body = c.req.valid("json");
        if (params.externalStringId !== body.externalStringId) {
          return invalidProjectPayloadResponse(c);
        }

        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }

        if (target.kind === "provider") {
          if (!body.externalResourceId) {
            return badRequestResponse(
              c,
              "external_resource_id_required",
              "externalResourceId is required for provider treat-as-image",
            );
          }

          const result = await setExternalContentEditorStringTreatAsImage({
            organizationId: c.var.auth.organization.localOrganizationId,
            projectId: params.projectId,
            sourcePath: body.sourcePath,
            externalResourceId: body.externalResourceId,
            externalStringId: body.externalStringId,
            treatAsImage: body.treatAsImage,
            actorUserId: c.var.auth.user.localUserId,
          });

          if (!result.ok) {
            return badRequestResponse(c, result.error.code, "Failed to update image mode");
          }

          // Source text is not stored on the overlay; the client already has it.
          // Prefer looksLikeImageUrl true when treating as image so the editor stays in image mode.
          return c.json(
            {
              segment: {
                externalStringId: body.externalStringId,
                contentKind: body.treatAsImage ? ("image_url" as const) : ("text" as const),
                looksLikeImageUrl: body.treatAsImage,
                ...(body.treatAsImage ? { sourceAssetUrl: null as string | null } : {}),
              },
            },
            200,
          );
        }

        const project = await getOwnedProject(c.var.auth, params.projectId);
        if (!project) {
          return projectNotFoundResponse(c);
        }

        const result = await setTranslationKeyTreatAsImage({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          translationKeyId: body.externalStringId,
          treatAsImage: body.treatAsImage,
        });

        if (!result.ok) {
          return badRequestResponse(c, result.error.code, "Translation key not found");
        }

        return c.json(
          {
            segment: {
              externalStringId: result.value.id,
              key: result.value.key,
              sourceText: result.value.sourceText,
              contentKind: isImageUrlContentKind(result.value.metadata)
                ? ("image_url" as const)
                : ("text" as const),
              looksLikeImageUrl: looksLikeImageUrl(result.value.sourceText),
              ...(isImageUrlContentKind(result.value.metadata)
                ? { sourceAssetUrl: result.value.sourceText }
                : {}),
            },
          },
          200,
        );
      },
    )
    .post(
      "/:projectId/files/detail/cat/segments/:externalStringId/treat-as-video",
      validateProjectParams,
      validateProjectFileContentEditorSegmentParams,
      validateProjectFileContentEditorTreatAsVideoBody,
      async (c) => {
        if (!isWriteBackTranslationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const body = c.req.valid("json");
        if (params.externalStringId !== body.externalStringId) {
          return invalidProjectPayloadResponse(c);
        }

        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }
        if (target.kind === "provider") {
          return badRequestResponse(
            c,
            "provider_cat_unsupported",
            "Treat as video is only available for workspace files.",
          );
        }

        const project = await getOwnedProject(c.var.auth, params.projectId);
        if (!project) {
          return projectNotFoundResponse(c);
        }

        const result = await setTranslationKeyTreatAsVideo({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          translationKeyId: body.externalStringId,
          treatAsVideo: body.treatAsVideo,
        });

        if (!result.ok) {
          return badRequestResponse(c, result.error.code, "Translation key not found");
        }

        return c.json(
          {
            segment: {
              externalStringId: result.value.id,
              key: result.value.key,
              sourceText: result.value.sourceText,
              contentKind: isVideoUrlContentKind(result.value.metadata)
                ? ("video_url" as const)
                : ("text" as const),
              looksLikeVideoUrl: looksLikeVideoUrl(result.value.sourceText),
              ...(isVideoUrlContentKind(result.value.metadata)
                ? { sourceAssetUrl: result.value.sourceText }
                : {}),
            },
          },
          200,
        );
      },
    )
    .get(
      "/:projectId/files/detail",
      validateProjectParams,
      validateProjectFileDetailQuery,
      async (c) => {
        const params = c.req.valid("param");
        const query = c.req.valid("query");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }

        if (target.kind === "provider") {
          try {
            const file = await getTmsProviderLiveFileDetail(
              c.var.auth.organization.localOrganizationId,
              target.externalProjectId,
              query.sourcePath,
              {
                actorUserId: c.var.auth.user.localUserId,
                externalResourceId: query.externalResourceId,
              },
            );
            if (!file) {
              return projectNotFoundResponse(c);
            }

            return c.json({ file }, 200);
          } catch (error) {
            return tmsProviderLiveErrorResponse(c, error);
          }
        }

        const project = await getOwnedProject(c.var.auth, params.projectId);
        if (!project) {
          scheduleProjectNotFoundDiagnostics({
            auth: c.var.auth,
            projectId: params.projectId,
            route: "project.files.detail",
          });
          return projectNotFoundResponse(c);
        }

        const adapter = options.fileStorageAdapter ?? getFileStorageAdapter();
        const organizationSlug =
          c.var.auth.organization.slug ?? c.var.auth.organization.localOrganizationId;
        const file = await getProjectFileDetail({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          sourcePath: query.sourcePath,
          organizationSlug,
          adapter,
        });

        if (!file) {
          return projectNotFoundResponse(c);
        }

        return c.json({ file }, 200);
      },
    )
    .get(
      "/:projectId/files/segmentation",
      validateProjectParams,
      validateProjectFileSegmentationQuery,
      async (c) => {
        const params = c.req.valid("param");
        const query = c.req.valid("query");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind !== "native") {
          return badRequestResponse(
            c,
            "segmentation_not_supported",
            "Segmentation settings apply to native workspace files only.",
          );
        }

        const project = await getOwnedProject(c.var.auth, params.projectId);
        if (!project) {
          return projectNotFoundResponse(c);
        }

        const record = await getRepositorySourceFileSegmentation({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          sourcePath: query.sourcePath,
          branchName: query.branch,
        });
        if (!record) {
          return notFoundResponse(c, "source_file_not_found");
        }

        return c.json(
          {
            segmentation: {
              enabled: record.segmentation.enabled,
              template: record.segmentation.template,
              customSrxXml: record.segmentation.customSrxXml ?? null,
              supportsSegmentation: record.supportsSegmentation,
            },
          },
          200,
        );
      },
    )
    .patch(
      "/:projectId/files/segmentation",
      validateProjectParams,
      validateUpdateProjectFileSegmentationBody,
      async (c) => {
        if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind !== "native") {
          return badRequestResponse(
            c,
            "segmentation_not_supported",
            "Segmentation settings apply to native workspace files only.",
          );
        }

        const project = await getOwnedProject(c.var.auth, params.projectId);
        if (!project) {
          return projectNotFoundResponse(c);
        }

        const writableBranch = await writableProjectFileBranch(c, params.projectId, body.branch);
        if (!writableBranch.ok) {
          return writableBranch.response;
        }

        const result = await updateRepositorySourceFileSegmentation({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          sourcePath: body.sourcePath,
          branchName: writableBranch.branchName,
          settings: body.segmentation,
        });

        if (!result.ok) {
          if (result.error === "unsupported_format") {
            return badRequestResponse(
              c,
              "segmentation_unsupported_format",
              "This file format cannot use SRX segmentation.",
            );
          }
          return notFoundResponse(c, result.error);
        }

        return c.json(
          {
            segmentation: {
              enabled: result.segmentation.enabled,
              template: result.segmentation.template,
              customSrxXml: result.segmentation.customSrxXml ?? null,
              supportsSegmentation: result.supportsSegmentation,
            },
            reingest: result.reingest,
          },
          200,
        );
      },
    )
    .get(
      "/:projectId/files/message-format",
      validateProjectParams,
      validateProjectFileMessageFormatQuery,
      async (c) => {
        const params = c.req.valid("param");
        const query = c.req.valid("query");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind !== "native") {
          return badRequestResponse(
            c,
            "message_format_not_supported",
            "Message format settings apply to native workspace files only.",
          );
        }

        const project = await getOwnedProject(c.var.auth, params.projectId);
        if (!project) {
          return projectNotFoundResponse(c);
        }

        const settings = await getRepositorySourceFilePlaceholderSettings({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          sourcePath: query.sourcePath,
          branchName: query.branch,
        });
        if (!settings) {
          return notFoundResponse(c, "source_file_not_found");
        }

        return c.json(placeholderSettingsResponse(settings), 200);
      },
    )
    .patch(
      "/:projectId/files/message-format",
      validateProjectParams,
      validateUpdateProjectFileMessageFormatBody,
      async (c) => {
        if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind !== "native") {
          return badRequestResponse(
            c,
            "message_format_not_supported",
            "Message format settings apply to native workspace files only.",
          );
        }

        const project = await getOwnedProject(c.var.auth, params.projectId);
        if (!project) {
          return projectNotFoundResponse(c);
        }

        const writableBranch = await writableProjectFileBranch(c, params.projectId, body.branch);
        if (!writableBranch.ok) {
          return writableBranch.response;
        }

        const settings = await updateRepositorySourceFilePlaceholderSettings({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          sourcePath: body.sourcePath,
          branchName: writableBranch.branchName,
          messageFormat: body.messageFormat,
          placeholderPatterns: body.placeholderPatterns,
        });
        if (!settings) {
          return notFoundResponse(c, "source_file_not_found");
        }

        return c.json(placeholderSettingsResponse(settings), 200);
      },
    )
    .get("/:projectId/placeholder-patterns", validateProjectParams, async (c) => {
      const params = c.req.valid("param");
      const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
      if (target.kind !== "native") {
        return badRequestResponse(
          c,
          "message_format_not_supported",
          "Placeholder patterns apply to native workspace projects only.",
        );
      }

      const project = await getOwnedProject(c.var.auth, params.projectId);
      if (!project) {
        return projectNotFoundResponse(c);
      }

      const placeholderPatterns = await getProjectPlaceholderPatterns({
        organizationId: c.var.auth.organization.localOrganizationId,
        projectId: params.projectId,
      });
      if (!placeholderPatterns) {
        return projectNotFoundResponse(c);
      }

      return c.json({ placeholderPatterns }, 200);
    })
    .put(
      "/:projectId/placeholder-patterns",
      validateProjectParams,
      validateUpdateProjectPlaceholderPatternsBody,
      async (c) => {
        // A project-wide setting, like the Content Editor behavior: admins and managers only.
        if (!isProjectContentEditorBehaviorMutationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind !== "native") {
          return badRequestResponse(
            c,
            "message_format_not_supported",
            "Placeholder patterns apply to native workspace projects only.",
          );
        }

        const project = await getOwnedProject(c.var.auth, params.projectId);
        if (!project) {
          return projectNotFoundResponse(c);
        }

        const placeholderPatterns = await updateProjectPlaceholderPatterns({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          placeholderPatterns: body.placeholderPatterns,
        });
        if (!placeholderPatterns) {
          return projectNotFoundResponse(c);
        }

        return c.json({ placeholderPatterns }, 200);
      },
    )
    .get(
      "/:projectId/files/import-settings",
      validateProjectParams,
      validateProjectFileImportSettingsQuery,
      async (c) => {
        const params = c.req.valid("param");
        const query = c.req.valid("query");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind !== "native") {
          return badRequestResponse(
            c,
            "import_settings_not_supported",
            "Import settings apply to native workspace files only.",
          );
        }

        const project = await getOwnedProject(c.var.auth, params.projectId);
        if (!project) {
          return projectNotFoundResponse(c);
        }

        const record = await getRepositorySourceFileImportSettings({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          sourcePath: query.sourcePath,
          branchName: query.branch,
        });
        if (!record) {
          return notFoundResponse(c, "source_file_not_found");
        }

        return c.json(
          {
            importSettings: record.importSettings,
            kind: record.kind,
          },
          200,
        );
      },
    )
    .patch(
      "/:projectId/files/import-settings",
      validateProjectParams,
      validateUpdateProjectFileImportSettingsBody,
      async (c) => {
        if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind !== "native") {
          return badRequestResponse(
            c,
            "import_settings_not_supported",
            "Import settings apply to native workspace files only.",
          );
        }

        const project = await getOwnedProject(c.var.auth, params.projectId);
        if (!project) {
          return projectNotFoundResponse(c);
        }

        const writableBranch = await writableProjectFileBranch(c, params.projectId, body.branch);
        if (!writableBranch.ok) {
          return writableBranch.response;
        }

        const result = await updateRepositorySourceFileImportSettings({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          sourcePath: body.sourcePath,
          branchName: writableBranch.branchName,
          settings: body.importSettings,
        });
        if (!result.ok) {
          return notFoundResponse(c, result.error);
        }

        return c.json(
          {
            importSettings: result.importSettings,
            kind: result.kind,
            reingest: result.reingest,
          },
          200,
        );
      },
    )
    .post(
      "/:projectId/files/string-context",
      validateProjectParams,
      validateProjectFileStringContextBody,
      async (c) => {
        const params = c.req.valid("param");
        const body = c.req.valid("json");

        if (!isAiActionAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        if (!body.cachedOnly) {
          const aiFeaturesDenied = await rejectIfAiFeaturesUnavailable(
            c,
            c.var.auth.organization.localOrganizationId,
          );
          if (aiFeaturesDenied) {
            return aiFeaturesDenied;
          }
        }

        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }

        if (body.cachedOnly) {
          const result = await lookupCachedProjectFileStringRepositoryContext({
            organizationId: c.var.auth.organization.localOrganizationId,
            projectId: params.projectId,
            repositoryFullName: body.repositoryFullName ?? null,
            repositories: body.repositories ?? null,
            branchName: body.branchName ?? null,
            sourcePath: body.sourcePath,
            key: body.key,
            text: body.text,
          });

          if (isErr(result)) {
            stringContextRouteLogger.warn(
              {
                organizationId: c.var.auth.organization.localOrganizationId,
                projectId: params.projectId,
                stringKey: body.key,
                code: result.error.code,
              },
              "project file string context lookup rejected",
            );
            return badRequestResponse(c, result.error.code, result.error.message);
          }

          stringContextRouteLogger.debug(
            {
              organizationId: c.var.auth.organization.localOrganizationId,
              projectId: params.projectId,
              stringKey: body.key,
              cached: result.value.cached,
              summaryLength: result.value.summary?.length ?? 0,
            },
            "project file string context lookup served",
          );

          return c.json({ stringContext: result.value }, 200);
        }

        const result = await lookupProjectFileStringRepositoryContext({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          repositoryFullName: body.repositoryFullName ?? null,
          repositories: body.repositories ?? null,
          branchName: body.branchName ?? null,
          sourcePath: body.sourcePath,
          key: body.key,
          text: body.text,
          context: body.context ?? null,
          localUserId: c.var.auth.user.localUserId,
          workosUserId: c.var.auth.user.workosUserId,
          membershipRole: c.var.auth.membership.role,
          displayName: null,
          email: c.var.auth.user.email,
          forceRefresh: body.forceRefresh ?? false,
        });

        if (isErr(result)) {
          stringContextRouteLogger.warn(
            {
              organizationId: c.var.auth.organization.localOrganizationId,
              projectId: params.projectId,
              stringKey: body.key,
              code: result.error.code,
            },
            "project file string context lookup rejected",
          );
          return badRequestResponse(c, result.error.code, result.error.message);
        }

        stringContextRouteLogger.debug(
          {
            organizationId: c.var.auth.organization.localOrganizationId,
            projectId: params.projectId,
            stringKey: body.key,
            cached: result.value.cached,
            summaryLength: result.value.summary?.length ?? 0,
          },
          "project file string context lookup served",
        );

        return c.json({ stringContext: result.value }, 200);
      },
    )
    .get(
      "/:projectId/files/translations/download",
      validateProjectParams,
      validator("query", (value, c) => {
        const parsed = projectFileTranslationDownloadQuerySchema.safeParse(value);
        if (!parsed.success) {
          return invalidProjectPayloadResponse(c);
        }
        return parsed.data;
      }),
      async (c) => {
        const params = c.req.valid("param");
        const query = c.req.valid("query");
        const organizationId = c.var.auth.organization.localOrganizationId;
        // Open to the owner of an open task in the project, a vendor included
        // (`vendor-access.ts`): the task's file, in the task's languages.
        const access = await resolveTaskRouteProjectAccess(c.var.auth, params.projectId);
        if (
          !access ||
          !taskRouteAccessCovers(access, { sourcePath: query.sourcePath, locale: query.locale })
        ) {
          return projectNotFoundResponse(c);
        }

        const sourceFile = await getRepositorySourceFileByPath({
          organizationId,
          projectId: params.projectId,
          sourcePath: query.sourcePath,
        });
        if (!sourceFile) {
          return notFoundResponse(c, "source_file_not_found", "Source file not found");
        }

        const extension = path.extname(query.sourcePath);
        const baseName = path.basename(query.sourcePath, extension);
        const suffix = baseName.endsWith(`-${query.locale}`)
          ? baseName
          : `${baseName}-${query.locale}`;
        const filename = extension ? `${suffix}${extension}` : `${suffix}.json`;
        const contentDisposition = `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`;

        const officeDownload = await loadProjectOfficeTranslationDownload({
          organizationId,
          projectId: params.projectId,
          sourcePath: query.sourcePath,
          targetLocale: query.locale,
        });
        if (isErr(officeDownload)) {
          const failure = officeTranslationDownloadFailure(query.sourcePath);
          return internalErrorResponse(c, failure.code, failure.message);
        }
        if (officeDownload.value) {
          const officeFilename = officeTranslationDownloadFilename(filename, officeDownload.value);
          return c.body(new Uint8Array(officeDownload.value.content), 200, {
            "Content-Type": officeDownload.value.contentType,
            "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(officeFilename)}`,
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
          });
        }

        const pdfDownload = await loadProjectPdfTranslationDownload({
          organizationId,
          projectId: params.projectId,
          sourcePath: query.sourcePath,
          targetLocale: query.locale,
        });
        if (isErr(pdfDownload)) {
          if (pdfDownload.error.code === "pdf_script_unsupported") {
            return c.json(
              {
                error: "pdf_script_unsupported",
                message: pdfDownload.error.message,
              },
              422,
            );
          }
          if (pdfDownload.error.code === "pdf_export_failed") {
            return internalErrorResponse(c, "pdf_export_failed", pdfDownload.error.message);
          }
          if (pdfDownload.error.code === "source_content_not_found") {
            return notFoundResponse(c, "source_file_not_found", "Source file not found");
          }
          return internalErrorResponse(
            c,
            "pdf_export_failed",
            pdfTranslationDownloadFailure().message,
          );
        }
        if (pdfDownload.value) {
          const headers: Record<string, string> = {
            "Content-Type": pdfDownload.value.contentType,
            "Content-Disposition": contentDisposition,
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
          };
          if (pdfDownload.value.overflowKeys.length > 0) {
            headers["X-Hyperlocalise-Overflow-Keys"] = pdfDownload.value.overflowKeys.join(",");
          }
          return c.body(new Uint8Array(pdfDownload.value.content), 200, headers);
        }

        if (inferSupportedWholeFileTranslationFileFormat(query.sourcePath)) {
          const fileVariant = await loadProjectFileVariant({
            organizationId,
            projectId: params.projectId,
            sourcePath: query.sourcePath,
            locale: query.locale,
            fileStorageAdapter: options.fileStorageAdapter,
          });
          if (!fileVariant) {
            const htmlDownload = await loadProjectHtmlTranslationDownload({
              organizationId,
              projectId: params.projectId,
              sourcePath: query.sourcePath,
              targetLocale: query.locale,
            });
            if (isErr(htmlDownload)) {
              if (htmlDownload.error.code === "source_content_not_found") {
                return notFoundResponse(c, "source_file_not_found", "Source file not found");
              }
              return internalErrorResponse(c, htmlDownload.error.code, htmlDownload.error.message);
            }
            if (htmlDownload.value) {
              return c.body(new Uint8Array(htmlDownload.value.content), 200, {
                "Content-Type": htmlDownload.value.contentType,
                "Content-Disposition": contentDisposition,
                "X-Content-Type-Options": "nosniff",
                "Cache-Control": "no-store",
              });
            }
            // A text file without a saved translation is written from its strings.
            if (inferSupportedTranslationFileFormat(query.sourcePath) === "txt") {
              const txtDownload = await loadProjectTxtTranslationDownload({
                organizationId,
                projectId: params.projectId,
                sourcePath: query.sourcePath,
                targetLocale: query.locale,
              });
              if (isErr(txtDownload)) {
                if (txtDownload.error.code === "source_content_not_found") {
                  return notFoundResponse(c, "source_file_not_found", "Source file not found");
                }
                const failure = txtTranslationDownloadFailure();
                return internalErrorResponse(c, failure.code, failure.message);
              }
              if (txtDownload.value) {
                return c.body(new Uint8Array(txtDownload.value.content), 200, {
                  "Content-Type": txtDownload.value.contentType,
                  "Content-Disposition": contentDisposition,
                  "X-Content-Type-Options": "nosniff",
                  "Cache-Control": "no-store",
                });
              }
            }
            return notFoundResponse(
              c,
              "file_variant_not_found",
              "No translated file has been saved for this source file and locale.",
            );
          }

          const filename = fileVariantDownloadName({
            sourcePath: query.sourcePath,
            locale: query.locale,
            storedFilename: fileVariant.storedFilename,
          });
          return c.body(fileVariant.body, 200, {
            "Content-Type": fileVariant.contentType,
            "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
            "Content-Security-Policy": "default-src 'none'; sandbox;",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
          });
        }

        const sourceFormatDownload = await loadProjectSourceFormatTranslationDownload({
          organizationId,
          projectId: params.projectId,
          sourcePath: query.sourcePath,
          targetLocale: query.locale,
          fileStorageAdapter: options.fileStorageAdapter,
        });
        if (sourceFormatDownload?.kind === "file") {
          // A filled-in gettext template is a catalog, so it downloads as .po.
          const sourceFormatFilename = filename.replace(/\.pot$/i, ".po");
          return c.body(new Uint8Array(sourceFormatDownload.content), 200, {
            "Content-Type": sourceFormatDownload.contentType,
            "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(sourceFormatFilename)}`,
            "Content-Security-Policy": "default-src 'none'; sandbox;",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
          });
        }
        const result = await loadProjectTranslationsAsPrefilledEntries({
          organizationId,
          projectId: params.projectId,
          sourcePath: query.sourcePath,
          targetLocale: query.locale,
          includeAllSourceKeys: true,
        });

        if (result.truncated) {
          return badRequestResponse(
            c,
            "source_file_too_large",
            `Translation export exceeds the ${result.maxKeyCount} key limit.`,
          );
        }

        if (result.loadedKeyCount === 0) {
          return translationsNotFoundResponse(c);
        }
        // A string file is only ever downloaded in its own format.
        if (sourceFormatDownload?.kind === "unavailable") {
          return translationFileUnavailableResponse(c);
        }

        const lottieDownload = await loadProjectLottieTranslationDownload({
          organizationId,
          projectId: params.projectId,
          sourcePath: query.sourcePath,
          prefilled: result.prefilled,
        });
        if (isErr(lottieDownload)) {
          return internalErrorResponse(
            c,
            "lottie_export_failed",
            "Could not write translations into the Lottie animation.",
          );
        }
        if (lottieDownload.value) {
          return c.body(new Uint8Array(lottieDownload.value.content), 200, {
            "Content-Type": lottieDownload.value.contentType,
            "Content-Disposition": contentDisposition,
          });
        }

        const subtitleDownload = await loadProjectSubtitleTranslationDownload({
          organizationId,
          projectId: params.projectId,
          sourcePath: query.sourcePath,
          prefilled: result.prefilled,
          fileStorageAdapter: options.fileStorageAdapter,
        });
        if (isErr(subtitleDownload)) {
          return internalErrorResponse(
            c,
            "subtitle_export_failed",
            "Could not write translations into the subtitle file.",
          );
        }
        if (subtitleDownload.value) {
          return c.body(new Uint8Array(subtitleDownload.value.content), 200, {
            "Content-Type": subtitleDownload.value.contentType,
            "Content-Disposition": contentDisposition,
          });
        }

        return translationFileUnavailableResponse(c);
      },
    )
    .get("/:projectId/files/branches", validateProjectParams, async (c) => {
      const params = c.req.valid("param");
      const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
      if (target.kind === "provider_unavailable") {
        return providerProjectUnavailableResponse(c, target);
      }

      if (target.kind !== "provider") {
        const project = await getOwnedProjectRecord(c.var.auth, params.projectId);
        if (!project) {
          return projectNotFoundResponse(c);
        }
        await projectBranchService.ensureDefaultBranch({
          organizationId: project.organizationId,
          projectId: project.id,
          createdByUserId: project.createdByUserId,
        });
        const branches = await projectBranchService.listActivePickerOptions(project.id);
        return c.json({ branches }, 200);
      }

      try {
        const branches = await listTmsProviderLiveProjectBranches(
          c.var.auth.organization.localOrganizationId,
          target.externalProjectId,
          { actorUserId: c.var.auth.user.localUserId },
        );
        return c.json({ branches }, 200);
      } catch (error) {
        return tmsProviderLiveErrorResponse(c, error);
      }
    })
    .get(
      "/:projectId/file-progress",
      validateProjectParams,
      validateProjectFileProgressQuery,
      async (c) => {
        const params = c.req.valid("param");
        const query = c.req.valid("query");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }

        // Native file progress is served by go-svc.
        if (target.kind !== "provider") {
          return c.json({ files: [] }, 200);
        }

        try {
          const files = await listTmsProviderLiveFileProgress(
            c.var.auth.organization.localOrganizationId,
            target.externalProjectId,
            { locale: query.locale, actorUserId: c.var.auth.user.localUserId },
          );
          return c.json({ files }, 200);
        } catch (error) {
          return tmsProviderLiveErrorResponse(c, error);
        }
      },
    )
    .get("/:projectId/hidden-files", validateProjectParams, async (c) => {
      const params = c.req.valid("param");
      const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
      if (target.kind === "provider_unavailable") {
        return providerProjectUnavailableResponse(c, target);
      }

      // Native files carry `isHidden` on the file list.
      if (target.kind !== "provider") {
        return c.json({ files: [] }, 200);
      }

      try {
        const files = await listTmsProviderLiveHiddenFiles(
          c.var.auth.organization.localOrganizationId,
          target.externalProjectId,
          { actorUserId: c.var.auth.user.localUserId },
        );
        return c.json({ files }, 200);
      } catch (error) {
        return tmsProviderLiveErrorResponse(c, error);
      }
    })
    .get("/:projectId/files", validateProjectParams, validateProjectFilesQuery, async (c) => {
      const params = c.req.valid("param");
      const query = c.req.valid("query");
      const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
      if (target.kind === "provider_unavailable") {
        return providerProjectUnavailableResponse(c, target);
      }

      if (target.kind === "provider") {
        try {
          const files = await listTmsProviderLiveFilesForProject(
            c.var.auth.organization.localOrganizationId,
            target.externalProjectId,
            { limit: query.limit, branch: query.branch, actorUserId: c.var.auth.user.localUserId },
          );
          return c.json({ files }, 200);
        } catch (error) {
          return tmsProviderLiveErrorResponse(c, error);
        }
      }

      const project = await getOwnedProject(c.var.auth, params.projectId);

      if (!project) {
        scheduleProjectNotFoundDiagnostics({
          auth: c.var.auth,
          projectId: params.projectId,
          route: "project.files.list",
        });
        return projectNotFoundResponse(c);
      }

      const resourceTypes =
        query.resourceType && query.resourceType !== "all"
          ? ([query.resourceType] as ExternalTmsFileKeyMetadata["resourceType"][])
          : undefined;

      const files = await listFilteredProjectFiles({
        organizationId: c.var.auth.organization.localOrganizationId,
        projectId: params.projectId,
        query: {
          ...query,
          origin: query.origin ?? "all",
          resourceType: query.resourceType ?? "all",
          providerKind: query.providerKind ?? "all",
          locale: query.locale ?? "all",
          syncState: query.syncState ?? "all",
        },
        resourceTypes,
      });

      return c.json({ files }, 200);
    })
    .post(
      "/:projectId/files/uploads",
      validateProjectParams,
      bodyLimit({
        maxSize: 64 * 1024,
        onError: (c) => badRequestResponse(c, "invalid_upload_payload"),
      }),
      async (c) => {
        const role = c.var.auth.membership.role;
        if (!isProjectMutationAllowed(role) && !isWriteBackTranslationAllowed(role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const project = await getOwnedProject(c.var.auth, params.projectId);
        if (!project) {
          return projectNotFoundResponse(c);
        }

        const body: unknown = await c.req.json().catch(() => null);
        if (!isClientTokenRequest(body)) {
          return badRequestResponse(c, "invalid_upload_payload");
        }

        try {
          const clientToken = await issueStagedProjectUploadToken({
            request: c.req.raw,
            body,
            projectId: params.projectId,
            maxBytes: maxProjectFileUploadBytes,
            token: env.BLOB_READ_WRITE_TOKEN,
          });
          // Shape expected by the blob client's upload().
          return c.json({ type: "blob.generate-client-token" as const, clientToken }, 200);
        } catch (error) {
          projectFileRouteLogger.warn(
            {
              projectId: params.projectId,
              error: error instanceof Error ? error.message : "unknown",
            },
            "staged upload token rejected",
          );
          return badRequestResponse(c, "invalid_upload_payload");
        }
      },
    )
    .post(
      "/:projectId/files",
      validateProjectParams,
      bodyLimit({
        maxSize: maxProjectFileUploadBytes,
        onError: (c) => badRequestResponse(c, "file_upload_too_large", "File upload is too large"),
      }),
      async (c) => {
        if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const project = await getOwnedProject(c.var.auth, params.projectId);

        if (!project) {
          scheduleProjectNotFoundDiagnostics({
            auth: c.var.auth,
            projectId: params.projectId,
            route: "project.files.upload",
          });
          return projectNotFoundResponse(c);
        }

        const body = await c.req.parseBody({ all: true });
        const parsed = projectFileUploadBodySchema.safeParse({
          sourcePath: asString(body.sourcePath),
          sourceHash: asString(body.sourceHash),
          commitSha: asString(body.commitSha),
          workflowRunId: asString(body.workflowRunId),
          keepApproved: asString(body.keepApproved),
          deleteMissingKeys: asString(body.deleteMissingKeys),
          branch: asString(body.branch),
        });

        if (!parsed.success) {
          return invalidProjectPayloadResponse(c);
        }

        if (!inferSupportedSourceUploadFormat(parsed.data.sourcePath)) {
          return unsupportedProjectFileResponse(c, parsed.data.sourcePath);
        }

        const adapter = options.fileStorageAdapter ?? getFileStorageAdapter();
        const resolvedFile = await resolveUploadedProjectFile({
          body,
          projectId: params.projectId,
          adapter,
        });
        if (isErr(resolvedFile)) {
          return uploadedProjectFileErrorResponse(c, resolvedFile.error);
        }
        const file = resolvedFile.value;

        await projectBranchService.ensureDefaultBranch({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          createdByUserId: c.var.auth.user.localUserId,
        });
        const writableBranch = await projectBranchService.assertWritable({
          projectId: params.projectId,
          branchName: parsed.data.branch,
        });
        if (!writableBranch.ok) {
          if (writableBranch.error === "protected_branch") {
            return conflictResponse(c, "protected_branch", "This branch is protected.");
          }
          return notFoundResponse(c, "branch_not_found", "Branch not found.");
        }
        const uploadBranchName = writableBranch.value;

        let uploadedFile: typeof schema.storedFiles.$inferSelect | null = null;

        const { storedFile, version } = await db
          .transaction(async (tx) => {
            uploadedFile = await createStoredFile({
              organizationId: c.var.auth.organization.localOrganizationId,
              projectId: params.projectId,
              createdByUserId: c.var.auth.user.localUserId,
              role: "source",
              sourceKind: "repository_file",
              filename: file.name,
              contentType: file.type || sourceContentType(parsed.data.sourcePath),
              content: file.content,
              metadata: {
                sourcePath: parsed.data.sourcePath,
                sourceHash: parsed.data.sourceHash ?? null,
                commitSha: parsed.data.commitSha ?? null,
                workflowRunId: parsed.data.workflowRunId ?? null,
                uploadSurface: "files_page",
              },
              adapter,
              db: tx,
            });

            const version = await createRepositorySourceFileVersion({
              storedFile: uploadedFile,
              sourcePath: parsed.data.sourcePath,
              branchName: uploadBranchName,
              sourceHash: parsed.data.sourceHash,
              commitSha: parsed.data.commitSha,
              workflowRunId: parsed.data.workflowRunId,
              uploadedByUserId: c.var.auth.user.localUserId,
              uploadSurface: "files_page",
              keepApprovedTranslations: parsed.data.keepApproved === "true",
              deleteMissingKeys: parsed.data.deleteMissingKeys === "true",
              db: tx,
            });

            return { storedFile: uploadedFile, version };
          })
          .catch(async (error) => {
            if (uploadedFile) {
              await adapter.delete({ keyOrUrl: uploadedFile.storageKey }).catch(() => undefined);
            }
            throw error;
          });

        void enqueueSourceFileIngestAfterUpload({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          storedFileId: storedFile.id,
          sourceFileVersionId: version.id,
          sourcePath: parsed.data.sourcePath,
          sourceHash: parsed.data.sourceHash ?? storedFile.sha256,
        }).catch((error) => {
          projectFileRouteLogger.warn(
            {
              projectId: params.projectId,
              sourceFileVersionId: version.id,
              error: error instanceof Error ? error.message : "unknown",
            },
            "file-upload source ingest enqueue failed",
          );
        });

        await enqueueFileUploadedActivity({
          ...sessionActivityActor(c.var.auth.user.localUserId),
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          sourcePath: parsed.data.sourcePath,
          storedFileId: storedFile.id,
          versionId: version.id,
        });

        return c.json(
          {
            file: {
              id: storedFile.id,
              sourceFileVersionId: version.id,
              filename: storedFile.filename,
              contentType: storedFile.contentType,
              byteSize: storedFile.byteSize,
              sha256: storedFile.sha256,
            },
          },
          201,
        );
      },
    )
    .delete(
      "/:projectId/files",
      validateProjectParams,
      validateProjectFileDeleteQuery,
      async (c) => {
        if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const query = c.req.valid("query");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }
        if (target.kind !== "native") {
          return badRequestResponse(
            c,
            "file_delete_not_supported",
            "Only files stored in this workspace can be deleted.",
          );
        }

        const project = await getOwnedProject(c.var.auth, params.projectId);
        if (!project) {
          return projectNotFoundResponse(c);
        }

        const writableBranch = await writableProjectFileBranch(c, params.projectId, query.branch);
        if (!writableBranch.ok) {
          return writableBranch.response;
        }

        const result = await deleteRepositorySourceFile({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          sourcePath: query.sourcePath,
          branchName: writableBranch.branchName,
        });
        if (isErr(result)) {
          return notFoundResponse(c, result.error.code, "Source file not found");
        }

        projectFileRouteLogger.info(
          {
            projectId: params.projectId,
            repositorySourceFileId: result.value.repositorySourceFileId,
          },
          "project file deleted",
        );

        return c.body(null, 204);
      },
    )
    .post(
      "/:projectId/files/move",
      validateProjectParams,
      validateMoveProjectFileBody,
      async (c) => {
        if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }
        if (target.kind !== "native") {
          return badRequestResponse(
            c,
            "file_move_not_supported",
            "Only files stored in this workspace can be renamed or moved.",
          );
        }

        const project = await getOwnedProject(c.var.auth, params.projectId);
        if (!project) {
          return projectNotFoundResponse(c);
        }

        const writableBranch = await writableProjectFileBranch(c, params.projectId, body.branch);
        if (!writableBranch.ok) {
          return writableBranch.response;
        }

        const result = await moveRepositorySourceFile({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          sourcePath: body.sourcePath,
          newSourcePath: body.newSourcePath,
          branchName: writableBranch.branchName,
        });
        if (isErr(result)) {
          switch (result.error.code) {
            case "source_file_not_found":
              return notFoundResponse(c, result.error.code, "Source file not found");
            case "source_path_taken":
              return conflictResponse(
                c,
                result.error.code,
                "Another file is already at that path.",
              );
            case "unsupported_file":
              return badRequestResponse(c, result.error.code, "Unsupported source file format.");
            case "source_path_format_mismatch":
              return badRequestResponse(
                c,
                result.error.code,
                "The new path must keep the file's format.",
              );
            default:
              return assertNever(result.error);
          }
        }

        projectFileRouteLogger.info(
          {
            projectId: params.projectId,
            repositorySourceFileId: result.value.repositorySourceFileId,
          },
          "project file moved",
        );

        return c.json({ file: { sourcePath: result.value.sourcePath } }, 200);
      },
    )
    .post(
      "/:projectId/files/translations/import",
      validateProjectParams,
      bodyLimit({
        maxSize: maxProjectFileUploadBytes,
        onError: (c) => badRequestResponse(c, "file_upload_too_large", "File upload is too large"),
      }),
      async (c) => {
        if (!isWriteBackTranslationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }

        if (target.kind === "provider") {
          return badRequestResponse(
            c,
            "provider_import_unsupported",
            "Translation imports are only available for workspace files.",
          );
        }

        const project = await getOwnedProjectRecord(c.var.auth, params.projectId);
        if (!project) {
          return projectNotFoundResponse(c);
        }

        const body = await c.req.parseBody({ all: true });
        const parsed = projectFileTranslationImportBodySchema.safeParse({
          sourcePath: asString(body.sourcePath),
          locale: asString(body.locale),
          branch: asString(body.branch),
          status: asString(body.status),
          allowEqualToSource: asString(body.allowEqualToSource) === "true" ? true : undefined,
          overwriteApproved: asString(body.overwriteApproved) === "true" ? true : undefined,
        });

        if (!parsed.success) {
          return invalidProjectPayloadResponse(c);
        }

        const adapter = options.fileStorageAdapter ?? getFileStorageAdapter();
        const resolvedFile = await resolveUploadedProjectFile({
          body,
          projectId: params.projectId,
          adapter,
        });
        if (isErr(resolvedFile)) {
          return uploadedProjectFileErrorResponse(c, resolvedFile.error);
        }
        const file = resolvedFile.value;
        const importStatus = effectiveTranslationImportStatus(
          parsed.data.status,
          canApproveImportedTranslations({
            role: c.var.auth.membership.role,
            access: await resolveCallerProjectAccessLevel(c.var.auth, params.projectId),
            locale: parsed.data.locale,
          }),
        );
        const protections = {
          allowEqualToSource: parsed.data.allowEqualToSource === true,
          overwriteApproved: parsed.data.overwriteApproved === true,
        };
        if (!isTranslationFileCompatible(file.name, parsed.data.sourcePath)) {
          return badRequestResponse(
            c,
            "translation_file_format_mismatch",
            "Upload a file in the source file's format, or an XLIFF file.",
          );
        }

        if (
          !inferSupportedFileTranslationFileFormat(parsed.data.sourcePath) &&
          !inferSupportedOfficeTranslationFileFormat(parsed.data.sourcePath)
        ) {
          return unsupportedProjectFileResponse(c, parsed.data.sourcePath);
        }

        if (!project.targetLocales.includes(parsed.data.locale)) {
          return badRequestResponse(
            c,
            "invalid_target_locale",
            "Locale is not a target locale of this project.",
          );
        }

        await projectBranchService.ensureDefaultBranch({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          createdByUserId: c.var.auth.user.localUserId,
        });
        const writableBranch = await projectBranchService.assertWritable({
          projectId: params.projectId,
          branchName: parsed.data.branch,
        });
        if (!writableBranch.ok) {
          if (writableBranch.error === "protected_branch") {
            return conflictResponse(c, "protected_branch", "This branch is protected.");
          }
          return notFoundResponse(c, "branch_not_found", "Branch not found.");
        }
        const importBranchName = writableBranch.value;

        const sourceFile = await getRepositorySourceFileByPath({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          sourcePath: parsed.data.sourcePath,
          branchName: importBranchName,
        });
        if (!sourceFile) {
          return notFoundResponse(c, "source_file_not_found", "Source file not found");
        }

        const storedFile = await createStoredFile({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          createdByUserId: c.var.auth.user.localUserId,
          role: "reference",
          sourceKind: "tms_file",
          filename: file.name,
          contentType: file.type || sourceContentType(parsed.data.sourcePath),
          content: file.content,
          metadata: {
            sourcePath: parsed.data.sourcePath,
            targetLocale: parsed.data.locale,
            importStatus,
            translationImport: { status: "queued" },
            uploadSurface: "files_page_translation_import",
          },
          adapter,
        });

        try {
          await translationFileImportQueue.enqueue({
            organizationId: c.var.auth.organization.localOrganizationId,
            projectId: params.projectId,
            storedFileId: storedFile.id,
            sourcePath: parsed.data.sourcePath,
            targetLocale: parsed.data.locale,
            actorUserId: c.var.auth.user.localUserId,
            branchName: importBranchName,
            importStatus,
            translationFilename: file.name,
            protections,
          });
        } catch (error) {
          await db
            .delete(schema.storedFiles)
            .where(eq(schema.storedFiles.id, storedFile.id))
            .catch(() => undefined);
          await adapter.delete({ keyOrUrl: storedFile.storageKey }).catch(() => undefined);
          throw error;
        }

        return c.json(
          {
            import: {
              id: storedFile.id,
              status: "queued" as const,
              sourcePath: parsed.data.sourcePath,
              locale: parsed.data.locale,
              importStatus,
            },
          },
          200,
        );
      },
    )
    .get(
      "/:projectId/files/translations/import/:importId",
      validateProjectFileTranslationImportParams,
      async (c) => {
        const params = c.req.valid("param");
        const project = await getOwnedProjectRecord(c.var.auth, params.projectId);
        if (!project) {
          return projectNotFoundResponse(c);
        }

        const record = await getTranslationFileImport({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          importId: params.importId,
        });
        if (!record) {
          return notFoundResponse(c, "translation_import_not_found", "Import not found.");
        }

        return c.json({ import: record }, 200);
      },
    )
    .post(
      "/:projectId/files/bilingual/import",
      validateProjectParams,
      bodyLimit({
        maxSize: maxProjectFileUploadBytes,
        onError: (c) => badRequestResponse(c, "file_upload_too_large", "File upload is too large"),
      }),
      async (c) => {
        if (!isWriteBackTranslationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }

        const params = c.req.valid("param");
        const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);
        if (target.kind === "provider_unavailable") {
          return providerProjectUnavailableResponse(c, target);
        }
        if (target.kind === "provider") {
          return badRequestResponse(
            c,
            "provider_import_unsupported",
            "Bilingual imports are only available for workspace files.",
          );
        }

        const project = await getOwnedProjectRecord(c.var.auth, params.projectId);
        if (!project) {
          return projectNotFoundResponse(c);
        }

        const body = await c.req.parseBody({ all: true });
        const parsed = projectFileTranslationImportBodySchema.safeParse({
          sourcePath: asString(body.sourcePath),
          locale: asString(body.locale),
          branch: asString(body.branch),
          status: asString(body.status),
          allowEqualToSource: asString(body.allowEqualToSource) === "true" ? true : undefined,
          overwriteApproved: asString(body.overwriteApproved) === "true" ? true : undefined,
        });
        if (!parsed.success) {
          return invalidProjectPayloadResponse(c);
        }

        const resolvedFile = await resolveUploadedProjectFile({
          body,
          projectId: params.projectId,
          adapter: options.fileStorageAdapter ?? getFileStorageAdapter(),
        });
        if (isErr(resolvedFile)) {
          return uploadedProjectFileErrorResponse(c, resolvedFile.error);
        }
        const file = resolvedFile.value;

        if (!project.targetLocales.includes(parsed.data.locale)) {
          return badRequestResponse(
            c,
            "invalid_target_locale",
            "Locale is not a target locale of this project.",
          );
        }

        await projectBranchService.ensureDefaultBranch({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: params.projectId,
          createdByUserId: c.var.auth.user.localUserId,
        });
        const writableBranch = await projectBranchService.assertWritable({
          projectId: params.projectId,
          branchName: parsed.data.branch,
        });
        if (!writableBranch.ok) {
          if (writableBranch.error === "protected_branch") {
            return conflictResponse(c, "protected_branch", "This branch is protected.");
          }
          return notFoundResponse(c, "branch_not_found", "Branch not found.");
        }

        const isAllFiles = isContentEditorAllFilesSourcePath(parsed.data.sourcePath);
        if (!isAllFiles) {
          const sourceFile = await getRepositorySourceFileByPath({
            organizationId: c.var.auth.organization.localOrganizationId,
            projectId: params.projectId,
            sourcePath: parsed.data.sourcePath,
            branchName: parsed.data.branch,
          });
          if (!sourceFile) {
            return notFoundResponse(c, "source_file_not_found", "Source file not found");
          }
        }

        const format = inferCatBilingualFormat(file.name);
        if (!format) {
          return badRequestResponse(
            c,
            "unsupported_bilingual_format",
            "Upload a CSV, TMX, XLF, XLIFF, or XLSX file exported from the Content Editor.",
          );
        }

        const fileBytes = new Uint8Array(file.content);
        let rows;
        try {
          const parsedFile = await createGoSvcServerClient().editorExport.parseFiltered({
            format,
            filename: file.name,
            body: fileBytes,
          });
          rows = parsedFile.rows;
        } catch (error) {
          if (error instanceof GoSvcClientError && error.status === 400) {
            return badRequestResponse(
              c,
              "invalid_bilingual_file",
              error.message || "The bilingual file could not be parsed.",
            );
          }
          return serviceUnavailableResponse(
            c,
            "bilingual_parse_unavailable",
            "The bilingual import service is unavailable.",
          );
        }

        if (rows.length === 0) {
          return badRequestResponse(
            c,
            "empty_bilingual_file",
            "The bilingual file does not contain any strings.",
          );
        }
        if (rows.length > maxCatFilteredExportSegments) {
          return badRequestResponse(
            c,
            "too_many_bilingual_rows",
            "The bilingual file has more than 5,000 strings.",
          );
        }

        try {
          const result = await importCatBilingualRows({
            organizationId: c.var.auth.organization.localOrganizationId,
            projectId: params.projectId,
            sourcePath: parsed.data.sourcePath,
            targetLocale: parsed.data.locale,
            rows,
            actorUserId: c.var.auth.user.localUserId,
            branchName: parsed.data.branch,
            status: effectiveTranslationImportStatus(
              parsed.data.status,
              canApproveImportedTranslations({
                role: c.var.auth.membership.role,
                access: await resolveCallerProjectAccessLevel(c.var.auth, params.projectId),
                locale: parsed.data.locale,
              }),
            ),
            protections: {
              allowEqualToSource: parsed.data.allowEqualToSource === true,
              overwriteApproved: parsed.data.overwriteApproved === true,
            },
          });
          return c.json({ import: result }, 200);
        } catch (error) {
          const message =
            error instanceof Error && error.message === "too many rows"
              ? "The bilingual file has more than 5,000 strings."
              : "Failed to import bilingual translations.";
          return badRequestResponse(c, "bilingual_import_failed", message);
        }
      },
    )
    .get("/:projectId/locale-progress", validateProjectParams, async (c) => {
      const params = c.req.valid("param");
      const organizationId = c.var.auth.organization.localOrganizationId;
      const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);

      if (target.kind === "provider_unavailable") {
        return providerProjectUnavailableResponse(c, target);
      }

      if (target.kind === "provider") {
        try {
          const [liveProject, localeReadiness] = await Promise.all([
            getTmsProviderLiveProject(organizationId, target.externalProjectId, {
              actorUserId: c.var.auth.user.localUserId,
            }),
            getTmsProviderLiveProjectLocaleReadiness(organizationId, target.externalProjectId, {
              actorUserId: c.var.auth.user.localUserId,
            }),
          ]);

          const materializedProject = liveProject
            ? null
            : await getOwnedProjectRecord(c.var.auth, params.projectId);
          const targetLocales =
            liveProject?.targetLocales ?? materializedProject?.targetLocales ?? [];

          if (!liveProject && materializedProject?.source !== "external_tms") {
            scheduleProjectNotFoundDiagnostics({
              auth: c.var.auth,
              projectId: params.projectId,
              route: "project.locale_progress.provider",
            });
            return projectNotFoundResponse(c);
          }

          return c.json(
            {
              locales: normalizeProviderLocaleProgress({
                targetLocales,
                readiness: localeReadiness,
              }),
            },
            200,
          );
        } catch (error) {
          return tmsProviderLiveErrorResponse(c, error);
        }
      }

      return projectNotFoundResponse(c);
    })
    .get("/:projectId", validateProjectParams, async (c) => {
      const rawPathProjectId = c.req.param("projectId");
      const params = c.req.valid("param");
      const encodedProject = parseProviderProjectId(params.projectId);
      const organizationId = c.var.auth.organization.localOrganizationId;

      projectDetailRouteLogger.info(
        {
          route: "project.detail",
          organizationId,
          actorUserId: c.var.auth.user.localUserId,
          ...projectIdEncodingDiagnostics(rawPathProjectId, params.projectId),
          parsedProviderKind: encodedProject?.providerKind ?? null,
          parsedExternalProjectId: encodedProject?.externalProjectId ?? null,
        },
        "project detail lookup started",
      );

      const target = await resolveProjectResourceTarget(c.var.auth, params.projectId);

      projectDetailRouteLogger.info(
        {
          route: "project.detail",
          organizationId,
          projectId: params.projectId,
          targetKind: target.kind,
          ...(target.kind === "provider_unavailable"
            ? { providerUnavailableError: target.error }
            : {}),
          ...(target.kind === "provider"
            ? {
                providerKind: target.providerKind,
                externalProjectId: target.externalProjectId,
                externalProjectIdIsNumeric: /^\d+$/.test(target.externalProjectId),
              }
            : {}),
        },
        "project resource target resolved",
      );

      if (target.kind === "provider_unavailable") {
        projectDetailRouteLogger.warn(
          {
            route: "project.detail",
            organizationId,
            projectId: params.projectId,
            providerUnavailableError: target.error,
            providerUnavailableMessage: target.message,
          },
          "provider project unavailable for detail lookup",
        );
        return providerProjectUnavailableResponse(c, target);
      }

      if (target.kind === "provider") {
        try {
          projectDetailRouteLogger.info(
            {
              route: "project.detail",
              organizationId,
              projectId: params.projectId,
              providerKind: target.providerKind,
              externalProjectId: target.externalProjectId,
            },
            "fetching live provider project",
          );

          const project = await getTmsProviderLiveProject(
            organizationId,
            target.externalProjectId,
            { actorUserId: c.var.auth.user.localUserId },
          );
          if (!project) {
            projectDetailRouteLogger.warn(
              {
                route: "project.detail",
                organizationId,
                projectId: params.projectId,
                providerKind: target.providerKind,
                externalProjectId: target.externalProjectId,
                liveLookupResult: "not_found",
              },
              "live provider project lookup returned no match",
            );

            const materializedProject = await getOwnedProjectRecord(c.var.auth, params.projectId);
            projectDetailRouteLogger.info(
              {
                route: "project.detail",
                organizationId,
                projectId: params.projectId,
                materializedFallbackAttempted: true,
                materializedFallbackResult: materializedProject ? "found" : "not_found",
                materializedProjectId: materializedProject?.id ?? null,
                materializedExternalProjectId: materializedProject?.externalProjectId ?? null,
                materializedExternalProviderKind: materializedProject?.externalProviderKind ?? null,
                paramMatchesMaterializedId: materializedProject?.id === params.projectId,
                externalIdMatchesMaterialized:
                  materializedProject?.externalProjectId === target.externalProjectId,
              },
              "materialized project fallback evaluated",
            );

            if (materializedProject?.source === "external_tms") {
              const openJobCount = await countOpenJobs(c.var.auth, materializedProject.id);
              return c.json({ project: { ...materializedProject, openJobCount } }, 200);
            }

            scheduleProjectNotFoundDiagnostics({
              auth: c.var.auth,
              projectId: params.projectId,
              route: "project.detail.provider",
            });
            return projectNotFoundResponse(c);
          }

          projectDetailRouteLogger.info(
            {
              route: "project.detail",
              organizationId,
              projectId: params.projectId,
              providerKind: target.providerKind,
              externalProjectId: target.externalProjectId,
              liveLookupResult: "found",
              liveProjectId: project.id,
              liveExternalProjectId: project.externalProjectId,
            },
            "live provider project lookup succeeded",
          );

          return c.json({ project: { ...project, openJobCount: 0 } }, 200);
        } catch (error) {
          projectDetailRouteLogger.warn(
            {
              route: "project.detail",
              organizationId,
              projectId: params.projectId,
              providerKind: target.providerKind,
              externalProjectId: target.externalProjectId,
              error: error instanceof Error ? error.message : "unknown_error",
            },
            "live provider project lookup failed",
          );
          return tmsProviderLiveErrorResponse(c, error);
        }
      }

      const project = await projectStore.getById(c.var.auth, params.projectId);

      if (!project) {
        scheduleProjectNotFoundDiagnostics({
          auth: c.var.auth,
          projectId: params.projectId,
          route: "project.detail",
        });
        return projectNotFoundResponse(c);
      }

      const openJobCount = await countOpenJobs(c.var.auth, project.id);
      return c.json({ project: { ...project, openJobCount } }, 200);
    })
    .patch("/:projectId", validateProjectParams, validateUpdateProjectBody, async (c) => {
      if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
        return projectForbiddenResponse(c);
      }

      const params = c.req.valid("param");
      const payload = c.req.valid("json");
      const updateResult = await projectStore.update(c.var.auth, params.projectId, payload);
      if (isErr(updateResult)) {
        if (updateResult.error.code === "invalid_project_team") {
          return invalidProjectPayloadResponse(c);
        }

        if (updateResult.error.code === "identifier_taken") {
          return conflictResponse(c, "identifier_taken", updateResult.error.message);
        }

        if (updateResult.error.code === "source_locale_locked") {
          return conflictResponse(c, "source_locale_locked", updateResult.error.message);
        }

        return badRequestResponse(c, updateResult.error.code, updateResult.error.message);
      }

      const project = updateResult.value;
      if (!project) {
        return projectNotFoundResponse(c);
      }

      await enqueueActivityLogEvent({
        actorCredentialId: null,
        actorKind: "user",
        actorUserId: c.var.auth.user.localUserId,
        eventType: "project_settings_changed",
        organizationId: c.var.auth.organization.localOrganizationId,
        payload: {
          changedFields: Object.keys(payload),
          projectId: project.id,
        },
        targetId: project.id,
        targetKind: "project",
      });

      const openJobCount = await countOpenJobs(c.var.auth, project.id);
      return c.json({ project: { ...project, openJobCount } }, 200);
    });
}

export const projectRoutes = createProjectRoutes();
