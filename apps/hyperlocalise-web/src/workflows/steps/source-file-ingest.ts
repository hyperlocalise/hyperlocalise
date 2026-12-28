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
import type { ProjectSourceStringEntry } from "@/api/routes/project/project.schema";
import type { HlEntriesPayload } from "@/lib/projects/files/hl-entries";

export async function claimSourceFileIngestStep(input: {
  sourceFileVersionId: string;
  organizationId: string;
  workflowRunId: string;
}) {
  "use step";
  const { claimSourceFileIngest } = await import("@/lib/projects/files/source-file-ingest");
  return claimSourceFileIngest(input);
}

export async function getStoredFileMetadataStep(fileId: string, organizationId: string) {
  "use step";
  const { and, eq } = await import("drizzle-orm");
  const { db, schema } = await import("@/lib/database/client");

  const [file] = await db
    .select({
      id: schema.storedFiles.id,
      filename: schema.storedFiles.filename,
    })
    .from(schema.storedFiles)
    .where(
      and(eq(schema.storedFiles.id, fileId), eq(schema.storedFiles.organizationId, organizationId)),
    )
    .limit(1);

  if (!file) {
    throw new Error(`stored file ${fileId} not found`);
  }

  return file;
}

export async function createSourceIngestSandboxStep() {
  "use step";
  const { createTranslationSandbox } = await import("@/lib/translation/sandbox");
  return createTranslationSandbox();
}

export async function prepareSourceIngestSandboxStep(sandboxId: string) {
  "use step";
  const { prepareSandbox } = await import("@/lib/translation/sandbox");
  return prepareSandbox(sandboxId);
}

/**
 * Writes a stored file into the sandbox. The content is read here, not passed in, because a
 * workflow saves every step's input and result, and stops at 50 MB.
 */
export async function writeSourceIngestFileStep(
  sandboxId: string,
  filename: string,
  storedFile: { id: string; organizationId: string },
  /** For a source file: `hl entries` then reads an XLIFF file's source text, not its targets. */
  options?: { sourceTextOnly?: boolean },
): Promise<{ unreadableText: boolean }> {
  "use step";
  const { getStoredFileContentStep } = await import("./translation-job");
  const { writeFileToSandbox } = await import("@/lib/translation/sandbox");
  const { isXliffFilename, removeXliffTargets } =
    await import("@/lib/projects/files/bilingual-file-inspection");
  const { isUnreadableTextFile, withoutGettextByteOrderMark } =
    await import("@/lib/projects/files/text-file-encoding");
  const content = await getStoredFileContentStep(storedFile.id, storedFile.organizationId);
  await writeFileToSandbox(
    sandboxId,
    filename,
    options?.sourceTextOnly && isXliffFilename(filename)
      ? removeXliffTargets(content)
      : withoutGettextByteOrderMark(filename, content),
  );
  return { unreadableText: isUnreadableTextFile(filename, content) };
}

/** Reads the source text of a Trados or memoQ file, which the sandbox's `hl` can't. */
export async function extractBilingualDocumentEntriesStep(input: {
  organizationId: string;
  storedFileId: string;
  sourcePath: string;
}): Promise<HlEntriesPayload> {
  "use step";
  const { getStoredFileContentStep } = await import("./translation-job");
  const { readBilingualDocument } = await import("@/lib/projects/files/bilingual-document");
  const content = await getStoredFileContentStep(input.storedFileId, input.organizationId);
  const { entries } = await readBilingualDocument({ filename: input.sourcePath, content });
  return entries;
}

/** Reads a workbook with its page headers and footers, which the sandbox's `hl` leaves out. */
export async function extractWorkbookWithHeadersFootersStep(input: {
  organizationId: string;
  projectId: string;
  storedFileId: string;
  /** Set for a translated copy of the source. */
  targetLocale?: string;
  importSettings: import("@/lib/projects/files/source-file-import-settings-schema").RepositorySourceFileImportSettings;
}): Promise<HlEntriesPayload> {
  "use step";
  const { getStoredFileContentStep } = await import("./translation-job");
  const { readWorkbookWithHeadersFooters } =
    await import("@/lib/projects/files/excel-headers-footers");
  const [content, sourceLocale] = await Promise.all([
    getStoredFileContentStep(input.storedFileId, input.organizationId),
    getProjectSourceLocaleStep(input),
  ]);
  return readWorkbookWithHeadersFooters({
    content,
    sourceLocale,
    importSettings: input.importSettings,
    ...(input.targetLocale ? { targetLocale: input.targetLocale } : {}),
  });
}

/** Reads a Word or PowerPoint file, or a translated copy of it, with its picture descriptions. */
export async function extractOfficeWithAltTextStep(input: {
  organizationId: string;
  storedFileId: string;
  sourcePath: string;
  importSettings: import("@/lib/projects/files/source-file-import-settings-schema").RepositorySourceFileImportSettings;
}): Promise<HlEntriesPayload> {
  "use step";
  const { getStoredFileContentStep } = await import("./translation-job");
  const { readOfficeWithAltText } = await import("@/lib/projects/files/office-alt-text");
  return readOfficeWithAltText({
    content: await getStoredFileContentStep(input.storedFileId, input.organizationId),
    sourcePath: input.sourcePath,
    importSettings: input.importSettings,
  });
}

/** Returns "scanned_pdf" for a PDF of scanned pages, which has no text for the CLI to extract. */
export async function extractSourceIngestEntriesStep(
  sandboxId: string,
  filePath: string,
  options?: {
    srx?: string;
    sourceLocale?: string;
    locale?: string;
    importSettingsPath?: string;
    /** The file is not UTF-8: refuse it when a string lost letters, instead of saving it. */
    unreadableText?: boolean;
  },
): Promise<HlEntriesPayload | "scanned_pdf"> {
  "use step";
  const { extractSandboxEntries } = await import("@/lib/translation/sandbox");
  const extract = (importSettingsPath?: string) =>
    extractSandboxEntries(sandboxId, filePath, {
      srx: options?.srx,
      sourceLocale: options?.sourceLocale,
      locale: options?.locale,
      importSettingsPath,
    });
  let result = await extract(options?.importSettingsPath);
  // Filters that read nothing keep the unfiltered reading, so a mistyped include never empties
  // the file and deletes its strings. CLI releases before 1.17.0 return no entries instead.
  if (result.ok && options?.importSettingsPath && Object.keys(result.entries).length === 0) {
    result = await extract();
  }
  const { hasLostCharacters, NOT_UTF8_REASON } =
    await import("@/lib/projects/files/text-file-encoding");
  if (options?.unreadableText && (!result.ok || hasLostCharacters(result.entries))) {
    const { PARSER_ERROR_MARKER } = await import("@/lib/projects/files/cli-parser-failure-reason");
    throw new Error(
      `failed to extract entries for ${filePath}: ${PARSER_ERROR_MARKER}${NOT_UTF8_REASON}`,
    );
  }
  if (!result.ok) {
    const { isScannedPdfCliOutput } = await import("@/lib/projects/files/scanned-pdf-entries");
    if (isScannedPdfCliOutput(result.output)) {
      return "scanned_pdf";
    }
    const { cliParserFailureReason, PARSER_ERROR_MARKER } =
      await import("@/lib/projects/files/cli-parser-failure-reason");
    const reason = cliParserFailureReason(result.output);
    throw new Error(
      `failed to extract entries for ${filePath}: exitCode=${result.exitCode}` +
        (reason ? `; ${PARSER_ERROR_MARKER}${reason}` : ""),
    );
  }
  return result.entries;
}

/**
 * Writes the file's import settings into the sandbox for `hl entries` and `hl run`, and returns
 * their sandbox path, or null when the settings for the file's format are not active.
 */
export async function writeImportSettingsStep(
  sandboxId: string,
  sourcePath: string,
  settings:
    | import("@/lib/projects/files/source-file-import-settings-schema").RepositorySourceFileImportSettings
    | null,
): Promise<string | null> {
  "use step";
  const { cliImportSettings, IMPORT_SETTINGS_SANDBOX_FILENAME } =
    await import("@/lib/projects/files/import-settings-cli");
  const cliSettings = cliImportSettings(sourcePath, settings);
  if (!cliSettings) {
    return null;
  }
  const { writeFileToSandbox } = await import("@/lib/translation/sandbox");
  await writeFileToSandbox(
    sandboxId,
    IMPORT_SETTINGS_SANDBOX_FILENAME,
    Buffer.from(JSON.stringify(cliSettings), "utf8"),
  );
  return IMPORT_SETTINGS_SANDBOX_FILENAME;
}

export async function loadSourceFileSegmentationStep(input: {
  organizationId: string;
  projectId: string;
  repositorySourceFileId: string;
}) {
  "use step";
  const { loadSegmentationForIngest } =
    await import("@/lib/projects/files/source-file-segmentation");
  return loadSegmentationForIngest(input);
}

export async function loadSourceFileImportSettingsStep(input: {
  organizationId: string;
  projectId: string;
  repositorySourceFileId: string;
}) {
  "use step";
  const { loadImportSettingsForIngest } =
    await import("@/lib/projects/files/source-file-import-settings");
  return loadImportSettingsForIngest(input);
}

/** Saved import settings for `sourcePath` on its branch, or null when the file has none. */
export async function loadSourceFileImportSettingsByPathStep(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  branchName?: string | null;
}) {
  "use step";
  const { getRepositorySourceFileImportSettings } =
    await import("@/lib/projects/files/source-file-import-settings");
  const saved = await getRepositorySourceFileImportSettings(input);
  return saved?.importSettings ?? null;
}

export async function writeSourceFileSegmentationSrxStep(
  sandboxId: string,
  settings: import("@/lib/projects/files/source-file-segmentation-schema").RepositorySourceFileSegmentationSettings,
) {
  "use step";
  const { resolveSandboxSrxCliSpec } =
    await import("@/lib/projects/files/source-file-segmentation-schema");
  const { writeFileToSandbox } = await import("@/lib/translation/sandbox");
  const resolved = resolveSandboxSrxCliSpec(settings);
  if (resolved.customSandboxPath && resolved.customSandboxContent) {
    await writeFileToSandbox(
      sandboxId,
      resolved.customSandboxPath,
      Buffer.from(resolved.customSandboxContent, "utf8"),
    );
  }
  return { srxFlag: resolved.srxFlag };
}

export async function parseHlEntriesStep(
  extractedEntries: HlEntriesPayload,
): Promise<ProjectSourceStringEntry[]> {
  "use step";
  const { applyIngestKeyLayout } = await import("@/lib/projects/files/ingest-key-layout");
  return applyIngestKeyLayout(extractedEntries);
}

/**
 * Figma plugin uploads keep context, character limits and labels in the stored file's
 * metadata. Puts context and limits on the entries; returns the labels for after reconcile.
 */
export async function applyFigmaKeyMetadataStep(input: {
  storedFileId: string;
  organizationId: string;
  entries: ProjectSourceStringEntry[];
}): Promise<{ entries: ProjectSourceStringEntry[]; tags: string[] }> {
  "use step";
  const { loadFigmaKeyMetadata } = await import("@/lib/figma/figma-key-tags");
  const { mergeFigmaKeyMetadataIntoEntries } = await import("@/lib/figma/figma-key-metadata");
  const metadata = await loadFigmaKeyMetadata(input);
  return {
    entries: mergeFigmaKeyMetadataIntoEntries(input.entries, metadata),
    tags: metadata?.tags ?? [],
  };
}

export async function addFigmaKeyTagsStep(input: {
  organizationId: string;
  projectId: string;
  repositorySourceFileId: string;
  keys: string[];
  tags: string[];
}) {
  "use step";
  const { addTagsToFigmaKeys } = await import("@/lib/figma/figma-key-tags");
  return addTagsToFigmaKeys(input);
}

export async function extractOfficeSourceEntriesStep(input: {
  organizationId: string;
  projectId: string;
  storedFileId: string;
  sourcePath: string;
  excelImportSettings?: import("@/lib/projects/files/source-file-import-settings-schema").ExcelImportSettings;
  officeImportSettings?: import("@/lib/projects/files/source-file-import-settings-schema").OfficeImportSettings;
}): Promise<ProjectSourceStringEntry[]> {
  "use step";
  const { loadProjectOfficeSourceEntries } =
    await import("@/lib/projects/files/office-source-entries");
  const entries = await loadProjectOfficeSourceEntries(input);
  if (!entries.ok) {
    throw new Error(`failed to extract entries from the Office file: ${entries.error.code}`);
  }
  return entries.value;
}

export async function getProjectSourceLocaleStep(input: {
  organizationId: string;
  projectId: string;
}): Promise<string | null> {
  "use step";
  const { getProjectSourceLocale } = await import("@/lib/projects/files/office-source-entries");
  const sourceLocale = await getProjectSourceLocale(input);
  if (!sourceLocale.ok) {
    throw new Error(`project ${input.projectId} not found`);
  }
  return sourceLocale.value;
}

export async function stopSourceIngestSandboxStep(sandboxId: string) {
  "use step";
  const { disposeTranslationSandbox } = await import("@/lib/translation/sandbox");
  return disposeTranslationSandbox(sandboxId);
}

export async function reconcileSourceFileTranslationKeysStep(input: {
  organizationId: string;
  projectId: string;
  repositorySourceFileId: string;
  sourceFileVersionId: string;
  workflowRunId: string;
  entries: ProjectSourceStringEntry[];
  /** Lets positional document keys (HTML, Markdown, AsciiDoc, text, PDF) follow their text. */
  sourcePath?: string;
  /** The stored source file. HTML is read, so split-key translations can move onto sentence keys. */
  storedFileId?: string;
}) {
  "use step";
  const { reconcileSourceFileTranslationKeys } =
    await import("@/lib/projects/files/reconcile-source-file-translation-keys");
  const { sourcePath, storedFileId, ...rest } = input;
  let sourceHtml: string | undefined;
  if (sourcePath && storedFileId) {
    const { isHtmlTranslationSourcePath, utf8FromStoredFileContent } =
      await import("@/lib/projects/files/html-ingest-entries");
    if (isHtmlTranslationSourcePath(sourcePath)) {
      const { getStoredFileContentStep } = await import("./translation-job");
      sourceHtml = utf8FromStoredFileContent(
        await getStoredFileContentStep(storedFileId, input.organizationId),
      );
    }
  }
  return reconcileSourceFileTranslationKeys({
    ...rest,
    ...(sourcePath ? { sourcePath } : {}),
    ...(sourceHtml ? { sourceHtml } : {}),
  });
}

export async function markSourceFileIngestStateStep(input: {
  sourceFileVersionId: string;
  organizationId: string;
  ingestState: "ingested" | "skipped" | "failed";
  ingestError?: string | null;
  ingestWorkflowRunId?: string | null;
  ingestedAt?: Date | null;
  fromIngestingWorkflowRunId?: string;
}) {
  "use step";
  const { markSourceFileIngestState } = await import("@/lib/projects/files/source-file-ingest");
  return markSourceFileIngestState(input);
}

export async function dispatchSourceUploadAutomationsStep(input: {
  organizationId: string;
  projectId: string;
  sourceFileId: string;
  sourceFileVersionId: string;
  sourcePath: string;
  sourceHash?: string | null;
  targetAutomationId?: string;
}) {
  "use step";
  const { dispatchSourceUploadAutomations } =
    await import("@/lib/projects/files/source-file-ingest");
  return dispatchSourceUploadAutomations(input);
}

export async function getProjectTargetLocalesStep(input: {
  organizationId: string;
  projectId: string;
}) {
  "use step";
  const { and, eq } = await import("drizzle-orm");
  const { db, schema } = await import("@/lib/database/client");

  const [project] = await db
    .select({
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, input.projectId),
        eq(schema.projects.organizationId, input.organizationId),
      ),
    )
    .limit(1);

  if (!project) {
    throw new Error(`project ${input.projectId} not found`);
  }

  return project.targetLocales ?? [];
}

export async function ensureImageVariantsForSourceFileStep(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  repositorySourceFileId?: string | null;
  targetLocales: string[];
}) {
  "use step";
  const { ensureImageVariantsForSourceFile } =
    await import("@/lib/projects/files/image-variant-service");
  return ensureImageVariantsForSourceFile(input);
}

export async function markFileVariantsSourceOutdatedStep(input: {
  kind: "image" | "video";
  organizationId: string;
  projectId: string;
  sourcePath: string;
  repositorySourceFileId: string;
  sourceFileVersionId: string;
}) {
  "use step";
  const { markFileVariantsSourceOutdated } =
    await import("@/lib/projects/files/file-variant-source-outdated");
  return markFileVariantsSourceOutdated(input);
}

export async function ensureVideoVariantsForSourceFileStep(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  repositorySourceFileId?: string | null;
  targetLocales: string[];
}) {
  "use step";
  const { ensureVideoVariantsForSourceFile } =
    await import("@/lib/projects/files/video-variant-service");
  return ensureVideoVariantsForSourceFile(input);
}
