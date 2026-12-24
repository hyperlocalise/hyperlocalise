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

import { requireApiKeyPermission, type ApiKeyAuthVariables } from "@/api/auth/api-key";
import { getAccessibleProjectForApiKey } from "@/api/auth/api-key-access";
import { publicApiAuthMiddleware } from "@/api/auth/workos-agent";
import { forwardPublicRequestToGoSvc } from "@/api/go-svc-public-forward";
import { publicTranslationProjectParamsSchema } from "@/api/routes/public-translations/public-translations.schema";
import {
  branchNotFoundResponse,
  callerAllowsLocales,
  localeForbiddenResponse,
  resolveExportBranch,
  translationFileDownloadErrorResponse,
  translationFileDownloadResponse,
} from "@/api/routes/public-translations/public-translations.shared";
import type { FileStorageAdapter } from "@/lib/file-storage/types";
import { normalizeLocaleCodeMapping } from "@/lib/i18n/locale-code-mapping";
import { resolveProjectTargetLocale } from "@/lib/i18n/project-job-locales";
import { isErr } from "@/lib/primitives/result/results";
import { loadProjectTranslationFileDownload } from "@/lib/projects/files/project-translation-file-download";
import {
  inferSupportedDocumentTranslationFileFormat,
  inferSupportedOfficeTranslationFileFormat,
} from "@/lib/translation/file-formats";

import { downloadPublicFileQuerySchema } from "./public-images.schema";

/** The same headers as go-svc's file downloads. */
const DOWNLOAD_HEADERS = {
  "Content-Security-Policy": "default-src 'none'; sandbox;",
  "X-Content-Type-Options": "nosniff",
  "X-Download-Options": "noopen",
};

/**
 * A source file's translated file or image in one language. `hl sync pull` reads documents and
 * images here.
 *
 * Documents and Office files are translated string by string, so this app writes them from their
 * current strings, as `translations/download` does (HL-1975). go-svc serves the files saved for a
 * language (HL-920): images, video, and any document this app has nothing for. It also answers
 * the errors, so released CLIs keep the ones they know.
 */
export function createPublicImageRoutes(options: { fileStorageAdapter?: FileStorageAdapter } = {}) {
  return new Hono<{ Variables: ApiKeyAuthVariables }>()
    .use("*", publicApiAuthMiddleware)
    .get("/:projectId/files/download", requireApiKeyPermission("files:read"), async (c) => {
      const savedFile = () =>
        forwardPublicRequestToGoSvc(
          c,
          `/v1/projects/${encodeURIComponent(c.req.param("projectId"))}/files/download`,
        );

      const params = publicTranslationProjectParamsSchema.safeParse(c.req.param());
      const query = downloadPublicFileQuerySchema.safeParse(c.req.query());
      if (!params.success || !query.success) {
        return savedFile();
      }
      const { sourcePath, approvedOnly, skipUntranslatedFiles } = query.data;
      if (
        !inferSupportedDocumentTranslationFileFormat(sourcePath) &&
        !inferSupportedOfficeTranslationFileFormat(sourcePath)
      ) {
        return savedFile();
      }

      const access = c.var.auth.teamAccess;
      const project = await getAccessibleProjectForApiKey(access, params.data.projectId);
      const locale = project && resolveProjectTargetLocale(project, query.data.locale);
      if (!project || !locale) {
        return savedFile();
      }
      if (!(await callerAllowsLocales(access, project.id, "read", [locale]))) {
        return localeForbiddenResponse(c);
      }
      const branchName = await resolveExportBranch(project.id, query.data.branch);
      if (!branchName) {
        return branchNotFoundResponse(c);
      }

      const download = await loadProjectTranslationFileDownload({
        organizationId: c.var.auth.organization.localOrganizationId,
        projectId: project.id,
        sourcePath,
        locale,
        localeCodeMapping: normalizeLocaleCodeMapping(project.localeCodeMapping),
        fileStorageAdapter: options.fileStorageAdapter,
        branchName,
        approvedOnly,
        // Released CLIs send no options and leave a document without translations alone. The
        // source text here would replace the file they have in that language.
        skipUntranslatedFiles: skipUntranslatedFiles || !approvedOnly,
      });
      if (isErr(download)) {
        switch (download.error.code) {
          case "file_untranslated":
            return skipUntranslatedFiles
              ? translationFileDownloadErrorResponse(c, download.error)
              : savedFile();
          case "source_file_not_found":
          case "file_variant_not_found":
            return savedFile();
          default:
            return translationFileDownloadErrorResponse(c, download.error);
        }
      }
      return translationFileDownloadResponse(c, download.value, DOWNLOAD_HEADERS);
    })
    .get("/:projectId/images/download", requireApiKeyPermission("files:read"), (c) =>
      forwardPublicRequestToGoSvc(
        c,
        `/v1/projects/${encodeURIComponent(c.req.param("projectId"))}/images/download`,
      ),
    );
}
