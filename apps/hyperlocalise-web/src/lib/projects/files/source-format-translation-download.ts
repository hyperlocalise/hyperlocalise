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
import { basename } from "node:path";

import { and, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db, schema } from "@/lib/database/client";
import { getStoredFileContent } from "@/lib/file-storage/records";
import type { FileStorageAdapter } from "@/lib/file-storage/types";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import type { RenderTranslationFileRequest } from "@/lib/go-svc/go-svc-client.types";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import { createLogger } from "@/lib/log";
import { err, fromThrowableAsync, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { resolvedProjectBranchName } from "@/lib/projects/branches/project-branch-name";
import { isBilingualDocumentFilename } from "@/lib/projects/files/bilingual-file-inspection";
import { findLatestReconciledVersionForFile } from "@/lib/projects/files/source-file-segmentation";
import { applyProjectSourceText } from "@/lib/projects/files/source-text-editing";
import {
  listProjectTranslationKeysForFile,
  loadProjectTranslationsAsPrefilledEntries,
} from "@/lib/projects/translations/project-translation-service";
import {
  inferSupportedTranslationFileFormat,
  isWholeFileTranslationFileFormat,
  type SupportedTranslationFileFormat,
} from "@/lib/translation/file-formats";

const logger = createLogger("source-format-translation-download");

/** Large files take turns in go-svc, for up to 25 seconds. */
const RENDER_TIMEOUT_MS = 65_000;
const SPAN_SOURCE_PAGE_SIZE = 2_000;

/** Key suffix of one sentence of a string that SRX segmentation split at ingest. */
const SRX_SPAN_KEY_PATTERN = /#srx\.\d+$/;

/**
 * Lottie, subtitles and PDF have their own writers. JSON, JSONC and ARB are written into
 * the source file like the other catalogs, keeping its nesting and metadata.
 */
const OWN_DOWNLOAD_FORMATS: ReadonlySet<SupportedTranslationFileFormat> = new Set([
  "lottie",
  "srt",
  "vtt",
  "sbv",
  "pdf",
]);

/** go-svc's limit for the source file, the same as the largest project upload. */
const RENDER_SOURCE_MAX_BYTES = 50 * 1024 * 1024;

/**
 * A file written in its own format, or `unavailable` when it could not be written (no
 * stored source, no keys, or a render that failed). The reason is logged.
 */
export type ProjectSourceFormatTranslationDownload =
  | { kind: "file"; content: Uint8Array; contentType: string; translatedKeyCount: number }
  | { kind: "unavailable" }
  /** `skipUntranslatedStrings` was asked for a format that cannot leave strings out. */
  | { kind: "skip_untranslated_unsupported" };

const UNAVAILABLE: ProjectSourceFormatTranslationDownload = { kind: "unavailable" };

/**
 * JSON and JSONC that cannot be written into their source file still download as JSON,
 * the format they are: the caller's own export, not marked as a fallback.
 */

/** String formats whose writer can leave untranslated strings out (go-svc `skipUntranslated`). */
const SKIP_UNTRANSLATED_EXTENSIONS: ReadonlySet<string> = new Set([
  ".json",
  ".jsonc",
  ".yaml",
  ".yml",
]);

/** Whether `skipUntranslatedStrings` can be honoured for this file. */
export function canSkipUntranslatedStrings(sourcePath: string): boolean {
  const dot = sourcePath.lastIndexOf(".");
  return dot >= 0 && SKIP_UNTRANSLATED_EXTENSIONS.has(sourcePath.slice(dot).toLowerCase());
}

/** Whether a file's translations download written into its stored source file. */
export function isWrittenInSourceFormat(sourcePath: string): boolean {
  const format = inferSupportedTranslationFileFormat(sourcePath);
  return (
    format !== null &&
    !isWholeFileTranslationFileFormat(format) &&
    !OWN_DOWNLOAD_FORMATS.has(format)
  );
}

const keyVersions = alias(schema.repositorySourceFileVersions, "key_versions");
const templateVersions = alias(schema.repositorySourceFileVersions, "template_versions");

/**
 * Keys last read from a version older than the template. Reconciling a version stamps
 * every key it has with that version, in the same transaction that makes it the file's
 * reconciled version, so an older stamp means the template does not have the key: a
 * repository sync hides such keys, with their translations, instead of deleting them.
 * Nothing is left out when the template is not the file's reconciled version (a file
 * never reconciled, or a version reconciled during the download); keys the template lacks
 * then match nothing and the download falls back to JSON.
 */
async function loadKeysOlderThanTemplate(input: {
  organizationId: string;
  projectId: string;
  repositorySourceFileId: string;
  sourceFileVersionId: string;
}): Promise<Set<string>> {
  const rows = await db
    .select({ key: schema.projectTranslationKeys.key })
    .from(schema.projectTranslationKeys)
    .innerJoin(keyVersions, eq(keyVersions.id, schema.projectTranslationKeys.sourceFileVersionId))
    .innerJoin(
      schema.repositorySourceFiles,
      eq(schema.repositorySourceFiles.id, schema.projectTranslationKeys.repositorySourceFileId),
    )
    .innerJoin(templateVersions, eq(templateVersions.id, input.sourceFileVersionId))
    .where(
      and(
        eq(schema.projectTranslationKeys.organizationId, input.organizationId),
        eq(schema.projectTranslationKeys.projectId, input.projectId),
        eq(schema.projectTranslationKeys.repositorySourceFileId, input.repositorySourceFileId),
        eq(schema.repositorySourceFiles.reconciledSourceFileVersionId, input.sourceFileVersionId),
        sql`(${keyVersions.createdAt}, ${keyVersions.id}) < (${templateVersions.createdAt}, ${templateVersions.id})`,
      ),
    );
  return new Set(rows.map((row) => row.key));
}

async function loadSpanSourceTexts(input: {
  organizationId: string;
  projectId: string;
  repositorySourceFileId: string;
  skipKeys: ReadonlySet<string>;
}): Promise<Record<string, string>> {
  const { skipKeys, ...fileInput } = input;
  const sourceSpans: Record<string, string> = {};
  for (let offset = 0; ; offset += SPAN_SOURCE_PAGE_SIZE) {
    const keys = await listProjectTranslationKeysForFile({
      ...fileInput,
      limit: SPAN_SOURCE_PAGE_SIZE,
      offset,
      includeSyncHidden: true,
    });
    for (const key of keys) {
      if (SRX_SPAN_KEY_PATTERN.test(key.key) && !skipKeys.has(key.key)) {
        sourceSpans[key.key] = key.sourceText;
      }
    }
    if (keys.length < SPAN_SOURCE_PAGE_SIZE) {
      return sourceSpans;
    }
  }
}

async function renderWithGoSvc(
  source: Uint8Array,
  request: RenderTranslationFileRequest,
): Promise<{ content: Uint8Array; unmatchedCount: number }> {
  const rendered = await createGoSvcServerClient().translationFile.render(
    { source, request },
    { signal: AbortSignal.timeout(RENDER_TIMEOUT_MS) },
  );
  return {
    content: new Uint8Array(await rendered.blob.arrayBuffer()),
    // go-svc reports, as its warning count, translations whose key the file does not have.
    unmatchedCount: rendered.warningCount,
  };
}

/**
 * Writes a file's translations into its stored source file, in the source file's own
 * format. Untranslated strings keep their source text, with edits made in the project.
 * Resolves to `null` for formats that are not written this way, so callers keep their own
 * export.
 */
export async function loadProjectSourceFormatTranslationDownload(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  fileStorageAdapter?: FileStorageAdapter;
  /** The file's branch; the default branch when left out. */
  branchName?: string | null;
  /** Write a pseudo-translation of the source text instead of the translations. */
  pseudo?: boolean;
  /** Only approved translations; others are written as untranslated. */
  approvedTranslationsOnly?: boolean;
  /** Leave untranslated strings out instead of keeping their source text. */
  skipUntranslatedStrings?: boolean;
}): Promise<ProjectSourceFormatTranslationDownload | null> {
  if (!isWrittenInSourceFormat(input.sourcePath)) {
    return null;
  }
  if (input.skipUntranslatedStrings && !canSkipUntranslatedStrings(input.sourcePath)) {
    return { kind: "skip_untranslated_unsupported" };
  }
  const format = inferSupportedTranslationFileFormat(input.sourcePath);
  const fallbackDownload = UNAVAILABLE;
  const fallBack = (reason: string, details: Record<string, unknown> = {}) => {
    logger.warn(
      {
        organizationId: input.organizationId,
        projectId: input.projectId,
        targetLocale: input.targetLocale,
        format,
        reason,
        ...details,
      },
      "translation file could not be written in its own format",
    );
    return fallbackDownload;
  };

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
    // The JSON download reports a file without strings.
    return fallbackDownload;
  }

  // The keys were extracted from the reconciled version, so that version is the template.
  const sourceFile = await findLatestReconciledVersionForFile({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
    branchName: resolvedProjectBranchName(input.branchName),
  });
  if (!sourceFile?.reconciledSourceFileVersionId) {
    return fallBack("source_version_not_found");
  }
  const [version] = await db
    .select({ storedFileId: schema.repositorySourceFileVersions.storedFileId })
    .from(schema.repositorySourceFileVersions)
    .where(
      and(
        eq(schema.repositorySourceFileVersions.id, sourceFile.reconciledSourceFileVersionId),
        eq(schema.repositorySourceFileVersions.organizationId, input.organizationId),
        eq(schema.repositorySourceFileVersions.projectId, input.projectId),
      ),
    )
    .limit(1);
  if (!version) {
    return fallBack("source_version_not_found");
  }
  const source = await fromThrowableAsync(
    getStoredFileContent({
      organizationId: input.organizationId,
      projectId: input.projectId,
      fileId: version.storedFileId,
      adapter: input.fileStorageAdapter,
    }),
  );
  if (isErr(source)) {
    return fallBack("source_content_unreadable");
  }
  if (source.value.content.byteLength > RENDER_SOURCE_MAX_BYTES) {
    return fallBack("source_too_large", { bytes: source.value.content.byteLength });
  }
  // Untranslated strings keep the template's text, so it must have the source text edited here.
  const { content: template } = await applyProjectSourceText({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
    content: source.value.content,
    repositorySourceFileId: sourceFile.repositorySourceFileId,
  });

  const [project] = await db
    .select({ sourceLocale: schema.projects.sourceLocale })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, input.projectId),
        eq(schema.projects.organizationId, input.organizationId),
      ),
    )
    .limit(1);

  // A dropped key would match nothing, and a dropped sentence would be joined over its
  // string's current translation.
  const droppedKeys = await loadKeysOlderThanTemplate({
    organizationId: input.organizationId,
    projectId: input.projectId,
    repositorySourceFileId: sourceFile.repositorySourceFileId,
    sourceFileVersionId: sourceFile.reconciledSourceFileVersionId,
  });
  const values = Object.fromEntries(
    Object.entries(translations.prefilled).filter(([key]) => !droppedKeys.has(key)),
  );

  const hasSpanTranslations = Object.keys(values).some((key) => SRX_SPAN_KEY_PATTERN.test(key));
  const sourceSpans = hasSpanTranslations
    ? await loadSpanSourceTexts({
        organizationId: input.organizationId,
        projectId: input.projectId,
        repositorySourceFileId: sourceFile.repositorySourceFileId,
        skipKeys: droppedKeys,
      })
    : {};

  const rendered = await fromThrowableAsync(
    renderWithGoSvc(template, {
      // Ingest reads the file under its base name, which decides some layouts (a bare
      // `strings.xml` is an Android resource), so the writer gets the same name.
      sourcePath: basename(input.sourcePath),
      sourceLocale: project?.sourceLocale ?? "",
      targetLocale: input.targetLocale,
      values,
      sourceSpans,
      ...(input.skipUntranslatedStrings ? { skipUntranslated: true } : {}),
      // A pseudo-translation is approved by nobody.
      ...(isBilingualDocumentFilename(input.sourcePath) && !input.pseudo
        ? { approvedKeys: translations.approvedKeys }
        : {}),
    }),
  );
  if (isErr(rendered)) {
    // Covers a go-svc without this route yet (mid-deploy or rolled back), one that cannot
    // be reached, and a source file its writer rejects.
    const error = rendered.error;
    if (error instanceof GoSvcClientError && error.code === "skip_untranslated_unsupported") {
      return { kind: "skip_untranslated_unsupported" };
    }
    return fallBack("render_failed", {
      status: error instanceof GoSvcClientError ? error.status : null,
      code: error instanceof GoSvcClientError ? error.code : null,
      // The client wraps a timeout as a network error; its cause says which it was.
      causeName:
        error instanceof Error && error.cause instanceof Error
          ? error.cause.name
          : error instanceof Error
            ? error.name
            : null,
    });
  }

  // A translation whose key the file does not have (a string added outside an upload, such
  // as through the public API, or keys read from another version) is left out: the file
  // holds only its own keys. The count is logged so a mismatch can be traced.
  if (rendered.value.unmatchedCount > 0) {
    logger.info(
      {
        organizationId: input.organizationId,
        projectId: input.projectId,
        targetLocale: input.targetLocale,
        format,
        unmatchedCount: rendered.value.unmatchedCount,
      },
      "translations without a key in the source file were left out of the download",
    );
  }

  return {
    kind: "file",
    content: rendered.value.content,
    contentType: source.value.file.contentType || "application/octet-stream",
    translatedKeyCount: translations.translatedKeyCount,
  };
}

/** Why `renderSourceFormatTranslationFile` wrote nothing; the cause is logged. */
export type SourceFormatRenderError = { code: "source_too_large" } | { code: "render_failed" };

/**
 * Writes `values` (translated text by key) into the given source file's bytes, in its own
 * format, for a repository delivery that builds a language file from the source at the commit
 * it read. Keys the values lack stay as the source has them, so a caller that wants a
 * language file's existing text kept passes it in `values`. SRX sentence keys are joined
 * against the file's stored source spans.
 */
export async function renderSourceFormatTranslationFile(input: {
  organizationId: string;
  projectId: string;
  /** The file's path in the project; its base name picks the layout, as at ingest. */
  sourcePath: string;
  source: Uint8Array;
  sourceLocale: string;
  targetLocale: string;
  values: Record<string, string>;
}): Promise<Result<{ content: Uint8Array; unmatchedCount: number }, SourceFormatRenderError>> {
  if (input.source.byteLength > RENDER_SOURCE_MAX_BYTES) {
    return err({ code: "source_too_large" });
  }
  let sourceSpans: Record<string, string> = {};
  if (Object.keys(input.values).some((key) => SRX_SPAN_KEY_PATTERN.test(key))) {
    const sourceFile = await findLatestReconciledVersionForFile({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath: input.sourcePath,
    });
    if (sourceFile) {
      sourceSpans = await loadSpanSourceTexts({
        organizationId: input.organizationId,
        projectId: input.projectId,
        repositorySourceFileId: sourceFile.repositorySourceFileId,
        skipKeys: new Set(),
      });
    }
  }
  const rendered = await fromThrowableAsync(
    renderWithGoSvc(input.source, {
      sourcePath: basename(input.sourcePath),
      sourceLocale: input.sourceLocale,
      targetLocale: input.targetLocale,
      values: input.values,
      sourceSpans,
    }),
  );
  if (isErr(rendered)) {
    const error = rendered.error;
    logger.warn(
      {
        organizationId: input.organizationId,
        projectId: input.projectId,
        targetLocale: input.targetLocale,
        format: inferSupportedTranslationFileFormat(input.sourcePath),
        status: error instanceof GoSvcClientError ? error.status : null,
        code: error instanceof GoSvcClientError ? error.code : null,
      },
      "translation file could not be rendered in its own format",
    );
    return err({ code: "render_failed" });
  }
  return ok(rendered.value);
}
