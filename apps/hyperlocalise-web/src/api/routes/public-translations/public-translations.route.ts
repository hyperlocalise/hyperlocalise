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
import path from "node:path";
import { validator } from "hono/validator";

import { requireApiKeyPermission, type ApiKeyAuthVariables } from "@/api/auth/api-key";
import { getAccessibleProjectForApiKey } from "@/api/auth/api-key-access";
import { publicApiAuthMiddleware } from "@/api/auth/workos-agent";
import { internalErrorResponse } from "@/api/response.schema";
import {
  htmlTranslationDownloadFailure,
  loadProjectHtmlTranslationDownload,
} from "@/lib/projects/files/html-translation-download";
import type { FileStorageAdapter } from "@/lib/file-storage/types";
import { loadProjectLottieTranslationDownload } from "@/lib/projects/files/lottie-translation-download";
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
  isWrittenInSourceFormat,
  loadProjectSourceFormatTranslationDownload,
} from "@/lib/projects/files/source-format-translation-download";
import { loadProjectSubtitleTranslationDownload } from "@/lib/projects/files/subtitle-translation-download";
import {
  loadProjectTxtTranslationDownload,
  txtTranslationDownloadFailure,
} from "@/lib/projects/files/txt-translation-download";
import {
  inferSupportedTranslationFileFormat,
  inferSupportedWholeFileTranslationFileFormat,
} from "@/lib/translation/file-formats";
import {
  getRepositorySourceFileByPath,
  loadProjectTranslationsAsPrefilledEntries,
} from "@/lib/projects/translations/project-translation-service";
import { isErr } from "@/lib/primitives/result/results";
import { resolveProjectTargetLocale } from "@/lib/i18n/project-job-locales";

import {
  downloadPublicTranslationsQuerySchema,
  publicTranslationProjectParamsSchema,
} from "./public-translations.schema";
import {
  invalidTranslationPayloadResponse,
  localeNotInProjectResponse,
  projectNotFoundResponse,
  sourceFileNotFoundResponse,
  fileVariantNotFoundResponse,
  sourceFileTooLargeResponse,
  translationFileUnavailableResponse,
  translationsNotFoundResponse,
} from "./public-translations.shared";

const validateProjectParams = validator("param", (value, c) => {
  const parsed = publicTranslationProjectParamsSchema.safeParse(value);
  if (!parsed.success) {
    return projectNotFoundResponse(c);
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

function downloadFilename(sourcePath: string, locale: string) {
  const extension = path.extname(sourcePath);
  const baseName = path.basename(sourcePath, extension);
  const suffix = baseName.endsWith(`-${locale}`) ? baseName : `${baseName}-${locale}`;
  return extension ? `${suffix}${extension}` : `${suffix}.json`;
}

export function createPublicTranslationRoutes(
  options: { fileStorageAdapter?: FileStorageAdapter } = {},
) {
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
        const query = { ...requested, locale: targetLocale };

        const sourceFile = await getRepositorySourceFileByPath({
          organizationId,
          projectId: project.id,
          sourcePath: query.sourcePath,
        });
        if (!sourceFile) {
          return sourceFileNotFoundResponse(c);
        }

        const filename = downloadFilename(query.sourcePath, query.locale);
        const contentDisposition = `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`;

        const officeDownload = await loadProjectOfficeTranslationDownload({
          organizationId,
          projectId: project.id,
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
          });
        }

        const pdfDownload = await loadProjectPdfTranslationDownload({
          organizationId,
          projectId: project.id,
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
            return sourceFileNotFoundResponse(c);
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
          };
          if (pdfDownload.value.overflowKeys.length > 0) {
            headers["X-Hyperlocalise-Overflow-Keys"] = pdfDownload.value.overflowKeys.join(",");
          }
          return c.body(new Uint8Array(pdfDownload.value.content), 200, headers);
        }

        if (inferSupportedWholeFileTranslationFileFormat(query.sourcePath)) {
          // Images, video, documents and text files are translated as whole files: the
          // download is the file saved for the locale, or an HTML page written from its
          // strings.
          const fileVariant = await loadProjectFileVariant({
            organizationId,
            projectId: project.id,
            sourcePath: query.sourcePath,
            locale: query.locale,
            fileStorageAdapter: options.fileStorageAdapter,
          });
          if (fileVariant) {
            const variantFilename = fileVariantDownloadName({
              sourcePath: query.sourcePath,
              locale: query.locale,
              storedFilename: fileVariant.storedFilename,
            });
            return c.body(fileVariant.body, 200, {
              "Content-Type": fileVariant.contentType,
              "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(variantFilename)}`,
            });
          }

          const htmlDownload = await loadProjectHtmlTranslationDownload({
            organizationId,
            projectId: project.id,
            sourcePath: query.sourcePath,
            targetLocale: query.locale,
          });
          if (isErr(htmlDownload)) {
            if (htmlDownload.error.code === "source_content_not_found") {
              return sourceFileNotFoundResponse(c);
            }
            const failure = htmlTranslationDownloadFailure();
            return internalErrorResponse(c, failure.code, failure.message);
          }
          if (htmlDownload.value) {
            return c.body(new Uint8Array(htmlDownload.value.content), 200, {
              "Content-Type": htmlDownload.value.contentType,
              "Content-Disposition": contentDisposition,
            });
          }
          if (inferSupportedTranslationFileFormat(query.sourcePath) === "txt") {
            const txtDownload = await loadProjectTxtTranslationDownload({
              organizationId,
              projectId: project.id,
              sourcePath: query.sourcePath,
              targetLocale: query.locale,
            });
            if (isErr(txtDownload)) {
              if (txtDownload.error.code === "source_content_not_found") {
                return sourceFileNotFoundResponse(c);
              }
              const failure = txtTranslationDownloadFailure();
              return internalErrorResponse(c, failure.code, failure.message);
            }
            if (txtDownload.value) {
              return c.body(new Uint8Array(txtDownload.value.content), 200, {
                "Content-Type": txtDownload.value.contentType,
                "Content-Disposition": contentDisposition,
              });
            }
          }
          return fileVariantNotFoundResponse(c);
        }

        if (isWrittenInSourceFormat(query.sourcePath)) {
          // String files are written into their source file, keeping its format, nesting and
          // key order, as the app's Download translations does. There is no flat JSON
          // fallback: a file that cannot be written that way is an error.
          const sourceFormatDownload = await loadProjectSourceFormatTranslationDownload({
            organizationId,
            projectId: project.id,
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
            });
          }
          const keys = await loadProjectTranslationsAsPrefilledEntries({
            organizationId,
            projectId: project.id,
            sourcePath: query.sourcePath,
            targetLocale: query.locale,
            includeAllSourceKeys: true,
          });
          if (keys.loadedKeyCount === 0) {
            return translationsNotFoundResponse(c);
          }
          return translationFileUnavailableResponse(c);
        }

        // Lottie animations and subtitles have writers of their own.
        const result = await loadProjectTranslationsAsPrefilledEntries({
          organizationId,
          projectId: project.id,
          sourcePath: query.sourcePath,
          targetLocale: query.locale,
          includeAllSourceKeys: true,
        });

        if (result.truncated) {
          return sourceFileTooLargeResponse(c, result.maxKeyCount);
        }

        if (result.loadedKeyCount === 0) {
          return translationsNotFoundResponse(c);
        }

        const lottieDownload = await loadProjectLottieTranslationDownload({
          organizationId,
          projectId: project.id,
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
          projectId: project.id,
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
    );
}
