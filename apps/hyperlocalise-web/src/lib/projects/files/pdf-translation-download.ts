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
  getLatestRepositorySourceFileVersion,
  getStoredFileContent,
} from "@/lib/file-storage/records";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { hlEntriesPayloadToStringMap } from "@/lib/projects/files/hl-entries";
import { scannedPdfEntries } from "@/lib/projects/files/scanned-pdf-entries";
import { loadScannedPdfText } from "@/lib/projects/files/scanned-pdf-text";
import { loadProjectTranslationsAsPrefilledEntries } from "@/lib/projects/translations/project-translation-service";
import { err, fromThrowableAsync, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { inferSupportedPdfTranslationFileFormat } from "@/lib/translation/file-formats";

export const PDF_CONTENT_TYPE = "application/pdf";

export type ProjectPdfTranslationDownload = {
  content: Buffer;
  contentType: typeof PDF_CONTENT_TYPE;
  extension: ".pdf";
  translatedKeyCount: number;
  overflowKeys: readonly string[];
};

export type ProjectPdfTranslationDownloadError =
  | { code: "source_content_not_found" }
  | { code: "pdf_export_failed"; message: string }
  | { code: "pdf_script_unsupported"; message: string };

/** Maps PDF download failures to MCP `download_translations` error codes. */
export function mcpPdfTranslationDownloadErrorCode(
  error: ProjectPdfTranslationDownloadError,
): "pdf_export_failed" | "pdf_script_unsupported" | "source_file_not_found" {
  switch (error.code) {
    case "pdf_script_unsupported":
      return "pdf_script_unsupported";
    case "source_content_not_found":
      return "source_file_not_found";
    default:
      return "pdf_export_failed";
  }
}

/** Error code and message for a failed PDF download. */
export function pdfTranslationDownloadFailure(): {
  code: "pdf_export_failed";
  message: string;
} {
  return {
    code: "pdf_export_failed",
    message: "Could not write translations into the PDF.",
  };
}

/**
 * Builds the target-locale copy of a segmented PDF from ready translations.
 * Resolves to `null` when the path is not a PDF or the file has no keys.
 */
export async function loadProjectPdfTranslationDownload(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  approvedTranslationsOnly?: boolean;
  /** The file's branch; the default branch when left out. */
  branchName?: string | null;
  /** Write a pseudo-translation of the source text instead of the translations. */
  pseudo?: boolean;
}): Promise<Result<ProjectPdfTranslationDownload | null, ProjectPdfTranslationDownloadError>> {
  const format = inferSupportedPdfTranslationFileFormat(input.sourcePath);
  if (!format) {
    return ok(null);
  }

  const translations = await loadProjectTranslationsAsPrefilledEntries({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
    targetLocale: input.targetLocale,
    readyTranslationsOnly: true,
    approvedTranslationsOnly: input.approvedTranslationsOnly,
    branchName: input.branchName,
    pseudo: input.pseudo,
  });
  if (translations.loadedKeyCount === 0) {
    return ok(null);
  }

  const version = await getLatestRepositorySourceFileVersion({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
    branchName: input.branchName,
  });
  if (!version) {
    return err({ code: "source_content_not_found" });
  }

  const stored = await fromThrowableAsync(
    getStoredFileContent({
      organizationId: input.organizationId,
      projectId: input.projectId,
      fileId: version.storedFileId,
    }),
  );
  if (isErr(stored)) {
    return err({ code: "source_content_not_found" });
  }

  try {
    // A scan is written as plain text, so its strings without a translation come from here.
    const scannedPages = await loadScannedPdfText({
      organizationId: input.organizationId,
      storedFileId: version.storedFileId,
    });
    const applied = await createGoSvcServerClient().pdf.apply({
      template: stored.value.content,
      values: translations.prefilled,
      ...(scannedPages
        ? { scanText: hlEntriesPayloadToStringMap(scannedPdfEntries(scannedPages)) }
        : {}),
      targetLocale: input.targetLocale,
    });
    return ok({
      content: Buffer.from(applied.content),
      contentType: PDF_CONTENT_TYPE,
      extension: ".pdf",
      translatedKeyCount: translations.translatedKeyCount,
      overflowKeys: applied.overflowKeys,
    });
  } catch (error) {
    if (error instanceof GoSvcClientError && error.code === "pdf_script_unsupported") {
      return err({
        code: "pdf_script_unsupported",
        message: error.message || "The target text uses a script this PDF export does not support.",
      });
    }
    const message =
      error instanceof GoSvcClientError && error.message
        ? error.message
        : pdfTranslationDownloadFailure().message;
    return err({ code: "pdf_export_failed", message });
  }
}
