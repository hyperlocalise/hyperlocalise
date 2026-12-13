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

import { and, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import type { FileStorageAdapter } from "@/lib/file-storage/types";
import {
  exportLocaleCode,
  normalizeLocaleCodeMapping,
  type LocaleCodeMapping,
} from "@/lib/i18n/locale-code-mapping";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { resolvedProjectBranchName } from "@/lib/projects/branches/project-branch-name";
import { fileVariantDownloadName, loadProjectFileVariant } from "./file-variant-download";
import {
  htmlTranslationDownloadFailure,
  loadProjectHtmlTranslationDownload,
} from "./html-translation-download";
import { loadProjectLottieTranslationDownload } from "./lottie-translation-download";
import {
  loadProjectOfficeTranslationDownload,
  officeTranslationDownloadFailure,
  officeTranslationDownloadFilename,
} from "./office-translation-download";
import {
  loadProjectPdfTranslationDownload,
  pdfTranslationDownloadFailure,
} from "./pdf-translation-download";
import {
  canSkipUntranslatedStrings,
  isWrittenInSourceFormat,
  loadProjectSourceFormatTranslationDownload,
} from "./source-format-translation-download";
import { loadProjectSubtitleTranslationDownload } from "./subtitle-translation-download";
import {
  loadProjectTxtTranslationDownload,
  txtTranslationDownloadFailure,
} from "./txt-translation-download";
import {
  getRepositorySourceFileByPath,
  loadProjectTranslationsAsPrefilledEntries,
} from "@/lib/projects/translations/project-translation-service";
import {
  inferSupportedTranslationFileFormat,
  inferSupportedWholeFileTranslationFileFormat,
} from "@/lib/translation/file-formats";

/** How a download is written. All are off by default. */
export type ProjectTranslationExportOptions = {
  /** The file's branch; the default branch when left out. */
  branchName?: string | null;
  /** Only approved translations count as translated; others are written as untranslated. */
  approvedOnly?: boolean;
  /** Leave untranslated strings out of the file instead of keeping their source text. */
  skipUntranslatedStrings?: boolean;
  /** Answer `file_untranslated` instead of a file when no string has a translation. */
  skipUntranslatedFiles?: boolean;
};

export type ProjectTranslationFileDownload = {
  /** A saved file variant streams from storage; written files are in memory. */
  content: Uint8Array<ArrayBuffer> | ReadableStream;
  contentType: string;
  /** The attachment name, named by the locale's export code. */
  filename: string;
  /**
   * Uploaded bytes (a saved file variant, or a source file with translations written in) that
   * the app serves under a sandbox CSP. Rendered PDF, Office and HTML pages are not, so they
   * still open in a viewer.
   */
  sandbox: boolean;
  /** Extra response headers, such as PDF overflow keys. */
  headers: Record<string, string>;
};

export type ProjectTranslationFileDownloadError =
  | { code: "source_file_not_found" }
  | { code: "translations_not_found" }
  | { code: "file_variant_not_found" }
  | { code: "translation_file_unavailable" }
  | { code: "file_untranslated" }
  | { code: "skip_untranslated_strings_unsupported" }
  | { code: "pdf_script_unsupported"; message: string }
  /** A writer failed; answered as a server error with this code. */
  | { code: "export_failed"; errorCode: string; message: string };

/** `messages.json` in `de-DE` downloads as `messages-de-DE.json`. */
export function translationDownloadFilename(sourcePath: string, localeCode: string): string {
  const extension = path.extname(sourcePath);
  const baseName = path.basename(sourcePath, extension);
  const suffix = baseName.endsWith(`-${localeCode}`) ? baseName : `${baseName}-${localeCode}`;
  return extension ? `${suffix}${extension}` : `${suffix}.json`;
}

/** A project's export codes by locale. */
export async function loadProjectLocaleCodeMapping(input: {
  organizationId: string;
  projectId: string;
}): Promise<LocaleCodeMapping> {
  const [row] = await db
    .select({ localeCodeMapping: schema.projects.localeCodeMapping })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, input.projectId),
        eq(schema.projects.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  return normalizeLocaleCodeMapping(row?.localeCodeMapping);
}

/** Whether the file has at least one translation the options count. */
async function hasTranslatedStrings(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  branchName: string;
  approvedOnly: boolean;
}): Promise<boolean> {
  const translations = await loadProjectTranslationsAsPrefilledEntries({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
    targetLocale: input.targetLocale,
    branchName: input.branchName,
    readyTranslationsOnly: true,
    approvedTranslationsOnly: input.approvedOnly,
  });
  return translations.translatedKeyCount > 0;
}

/**
 * One source file in one locale, written in its own format: the same file the app's Download
 * translations, the public API and project builds return. `locale` must already be one of the
 * project's target locales.
 */
export async function loadProjectTranslationFileDownload(
  input: {
    organizationId: string;
    projectId: string;
    sourcePath: string;
    locale: string;
    /** Read from the project when left out. */
    localeCodeMapping?: LocaleCodeMapping | null;
    fileStorageAdapter?: FileStorageAdapter;
  } & ProjectTranslationExportOptions,
): Promise<Result<ProjectTranslationFileDownload, ProjectTranslationFileDownloadError>> {
  const branchName = resolvedProjectBranchName(input.branchName);
  const approvedOnly = input.approvedOnly === true;
  const scope = {
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
  };

  const sourceFile = await getRepositorySourceFileByPath({ ...scope, branchName });
  if (!sourceFile) {
    return err({ code: "source_file_not_found" });
  }
  if (input.skipUntranslatedStrings && !canSkipUntranslatedStrings(input.sourcePath)) {
    return err({ code: "skip_untranslated_strings_unsupported" });
  }

  const localeCodeMapping =
    input.localeCodeMapping === undefined
      ? await loadProjectLocaleCodeMapping(scope)
      : input.localeCodeMapping;
  const localeCode = exportLocaleCode(input.locale, localeCodeMapping);
  const filename = translationDownloadFilename(input.sourcePath, localeCode);
  const file = (
    content: Uint8Array<ArrayBuffer> | ReadableStream,
    contentType: string,
    name: string = filename,
    extra: Partial<Pick<ProjectTranslationFileDownload, "sandbox" | "headers">> = {},
  ): Result<ProjectTranslationFileDownload, ProjectTranslationFileDownloadError> =>
    ok({
      content,
      contentType,
      filename: name,
      sandbox: extra.sandbox ?? false,
      headers: extra.headers ?? {},
    });

  const isWholeFile = Boolean(inferSupportedWholeFileTranslationFileFormat(input.sourcePath));
  // Read once, and only when needed: the Office and PDF writers come first.
  let fileVariantLoad: ReturnType<typeof loadProjectFileVariant> | null = null;
  const loadFileVariant = () => {
    fileVariantLoad ??= isWholeFile
      ? loadProjectFileVariant({
          ...scope,
          locale: input.locale,
          fileStorageAdapter: input.fileStorageAdapter,
        })
      : Promise.resolve(null);
    return fileVariantLoad;
  };

  // A saved file variant is a translation in itself; everything else needs a translated string.
  if (
    input.skipUntranslatedFiles &&
    !(await loadFileVariant()) &&
    !(await hasTranslatedStrings({
      ...scope,
      targetLocale: input.locale,
      branchName,
      approvedOnly,
    }))
  ) {
    return err({ code: "file_untranslated" });
  }

  const stringOptions = {
    ...scope,
    targetLocale: input.locale,
    branchName,
    approvedTranslationsOnly: approvedOnly,
  };

  const officeDownload = await loadProjectOfficeTranslationDownload(stringOptions);
  if (isErr(officeDownload)) {
    const failure = officeTranslationDownloadFailure(input.sourcePath);
    return err({ code: "export_failed", errorCode: failure.code, message: failure.message });
  }
  if (officeDownload.value) {
    return file(
      new Uint8Array(officeDownload.value.content),
      officeDownload.value.contentType,
      officeTranslationDownloadFilename(filename, officeDownload.value),
    );
  }

  const pdfDownload = await loadProjectPdfTranslationDownload(stringOptions);
  if (isErr(pdfDownload)) {
    switch (pdfDownload.error.code) {
      case "pdf_script_unsupported":
        return err({ code: "pdf_script_unsupported", message: pdfDownload.error.message });
      case "pdf_export_failed":
        return err({
          code: "export_failed",
          errorCode: "pdf_export_failed",
          message: pdfDownload.error.message,
        });
      case "source_content_not_found":
        return err({ code: "source_file_not_found" });
      default:
        return err({
          code: "export_failed",
          errorCode: "pdf_export_failed",
          message: pdfTranslationDownloadFailure().message,
        });
    }
  }
  if (pdfDownload.value) {
    const headers: Record<string, string> = {};
    if (pdfDownload.value.overflowKeys.length > 0) {
      headers["X-Hyperlocalise-Overflow-Keys"] = pdfDownload.value.overflowKeys.join(",");
    }
    return file(
      new Uint8Array(pdfDownload.value.content),
      pdfDownload.value.contentType,
      filename,
      {
        headers,
      },
    );
  }

  if (isWholeFile) {
    // Images, video, documents and text files are translated as whole files: the download
    // is the file saved for the locale, or a page written from its strings.
    const fileVariant = await loadFileVariant();
    if (fileVariant) {
      return file(
        fileVariant.body,
        fileVariant.contentType,
        fileVariantDownloadName({
          sourcePath: input.sourcePath,
          locale: localeCode,
          storedFilename: fileVariant.storedFilename,
        }),
        { sandbox: true },
      );
    }

    const htmlDownload = await loadProjectHtmlTranslationDownload(stringOptions);
    if (isErr(htmlDownload)) {
      if (htmlDownload.error.code === "source_content_not_found") {
        return err({ code: "source_file_not_found" });
      }
      const failure = htmlTranslationDownloadFailure();
      return err({
        code: "export_failed",
        errorCode: failure.code,
        message: failure.message,
      });
    }
    if (htmlDownload.value) {
      return file(new Uint8Array(htmlDownload.value.content), htmlDownload.value.contentType);
    }
    if (inferSupportedTranslationFileFormat(input.sourcePath) === "txt") {
      const txtDownload = await loadProjectTxtTranslationDownload(stringOptions);
      if (isErr(txtDownload)) {
        if (txtDownload.error.code === "source_content_not_found") {
          return err({ code: "source_file_not_found" });
        }
        const failure = txtTranslationDownloadFailure();
        return err({
          code: "export_failed",
          errorCode: failure.code,
          message: failure.message,
        });
      }
      if (txtDownload.value) {
        return file(new Uint8Array(txtDownload.value.content), txtDownload.value.contentType);
      }
    }
    return err({ code: "file_variant_not_found" });
  }

  if (isWrittenInSourceFormat(input.sourcePath)) {
    // String files are written into their source file, keeping its format, nesting and key
    // order. There is no flat JSON fallback: a file that cannot be written that way fails.
    const sourceFormatDownload = await loadProjectSourceFormatTranslationDownload({
      ...stringOptions,
      fileStorageAdapter: input.fileStorageAdapter,
      skipUntranslatedStrings: input.skipUntranslatedStrings,
    });
    if (sourceFormatDownload?.kind === "file") {
      // A filled-in gettext template is a catalog, so it downloads as .po.
      return file(
        new Uint8Array(sourceFormatDownload.content),
        sourceFormatDownload.contentType,
        filename.replace(/\.pot$/i, ".po"),
        { sandbox: true },
      );
    }
    if (sourceFormatDownload?.kind === "skip_untranslated_unsupported") {
      return err({ code: "skip_untranslated_strings_unsupported" });
    }
    const keys = await loadProjectTranslationsAsPrefilledEntries({
      ...scope,
      targetLocale: input.locale,
      branchName,
      includeAllSourceKeys: true,
    });
    if (keys.loadedKeyCount === 0) {
      return err({ code: "translations_not_found" });
    }
    return err({ code: "translation_file_unavailable" });
  }

  // Lottie animations and subtitles have writers of their own.
  const result = await loadProjectTranslationsAsPrefilledEntries({
    ...scope,
    targetLocale: input.locale,
    branchName,
    approvedTranslationsOnly: approvedOnly,
    includeAllSourceKeys: true,
  });
  if (result.loadedKeyCount === 0) {
    return err({ code: "translations_not_found" });
  }

  const lottieDownload = await loadProjectLottieTranslationDownload({
    ...scope,
    branchName,
    prefilled: result.prefilled,
  });
  if (isErr(lottieDownload)) {
    return err({
      code: "export_failed",
      errorCode: "lottie_export_failed",
      message: "Could not write translations into the Lottie animation.",
    });
  }
  if (lottieDownload.value) {
    return file(new Uint8Array(lottieDownload.value.content), lottieDownload.value.contentType);
  }

  const subtitleDownload = await loadProjectSubtitleTranslationDownload({
    ...scope,
    branchName,
    prefilled: result.prefilled,
    fileStorageAdapter: input.fileStorageAdapter,
  });
  if (isErr(subtitleDownload)) {
    return err({
      code: "export_failed",
      errorCode: "subtitle_export_failed",
      message: "Could not write translations into the subtitle file.",
    });
  }
  if (subtitleDownload.value) {
    return file(new Uint8Array(subtitleDownload.value.content), subtitleDownload.value.contentType);
  }

  return err({ code: "translation_file_unavailable" });
}
