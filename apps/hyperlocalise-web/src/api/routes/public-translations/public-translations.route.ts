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
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { validator } from "hono/validator";

import { requireApiKeyPermission, type ApiKeyAuthVariables } from "@/api/auth/api-key";
import { getAccessibleProjectForApiKey } from "@/api/auth/api-key-access";
import { publicApiAuthMiddleware } from "@/api/auth/workos-agent";
import { isErr } from "@/lib/primitives/result/results";
import { resolveProjectTargetLocale } from "@/lib/i18n/project-job-locales";
import { normalizeLocaleCodeMapping } from "@/lib/i18n/locale-code-mapping";
import type { FileStorageAdapter } from "@/lib/file-storage/types";
import { loadProjectTranslationFileDownload } from "@/lib/projects/files/project-translation-file-download";
import {
  badRequestResponse,
  conflictResponse,
  forbiddenResponse,
  notFoundResponse,
} from "@/api/response.schema";
import { isWriteBackTranslationAllowed } from "@/api/auth/capability-guards";
import { resolveCallerProjectAccessLevel } from "@/api/auth/team-access";
import type { ApiAuthContext } from "@/api/auth/workos";
import {
  maxProjectFileUploadBytes,
  projectFileTranslationImportBodySchema,
} from "@/api/routes/project/project.schema";
import { createStoredFile, discardStoredFile } from "@/lib/file-storage/records";
import { sourceContentType } from "@/lib/file-storage/source-file-metadata";
import {
  grantScopeAllowsLocales,
  type ProjectGrantAction,
} from "@/lib/projects/access/project-grant-policy";
import { projectBranchService } from "@/lib/projects/branches/project-branch-service";
import { isTranslationFileCompatible } from "@/lib/projects/files/bilingual-file-inspection";
import { getTranslationFileImport } from "@/lib/projects/files/translation-file-import-state";
import {
  canApproveImportedTranslations,
  effectiveTranslationImportStatus,
  OVERWRITE_APPROVED_FORBIDDEN,
  overwriteApprovedForbiddenMessage,
} from "@/lib/projects/files/translation-import-policy";
import {
  createProjectTranslationBuild,
  failProjectTranslationBuild,
  getProjectTranslationBuild,
  loadProjectTranslationBuildArchive,
} from "@/lib/projects/translation-builds/project-translation-build-service";
import { getRepositorySourceFileByPath } from "@/lib/projects/translations/project-translation-service";
import {
  inferSupportedFileTranslationFileFormat,
  inferSupportedOfficeTranslationFileFormat,
} from "@/lib/translation/file-formats";
import type { TranslationBuildQueue, TranslationFileImportQueue } from "@/lib/workflow/types";
import {
  createTranslationBuildQueue,
  createTranslationFileImportQueue,
} from "@/workflows/adapters";

import {
  createPublicTranslationBuildBodySchema,
  downloadPublicTranslationsQuerySchema,
  publicTranslationBuildParamsSchema,
  publicTranslationImportParamsSchema,
  publicTranslationProjectParamsSchema,
} from "./public-translations.schema";
import {
  branchNotFoundResponse,
  invalidTranslationPayloadResponse,
  localeForbiddenResponse,
  localeNotInProjectResponse,
  projectNotFoundResponse,
  createTranslationBuildErrorResponse,
  resolveExportBranch,
  sourceFileNotFoundResponse,
  translationBuildArchiveErrorResponse,
  translationFileDownloadErrorResponse,
} from "./public-translations.shared";

const validateProjectParams = validator("param", (value, c) => {
  const parsed = publicTranslationProjectParamsSchema.safeParse(value);
  if (!parsed.success) {
    return projectNotFoundResponse(c);
  }
  return parsed.data;
});

const validateBuildParams = validator("param", (value, c) => {
  const parsed = publicTranslationBuildParamsSchema.safeParse(value);
  if (!parsed.success) {
    return notFoundResponse(c, "build_not_found", "Build not found.");
  }
  return parsed.data;
});

const validateDownloadQuery = validator("query", (value, c) => {
  const parsed = downloadPublicTranslationsQuerySchema.safeParse(value);
  if (!parsed.success) {
    return invalidTranslationPayloadResponse(c);
  }
  return parsed.data;
});

/**
 * Whether the key's owner may take the action in every one of these languages. A project can limit
 * its owning team to some languages, which the project gate alone does not check.
 */
async function callerAllowsLocales(
  access: ApiAuthContext,
  projectId: string,
  action: ProjectGrantAction,
  locales: readonly string[],
) {
  const level = await resolveCallerProjectAccessLevel(access, projectId);
  return level.kind === "full" || grantScopeAllowsLocales(level.scope, action, locales);
}

export function createPublicTranslationRoutes(
  options: {
    fileStorageAdapter?: FileStorageAdapter;
    translationBuildQueue?: TranslationBuildQueue;
    translationFileImportQueue?: TranslationFileImportQueue;
  } = {},
) {
  const translationBuildQueue = options.translationBuildQueue ?? createTranslationBuildQueue();
  const translationFileImportQueue =
    options.translationFileImportQueue ?? createTranslationFileImportQueue();
  return new Hono<{ Variables: ApiKeyAuthVariables }>()
    .use("*", publicApiAuthMiddleware)
    .get(
      "/:projectId/translations/download",
      requireApiKeyPermission("files:read"),
      validateProjectParams,
      validateDownloadQuery,
      async (c) => {
        const params = c.req.valid("param");
        const requested = c.req.valid("query");
        const organizationId = c.var.auth.organization.localOrganizationId;

        const project = await getAccessibleProjectForApiKey(
          c.var.auth.teamAccess,
          params.projectId,
        );
        if (!project) {
          return projectNotFoundResponse(c);
        }

        // HL-1150: an unknown or differently spelled locale must not fall through to a 200 with
        // the source text, which a CLI pull would write to disk as a "translation".
        const targetLocale = resolveProjectTargetLocale(project, requested.locale);
        if (!targetLocale) {
          return localeNotInProjectResponse(c);
        }
        if (
          !(await callerAllowsLocales(c.var.auth.teamAccess, project.id, "read", [targetLocale]))
        ) {
          return localeForbiddenResponse(c);
        }
        const branchName = await resolveExportBranch(project.id, requested.branch);
        if (!branchName) {
          return branchNotFoundResponse(c);
        }

        const download = await loadProjectTranslationFileDownload({
          organizationId,
          projectId: project.id,
          sourcePath: requested.sourcePath,
          locale: targetLocale,
          localeCodeMapping: normalizeLocaleCodeMapping(project.localeCodeMapping),
          fileStorageAdapter: options.fileStorageAdapter,
          branchName,
          approvedOnly: requested.approvedOnly,
          skipUntranslatedStrings: requested.skipUntranslatedStrings,
          skipUntranslatedFiles: requested.skipUntranslatedFiles,
        });
        if (isErr(download)) {
          return translationFileDownloadErrorResponse(c, download.error);
        }
        return c.body(download.value.content, 200, {
          ...download.value.headers,
          "Content-Type": download.value.contentType,
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(download.value.filename)}`,
        });
      },
    )
    .post(
      "/:projectId/translations/builds",
      requireApiKeyPermission("files:read"),
      validateProjectParams,
      validator("json", (value, c) => {
        const parsed = createPublicTranslationBuildBodySchema.safeParse(value);
        if (!parsed.success) {
          return invalidTranslationPayloadResponse(c);
        }
        return parsed.data;
      }),
      async (c) => {
        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const organizationId = c.var.auth.organization.localOrganizationId;
        const project = await getAccessibleProjectForApiKey(
          c.var.auth.teamAccess,
          params.projectId,
        );
        if (!project) {
          return projectNotFoundResponse(c);
        }

        const locales: string[] = [];
        for (const requested of body.locales ?? []) {
          const locale = resolveProjectTargetLocale(project, requested);
          if (!locale) {
            return localeNotInProjectResponse(c);
          }
          locales.push(locale);
        }
        // Without locales the build writes every language, so it needs access to each of them.
        const builtLocales = locales.length > 0 ? locales : project.targetLocales;
        if (!(await callerAllowsLocales(c.var.auth.teamAccess, project.id, "read", builtLocales))) {
          return localeForbiddenResponse(c);
        }
        const branchName = await resolveExportBranch(project.id, body.branch);
        if (!branchName) {
          return branchNotFoundResponse(c);
        }

        const created = await createProjectTranslationBuild({
          organizationId,
          projectId: project.id,
          projectTargetLocales: project.targetLocales,
          createdByUserId: c.var.auth.teamAccess.user.localUserId,
          locales,
          sourcePaths: body.sourcePaths,
          branchName,
          approvedOnly: body.approvedOnly,
          skipUntranslatedStrings: body.skipUntranslatedStrings,
          skipUntranslatedFiles: body.skipUntranslatedFiles,
          pathTemplate: body.pathTemplate,
        });
        if (isErr(created)) {
          return createTranslationBuildErrorResponse(c, created.error);
        }
        try {
          await translationBuildQueue.enqueue({
            organizationId,
            projectId: project.id,
            buildId: created.value.id,
          });
        } catch (error) {
          await failProjectTranslationBuild(created.value.id, "build_not_started");
          throw error;
        }
        return c.json({ build: created.value }, 202);
      },
    )
    .get(
      "/:projectId/translations/builds/:buildId",
      requireApiKeyPermission("files:read"),
      validateBuildParams,
      async (c) => {
        const params = c.req.valid("param");
        const project = await getAccessibleProjectForApiKey(
          c.var.auth.teamAccess,
          params.projectId,
        );
        if (!project) {
          return projectNotFoundResponse(c);
        }
        const build = await getProjectTranslationBuild({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: project.id,
          buildId: params.buildId,
        });
        if (!build) {
          return notFoundResponse(c, "build_not_found", "Build not found.");
        }
        if (
          !(await callerAllowsLocales(c.var.auth.teamAccess, project.id, "read", build.locales))
        ) {
          return localeForbiddenResponse(c);
        }
        return c.json({ build }, 200);
      },
    )
    .get(
      "/:projectId/translations/builds/:buildId/download",
      requireApiKeyPermission("files:read"),
      validateBuildParams,
      async (c) => {
        const params = c.req.valid("param");
        const project = await getAccessibleProjectForApiKey(
          c.var.auth.teamAccess,
          params.projectId,
        );
        if (!project) {
          return projectNotFoundResponse(c);
        }
        const buildRef = {
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: project.id,
          buildId: params.buildId,
        };
        // The zip may be a colleague's, with languages this person may not read.
        const build = await getProjectTranslationBuild(buildRef);
        if (
          build &&
          !(await callerAllowsLocales(c.var.auth.teamAccess, project.id, "read", build.locales))
        ) {
          return localeForbiddenResponse(c);
        }
        const archive = await loadProjectTranslationBuildArchive({
          ...buildRef,
          fileStorageAdapter: options.fileStorageAdapter,
        });
        if (isErr(archive)) {
          return translationBuildArchiveErrorResponse(c, archive.error);
        }
        return c.body(archive.value.content, 200, {
          "Content-Type": "application/zip",
          "Content-Length": String(archive.value.byteSize),
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(archive.value.filename)}`,
          "Cache-Control": "no-store",
        });
      },
    )
    .post(
      "/:projectId/translations/imports",
      requireApiKeyPermission("files:write"),
      validateProjectParams,
      bodyLimit({
        maxSize: maxProjectFileUploadBytes,
        onError: (c) =>
          c.json({ error: "file_upload_too_large", message: "File upload is too large" }, 413),
      }),
      async (c) => {
        const params = c.req.valid("param");
        const access = c.var.auth.teamAccess;
        const organizationId = c.var.auth.organization.localOrganizationId;
        if (!isWriteBackTranslationAllowed(access.membership.role)) {
          return forbiddenResponse(c, "forbidden", "Your role cannot import translations.");
        }
        const project = await getAccessibleProjectForApiKey(access, params.projectId);
        if (!project) {
          return projectNotFoundResponse(c);
        }
        if (project.source !== "native") {
          return conflictResponse(
            c,
            "project_not_native",
            "Translation imports are only available for projects that store their files in the workspace.",
          );
        }

        const body = await c.req.parseBody({ all: true });
        const field = (name: string) => {
          const value = body[name];
          return typeof value === "string" ? value : undefined;
        };
        const parsed = projectFileTranslationImportBodySchema.safeParse({
          sourcePath: field("sourcePath"),
          locale: field("locale"),
          branch: field("branch") || undefined,
          status: field("status"),
          allowEqualToSource: field("allowEqualToSource") === "true" ? true : undefined,
          overwriteApproved: field("overwriteApproved") === "true" ? true : undefined,
        });
        const upload = body.file;
        if (!parsed.success || !(upload instanceof File) || upload.size === 0) {
          return invalidTranslationPayloadResponse(c);
        }
        const locale = resolveProjectTargetLocale(project, parsed.data.locale);
        if (!locale) {
          return localeNotInProjectResponse(c);
        }
        if (!(await callerAllowsLocales(access, project.id, "edit", [locale]))) {
          return localeForbiddenResponse(c);
        }
        if (!isTranslationFileCompatible(upload.name, parsed.data.sourcePath)) {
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
          return badRequestResponse(c, "unsupported_file", "This file type cannot be imported.");
        }

        await projectBranchService.ensureDefaultBranch({
          organizationId,
          projectId: project.id,
          createdByUserId: access.user.localUserId,
        });
        const writableBranch = await projectBranchService.assertWritable({
          projectId: project.id,
          branchName: parsed.data.branch,
        });
        if (!writableBranch.ok) {
          if (writableBranch.error === "protected_branch") {
            return conflictResponse(c, "protected_branch", "This branch is protected.");
          }
          return branchNotFoundResponse(c);
        }
        const branchName = writableBranch.value;
        const sourceFile = await getRepositorySourceFileByPath({
          organizationId,
          projectId: project.id,
          sourcePath: parsed.data.sourcePath,
          branchName,
        });
        if (!sourceFile) {
          return sourceFileNotFoundResponse(c);
        }

        const canApprove = canApproveImportedTranslations({
          role: access.membership.role,
          access: await resolveCallerProjectAccessLevel(access, project.id),
          locale,
        });
        if (parsed.data.overwriteApproved && !canApprove) {
          return forbiddenResponse(
            c,
            OVERWRITE_APPROVED_FORBIDDEN,
            overwriteApprovedForbiddenMessage,
          );
        }
        const importStatus = effectiveTranslationImportStatus(parsed.data.status, canApprove);
        const storedFile = await createStoredFile({
          organizationId,
          projectId: project.id,
          createdByUserId: access.user.localUserId,
          role: "reference",
          sourceKind: "tms_file",
          filename: upload.name,
          contentType: upload.type || sourceContentType(parsed.data.sourcePath),
          content: await upload.arrayBuffer(),
          metadata: {
            sourcePath: parsed.data.sourcePath,
            targetLocale: locale,
            importStatus,
            translationImport: { status: "queued" },
            uploadSurface: "public_api_translation_import",
          },
          adapter: options.fileStorageAdapter,
        });
        try {
          await translationFileImportQueue.enqueue({
            organizationId,
            projectId: project.id,
            storedFileId: storedFile.id,
            sourcePath: parsed.data.sourcePath,
            targetLocale: locale,
            actorUserId: access.user.localUserId,
            branchName,
            importStatus,
            translationFilename: upload.name,
            protections: {
              allowEqualToSource: parsed.data.allowEqualToSource === true,
              overwriteApproved: parsed.data.overwriteApproved === true,
            },
          });
        } catch (error) {
          await discardStoredFile(storedFile, { adapter: options.fileStorageAdapter });
          throw error;
        }

        return c.json(
          {
            import: {
              id: storedFile.id,
              status: "queued" as const,
              sourcePath: parsed.data.sourcePath,
              locale,
              importStatus,
            },
          },
          202,
        );
      },
    )
    .get(
      "/:projectId/translations/imports/:importId",
      requireApiKeyPermission("files:write"),
      validator("param", (value, c) => {
        const parsed = publicTranslationImportParamsSchema.safeParse(value);
        if (!parsed.success) {
          return projectNotFoundResponse(c);
        }
        return parsed.data;
      }),
      async (c) => {
        const params = c.req.valid("param");
        const project = await getAccessibleProjectForApiKey(
          c.var.auth.teamAccess,
          params.projectId,
        );
        if (!project) {
          return projectNotFoundResponse(c);
        }
        const record = await getTranslationFileImport({
          organizationId: c.var.auth.organization.localOrganizationId,
          projectId: project.id,
          importId: params.importId,
        });
        if (!record) {
          return notFoundResponse(c, "translation_import_not_found", "Import not found.");
        }
        return c.json({ import: record }, 200);
      },
    );
}
