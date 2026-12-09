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

export async function writeSourceIngestFileStep(
  sandboxId: string,
  filename: string,
  content: Buffer,
) {
  "use step";
  const { writeFileToSandbox } = await import("@/lib/translation/sandbox");
  return writeFileToSandbox(sandboxId, filename, content);
}

export async function extractSourceIngestEntriesStep(
  sandboxId: string,
  filePath: string,
  options?: { srx?: string; sourceLocale?: string; locale?: string },
) {
  "use step";
  const { extractSandboxEntries } = await import("@/lib/translation/sandbox");
  const result = await extractSandboxEntries(sandboxId, filePath, {
    srx: options?.srx,
    sourceLocale: options?.sourceLocale,
    locale: options?.locale,
  });
  if (!result.ok) {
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
  options?: {
    sourcePath?: string;
    sourceContent?: unknown;
    importSettings?: import("@/lib/projects/files/source-file-import-settings-schema").RepositorySourceFileImportSettings;
  },
): Promise<ProjectSourceStringEntry[]> {
  "use step";
  const { entriesFromHlOutput } = await import("@/lib/projects/files/source-file-ingest");
  const { applyHtmlIngestEntryKeys, utf8FromStoredFileContent } =
    await import("@/lib/projects/files/html-ingest-entries");
  const { applyJsonIngestEntries } = await import("@/lib/projects/files/json-ingest-entries");
  const { importSettingsAreActive, normalizeImportSettings } =
    await import("@/lib/projects/files/source-file-import-settings-schema");
  const sourceText = utf8FromStoredFileContent(options?.sourceContent);
  const settings = normalizeImportSettings(options?.importSettings);
  let payload = extractedEntries;
  if (options?.sourcePath && sourceText) {
    payload = applyHtmlIngestEntryKeys(options.sourcePath, sourceText, payload, {
      excludedElements: settings.html.excludedElements,
      icuSubfilter: settings.html.icuSubfilter,
    });
    if (importSettingsAreActive(settings)) {
      payload = applyJsonIngestEntries(options.sourcePath, sourceText, payload, settings.json);
    }
  }
  if (options?.sourcePath && options.sourceContent && importSettingsAreActive(settings)) {
    const { applyXlsxIngestEntries } = await import("@/lib/projects/files/xlsx-ingest-entries");
    payload = await applyXlsxIngestEntries(
      options.sourcePath,
      options.sourceContent,
      payload,
      settings.excel,
    );
  }
  return entriesFromHlOutput(payload, true);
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
  /** Native HTML source, so split-key translations can move onto sentence keys. */
  sourcePath?: string;
  sourceContent?: unknown;
}) {
  "use step";
  const { reconcileSourceFileTranslationKeys } =
    await import("@/lib/projects/files/reconcile-source-file-translation-keys");
  const { sourcePath, sourceContent, ...rest } = input;
  let sourceHtml: string | undefined;
  if (sourcePath && sourceContent) {
    const { isHtmlTranslationSourcePath, utf8FromStoredFileContent } =
      await import("@/lib/projects/files/html-ingest-entries");
    sourceHtml = isHtmlTranslationSourcePath(sourcePath)
      ? utf8FromStoredFileContent(sourceContent)
      : undefined;
  }
  return reconcileSourceFileTranslationKeys({ ...rest, ...(sourceHtml ? { sourceHtml } : {}) });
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
