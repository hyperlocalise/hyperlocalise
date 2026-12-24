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
import { err, isErr, isOk, ok, type Result } from "@/lib/primitives/result/results";
import { resolvedProjectBranchName } from "@/lib/projects/branches/project-branch-name";
import {
  loadProjectDeliveryRequirement,
  requiresApproval,
} from "@/lib/projects/delivery/delivery-requirement";
import {
  documentStringsChangedSince,
  documentStringsCoverDocument,
} from "./document-strings-changed";
import {
  fileVariantDownloadName,
  loadProjectFileVariant,
  type ProjectFileVariantDownload,
} from "./file-variant-download";
import type { PseudoTranslationOptions } from "./pseudo-translation";
import {
  htmlTranslationDownloadFailure,
  loadProjectHtmlTranslationDownload,
} from "./html-translation-download";
import { loadProjectLottieTranslationDownload } from "./lottie-translation-download";
import {
  loadProjectMarkupTranslationDownload,
  markupTranslationDownloadFailure,
} from "./markup-translation-download";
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
import { normalizeImportSettings } from "./source-file-import-settings-schema";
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
  inferSupportedOfficeTranslationFileFormat,
  inferSupportedTranslationFileFormat,
  inferSupportedWholeFileTranslationFileFormat,
} from "@/lib/translation/file-formats";

/** How a download is written. All are off by default. */
export type ProjectTranslationExportOptions = {
  /** The file's branch; the default branch when left out. */
  branchName?: string | null;
  /**
   * Only approved translations count as translated; others are written as untranslated. Always on
   * when the project's `deliveryRequirement` asks for approval, which may also ask for reviews.
   */
  approvedOnly?: boolean;
  /** Leave untranslated strings out of the file instead of keeping their source text. */
  skipUntranslatedStrings?: boolean;
  /** Answer `file_untranslated` instead of a file when no string has a translation. */
  skipUntranslatedFiles?: boolean;
  /**
   * Write a pseudo-translation of the source text instead of the translations. Every string has
   * one, so the options about approved and untranslated strings do nothing.
   */
  pseudo?: PseudoTranslationOptions | null;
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

type DocumentFromStrings = Result<
  { content: Uint8Array<ArrayBuffer>; contentType: string },
  ProjectTranslationFileDownloadError
>;

/**
 * A document written from its current strings: HTML, Markdown, MDX, AsciiDoc or plain text.
 * Null when the format has no writer or the file has no keyed strings.
 */
async function writeDocumentFromStrings(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  branchName: string;
  approvedTranslationsOnly: boolean;
  pseudo?: PseudoTranslationOptions;
  htmlExcludedElements?: readonly string[];
  htmlExcludedAttributes?: readonly string[];
}): Promise<DocumentFromStrings | null> {
  const exportFailed = (failure: { code: string; message: string }): DocumentFromStrings =>
    err({ code: "export_failed", errorCode: failure.code, message: failure.message });

  switch (inferSupportedTranslationFileFormat(input.sourcePath)) {
    case "html": {
      const html = await loadProjectHtmlTranslationDownload({
        ...input,
        excludedElements: input.htmlExcludedElements,
        excludedAttributes: input.htmlExcludedAttributes,
      });
      if (isErr(html)) {
        return html.error.code === "source_content_not_found"
          ? err({ code: "source_file_not_found" })
          : exportFailed(htmlTranslationDownloadFailure());
      }
      return html.value
        ? ok({ content: new Uint8Array(html.value.content), contentType: html.value.contentType })
        : null;
    }
    case "markdown":
    case "mdx":
    case "asciidoc": {
      const markup = await loadProjectMarkupTranslationDownload(input);
      if (isErr(markup)) {
        return markup.error.code === "source_content_not_found"
          ? err({ code: "source_file_not_found" })
          : exportFailed(markupTranslationDownloadFailure());
      }
      return markup.value
        ? ok({
            content: new Uint8Array(markup.value.content),
            contentType: markup.value.contentType,
          })
        : null;
    }
    case "txt": {
      const txt = await loadProjectTxtTranslationDownload(input);
      if (isErr(txt)) {
        return txt.error.code === "source_content_not_found"
          ? err({ code: "source_file_not_found" })
          : exportFailed(txtTranslationDownloadFailure());
      }
      return txt.value
        ? ok({ content: new Uint8Array(txt.value.content), contentType: txt.value.contentType })
        : null;
    }
    default:
      return null;
  }
}

/**
 * One source file in one locale, written in its own format: the same file the app's Download
 * translations, the public API and project builds return. `locale` must already be one of the
 * project's target locales, or the pseudo-locale with `pseudo`.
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
    /**
     * The file is shown to someone who works on it, so the project's `deliveryRequirement` does
     * not apply: a reviewer has to see the text that waits for their review.
     */
    preview?: boolean;
  } & ProjectTranslationExportOptions,
): Promise<Result<ProjectTranslationFileDownload, ProjectTranslationFileDownloadError>> {
  const branchName = resolvedProjectBranchName(input.branchName);
  const scope = {
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
  };

  const sourceFile = await getRepositorySourceFileByPath({ ...scope, branchName });
  if (!sourceFile) {
    return err({ code: "source_file_not_found" });
  }
  const pseudo = input.pseudo ?? undefined;
  const skipUntranslatedStrings = !pseudo && input.skipUntranslatedStrings;
  if (skipUntranslatedStrings && !canSkipUntranslatedStrings(input.sourcePath)) {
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

  const requirement = input.preview || pseudo ? "any" : await loadProjectDeliveryRequirement(scope);
  const approvedOnly = !pseudo && (input.approvedOnly === true || requiresApproval(requirement));

  const isWholeFile = Boolean(inferSupportedWholeFileTranslationFileFormat(input.sourcePath));
  // Read once, and only when needed: the Office and PDF writers come first.
  let fileVariantLoad: ReturnType<typeof loadProjectFileVariant> | null = null;
  const loadFileVariant = () => {
    fileVariantLoad ??= isWholeFile
      ? loadProjectFileVariant({
          ...scope,
          locale: input.locale,
          fileStorageAdapter: input.fileStorageAdapter,
          requirement,
        })
      : Promise.resolve(null);
    return fileVariantLoad;
  };

  const format = inferSupportedTranslationFileFormat(input.sourcePath);
  const isHtml = format === "html";
  const hasDocumentStringWriter =
    isHtml ||
    format === "markdown" ||
    format === "mdx" ||
    format === "asciidoc" ||
    format === "txt";
  const isOffice = Boolean(inferSupportedOfficeTranslationFileFormat(input.sourcePath));
  // With `approvedOnly`, a document is written from its approved strings, never the saved file.
  // A pseudo-translation is never a saved file.
  const usesSavedFile = !pseudo && !(approvedOnly && (hasDocumentStringWriter || isOffice));

  // A saved file variant is a translation in itself; everything else needs a translated string.
  if (
    input.skipUntranslatedFiles &&
    !pseudo &&
    !(usesSavedFile && (await loadFileVariant())) &&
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
    pseudo,
  };

  const variantDownload = (variant: ProjectFileVariantDownload) =>
    file(
      variant.body,
      variant.contentType,
      fileVariantDownloadName({
        sourcePath: input.sourcePath,
        locale: localeCode,
        storedFilename: variant.storedFilename,
      }),
      { sandbox: true },
    );

  // An Office file saved for the locale is its translation until a string is translated: written
  // from its strings, the file would be the source again.
  if (isOffice && usesSavedFile) {
    const savedFile = await loadFileVariant();
    if (savedFile) {
      if (!(await hasTranslatedStrings({ ...stringOptions, approvedOnly }))) {
        return variantDownload(savedFile);
      }
      await savedFile.body.cancel().catch(() => undefined);
      fileVariantLoad = null;
    }
  }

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
    // - When `approvedOnly` is set on a document with a string writer, always build from
    //   approved strings so an unapproved saved job file is never served.
    // - For HTML, any edit/import after the saved file always wins so corrections are never
    //   masked when one or more keys are untranslated or rejected.
    // - For other documents (Markdown/MDX/AsciiDoc/TXT), strings win once they changed after
    //   the saved file and cover the document (preserving regenerated whole-file variants).
    const htmlImportSettings = isHtml
      ? normalizeImportSettings(sourceFile.importSettings).html
      : null;
    const htmlExcludedElements = htmlImportSettings?.excludedElements;
    const htmlExcludedAttributes = htmlImportSettings?.excludedAttributes;
    const fileVariant = usesSavedFile ? await loadFileVariant() : null;
    if (fileVariant) {
      const stringsChanged = await documentStringsChangedSince({
        ...scope,
        repositorySourceFileId: sourceFile.id,
        targetLocale: input.locale,
        since: fileVariant.savedAt,
      });
      const stringsWin =
        stringsChanged &&
        (isHtml ||
          (await documentStringsCoverDocument({
            ...scope,
            repositorySourceFileId: sourceFile.id,
            targetLocale: input.locale,
            approvedTranslationsOnly: approvedOnly,
          })));
      if (!stringsWin) {
        return variantDownload(fileVariant);
      }
    }

    const written = await writeDocumentFromStrings({
      ...stringOptions,
      htmlExcludedElements,
      htmlExcludedAttributes,
    });
    if (written && isOk(written)) {
      await fileVariant?.body.cancel().catch(() => undefined);
      return file(written.value.content, written.value.contentType);
    }
    // The saved file is still a translation of the document, if an older one.
    if (fileVariant) {
      return variantDownload(fileVariant);
    }
    if (written && isErr(written)) {
      return err(written.error);
    }
    return err({ code: "file_variant_not_found" });
  }

  if (isWrittenInSourceFormat(input.sourcePath)) {
    // String files are written into their source file, keeping its format, nesting and key
    // order. There is no flat JSON fallback: a file that cannot be written that way fails.
    const sourceFormatDownload = await loadProjectSourceFormatTranslationDownload({
      ...stringOptions,
      fileStorageAdapter: input.fileStorageAdapter,
      skipUntranslatedStrings,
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
    pseudo,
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
