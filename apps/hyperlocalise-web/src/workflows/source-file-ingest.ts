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
import { getWorkflowMetadata } from "workflow";

import {
  inferSupportedTranslationFileFormat,
  isBinaryTranslationFileFormat,
  isDocumentTranslationFileFormat,
  isImageTranslationFileFormat,
  isOfficeTranslationFileFormat,
  isPdfTranslationFileFormat,
  isSegmentedSpreadsheetTranslationFileFormat,
  isVideoTranslationFileFormat,
} from "@/lib/translation/file-formats";
import { sandboxEntriesLocaleOptions } from "@/lib/translation/sandbox-cli-release";
import { sandboxCliParsesOffice } from "@/lib/translation/sandbox-cli-version";
import { errorLogFieldsWithoutMessage } from "@/lib/safe-error-log-fields";
import type { SourceFileIngestEventData } from "@/lib/workflow/types";
import { isFigmaPluginSourcePath } from "@/lib/figma/figma-key-metadata";
import { isBilingualDocumentFilename } from "@/lib/projects/files/bilingual-file-inspection";
import {
  readsExcelHeadersFooters,
  readsOfficeAltText,
} from "@/lib/projects/files/source-file-import-settings-schema";
import { scannedPdfEntries } from "@/lib/projects/files/scanned-pdf-entries";
import { PARSER_ERROR_MARKER } from "@/lib/projects/files/cli-parser-failure-reason";
import {
  addFigmaKeyTagsStep,
  applyFigmaKeyMetadataStep,
  claimSourceFileIngestStep,
  createSourceIngestSandboxStep,
  dispatchSourceUploadAutomationsStep,
  ensureImageVariantsForSourceFileStep,
  ensureVideoVariantsForSourceFileStep,
  extractBilingualDocumentEntriesStep,
  extractSourceIngestEntriesStep,
  extractOfficeWithAltTextStep,
  extractWorkbookWithHeadersFootersStep,
  extractOfficeSourceEntriesStep,
  getProjectSourceLocaleStep,
  getProjectTargetLocalesStep,
  getStoredFileMetadataStep,
  markFileVariantsSourceOutdatedStep,
  markSourceFileIngestStateStep,
  parseHlEntriesStep,
  prepareSourceIngestSandboxStep,
  stopSourceIngestSandboxStep,
  reconcileSourceFileTranslationKeysStep,
  writeSourceIngestFileStep,
  loadSourceFileSegmentationStep,
  loadSourceFileImportSettingsStep,
  writeImportSettingsStep,
  writeSourceFileSegmentationSrxStep,
} from "./steps/source-file-ingest";
import { readScannedPdf } from "./steps/scanned-pdf";
import { getStoredFileContentStep } from "./steps/translation-job";

function sanitizeSandboxFilename(filename: string): string {
  return filename.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function basename(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  const lastSlash = normalized.lastIndexOf("/");
  return lastSlash === -1 ? normalized : normalized.slice(lastSlash + 1);
}

function userFacingIngestFailureReason(error: unknown): string {
  const message = error instanceof Error ? error.message : "source file ingest failed";
  if (
    message.includes("hyperlocalise CLI installation failed") ||
    message.includes("sandbox tool installation failed")
  ) {
    return "failed to prepare the translation parser environment";
  }
  if (message.includes("failed to extract entries")) {
    const parserErrorAt = message.indexOf(PARSER_ERROR_MARKER);
    if (parserErrorAt !== -1) {
      const reason = message.slice(parserErrorAt + PARSER_ERROR_MARKER.length).trim();
      if (reason) {
        return `the file could not be parsed: ${reason}`;
      }
    }
    return "the file format could not be parsed into translation keys";
  }
  return message;
}

export async function sourceFileIngestWorkflow(event: SourceFileIngestEventData) {
  "use workflow";

  const { workflowRunId } = getWorkflowMetadata();
  const claim = await claimSourceFileIngestStep({
    sourceFileVersionId: event.sourceFileVersionId,
    organizationId: event.organizationId,
    workflowRunId,
  });

  if (!claim) {
    return { status: "skipped" as const, reason: "not_claimable" };
  }

  let sandboxId: string | null = null;
  let ingestCompleted = false;

  try {
    const storedFile = await getStoredFileMetadataStep(event.storedFileId, event.organizationId);

    const repositorySourceFileId = claim.repositorySourceFileId;
    if (!repositorySourceFileId) {
      throw new Error(`repository source file not found for ${event.sourcePath}`);
    }

    const inferredFormat = inferSupportedTranslationFileFormat(event.sourcePath);
    const isBinary = Boolean(inferredFormat && isBinaryTranslationFileFormat(inferredFormat));
    const isDocument = Boolean(inferredFormat && isDocumentTranslationFileFormat(inferredFormat));
    const isOffice = Boolean(inferredFormat && isOfficeTranslationFileFormat(inferredFormat));
    const isPdf = Boolean(inferredFormat && isPdfTranslationFileFormat(inferredFormat));
    const isSpreadsheet = Boolean(
      inferredFormat && isSegmentedSpreadsheetTranslationFileFormat(inferredFormat),
    );
    // The CLI never reads .xls, so legacy workbooks are always keyed in-process.
    const officeParsedInSandbox = isOffice && inferredFormat !== "xls" && sandboxCliParsesOffice();
    if ((isBinary || isDocument) && !officeParsedInSandbox) {
      const targetLocales = await getProjectTargetLocalesStep({
        organizationId: event.organizationId,
        projectId: event.projectId,
      });

      if (inferredFormat && isVideoTranslationFileFormat(inferredFormat)) {
        const stored = await getStoredFileContentStep(event.storedFileId, event.organizationId);
        const { assertMp4DurationSupported } = await import("@/lib/translation/mp4-duration");
        const duration = assertMp4DurationSupported(stored);
        if (!duration.ok) {
          throw new Error(duration.error.code);
        }

        await ensureVideoVariantsForSourceFileStep({
          organizationId: event.organizationId,
          projectId: event.projectId,
          sourcePath: event.sourcePath,
          repositorySourceFileId,
          targetLocales,
        });
      } else if (
        inferredFormat &&
        (isImageTranslationFileFormat(inferredFormat) ||
          isDocumentTranslationFileFormat(inferredFormat))
      ) {
        await ensureImageVariantsForSourceFileStep({
          organizationId: event.organizationId,
          projectId: event.projectId,
          sourcePath: event.sourcePath,
          repositorySourceFileId,
          targetLocales,
        });
      }

      // Reading a file again after its settings change is not a new source image or video.
      if (
        inferredFormat &&
        (isImageTranslationFileFormat(inferredFormat) ||
          isVideoTranslationFileFormat(inferredFormat)) &&
        !event.reingest
      ) {
        await markFileVariantsSourceOutdatedStep({
          kind: isVideoTranslationFileFormat(inferredFormat) ? "video" : "image",
          organizationId: event.organizationId,
          projectId: event.projectId,
          sourcePath: event.sourcePath,
          repositorySourceFileId,
          sourceFileVersionId: event.sourceFileVersionId,
        });
      }

      if (isOffice) {
        const importSettings = await loadSourceFileImportSettingsStep({
          organizationId: event.organizationId,
          projectId: event.projectId,
          repositorySourceFileId,
        });
        const entries = await extractOfficeSourceEntriesStep({
          organizationId: event.organizationId,
          projectId: event.projectId,
          storedFileId: event.storedFileId,
          sourcePath: event.sourcePath,
          excelImportSettings: importSettings.excel,
          officeImportSettings: importSettings.office,
        });
        const reconciliation = await reconcileSourceFileTranslationKeysStep({
          organizationId: event.organizationId,
          projectId: event.projectId,
          repositorySourceFileId,
          sourceFileVersionId: event.sourceFileVersionId,
          workflowRunId,
          entries,
        });

        ingestCompleted = true;
        if (reconciliation.status === "superseded") {
          return { status: "skipped" as const, reason: "superseded" };
        }

        if (!event.reingest) {
          await dispatchSourceUploadAutomationsStep({
            organizationId: event.organizationId,
            projectId: event.projectId,
            sourceFileId: event.storedFileId,
            sourceFileVersionId: event.sourceFileVersionId,
            sourcePath: event.sourcePath,
            sourceHash: claim.sourceHash,
            targetAutomationId: event.targetAutomationId,
          });
        }

        return {
          status: "ingested" as const,
          importedKeyCount: entries.length,
        };
      }

      if (isBinary) {
        await markSourceFileIngestStateStep({
          sourceFileVersionId: event.sourceFileVersionId,
          organizationId: event.organizationId,
          ingestState: "ingested",
          ingestWorkflowRunId: workflowRunId,
          ingestedAt: new Date(),
          fromIngestingWorkflowRunId: workflowRunId,
        });

        ingestCompleted = true;
        if (!event.reingest) {
          await dispatchSourceUploadAutomationsStep({
            organizationId: event.organizationId,
            projectId: event.projectId,
            sourceFileId: event.storedFileId,
            sourceFileVersionId: event.sourceFileVersionId,
            sourcePath: event.sourcePath,
            sourceHash: claim.sourceHash,
            targetAutomationId: event.targetAutomationId,
          });
        }

        return {
          status: "ingested" as const,
          importedKeyCount: 0,
        };
      }
    }

    // Some settings of an Office file are ones the sandbox's CLI does not know.
    const officeImportSettings =
      isOffice && inferredFormat !== "xls"
        ? await loadSourceFileImportSettingsStep({
            organizationId: event.organizationId,
            projectId: event.projectId,
            repositorySourceFileId,
          })
        : null;

    let extractedEntries: Awaited<ReturnType<typeof extractSourceIngestEntriesStep>>;
    if (isBilingualDocumentFilename(event.sourcePath)) {
      extractedEntries = await extractBilingualDocumentEntriesStep({
        organizationId: event.organizationId,
        storedFileId: event.storedFileId,
        sourcePath: event.sourcePath,
      });
    } else if (
      officeImportSettings &&
      readsExcelHeadersFooters(event.sourcePath, officeImportSettings)
    ) {
      extractedEntries = await extractWorkbookWithHeadersFootersStep({
        organizationId: event.organizationId,
        projectId: event.projectId,
        storedFileId: event.storedFileId,
        importSettings: officeImportSettings,
      });
    } else if (officeImportSettings && readsOfficeAltText(event.sourcePath, officeImportSettings)) {
      extractedEntries = await extractOfficeWithAltTextStep({
        organizationId: event.organizationId,
        storedFileId: event.storedFileId,
        sourcePath: event.sourcePath,
        importSettings: officeImportSettings,
      });
    } else {
      const inputFilename = sanitizeSandboxFilename(
        basename(event.sourcePath) || storedFile.filename,
      );
      ({ sandboxId } = await createSourceIngestSandboxStep());

      await prepareSourceIngestSandboxStep(sandboxId);
      const written = await writeSourceIngestFileStep(
        sandboxId,
        inputFilename,
        { id: event.storedFileId, organizationId: event.organizationId },
        { sourceTextOnly: true },
      );

      const importSettings =
        officeImportSettings ??
        (await loadSourceFileImportSettingsStep({
          organizationId: event.organizationId,
          projectId: event.projectId,
          repositorySourceFileId,
        }));
      // Import settings are applied by `hl entries` itself, for JSON, HTML and Excel alike.
      const importSettingsPath = await writeImportSettingsStep(
        sandboxId,
        event.sourcePath,
        importSettings,
      );
      const importSettingsOptions = importSettingsPath ? { importSettingsPath } : {};
      let extractOptions: Parameters<typeof extractSourceIngestEntriesStep>[2];
      if (isSpreadsheet) {
        // Workbook keys address cells, so SRX spans would not map back onto the sheet.
        const sourceLocale = await getProjectSourceLocaleStep({
          organizationId: event.organizationId,
          projectId: event.projectId,
        });
        extractOptions = {
          ...sandboxEntriesLocaleOptions(inputFilename, sourceLocale),
          ...importSettingsOptions,
        };
      } else if (isOffice || isPdf) {
        // Document, slide, and PDF block keys address layout units, so SRX spans would not map back.
        extractOptions = {};
      } else {
        const segmentation = await loadSourceFileSegmentationStep({
          organizationId: event.organizationId,
          projectId: event.projectId,
          repositorySourceFileId,
        });
        const srxSandbox = await writeSourceFileSegmentationSrxStep(sandboxId, segmentation);
        extractOptions = { srx: srxSandbox.srxFlag, ...importSettingsOptions };
      }

      extractedEntries = await extractSourceIngestEntriesStep(
        sandboxId,
        inputFilename,
        written?.unreadableText ? { ...extractOptions, unreadableText: true } : extractOptions,
      );
      if (extractedEntries === "scanned_pdf") {
        const scan = await readScannedPdf({
          organizationId: event.organizationId,
          projectId: event.projectId,
          storedFileId: event.storedFileId,
        });
        if (!scan.ok) {
          throw new Error(scan.reason);
        }
        extractedEntries = scannedPdfEntries(scan.pages);
      }
    }
    let entries = await parseHlEntriesStep(extractedEntries);
    let figmaTags: string[] = [];
    if (isFigmaPluginSourcePath(event.sourcePath)) {
      ({ entries, tags: figmaTags } = await applyFigmaKeyMetadataStep({
        storedFileId: event.storedFileId,
        organizationId: event.organizationId,
        entries,
      }));
    }

    const reconciliation = await reconcileSourceFileTranslationKeysStep({
      organizationId: event.organizationId,
      projectId: event.projectId,
      repositorySourceFileId,
      sourceFileVersionId: event.sourceFileVersionId,
      workflowRunId,
      entries,
      // The path lets positional document keys follow their text.
      sourcePath: event.sourcePath,
      storedFileId: event.storedFileId,
    });

    ingestCompleted = true;
    if (reconciliation.status === "superseded") {
      return { status: "skipped" as const, reason: "superseded" };
    }

    if (figmaTags.length > 0) {
      await addFigmaKeyTagsStep({
        organizationId: event.organizationId,
        projectId: event.projectId,
        repositorySourceFileId,
        keys: entries.map((entry) => entry.key),
        tags: figmaTags,
      });
    }

    if (!event.reingest) {
      await dispatchSourceUploadAutomationsStep({
        organizationId: event.organizationId,
        projectId: event.projectId,
        sourceFileId: event.storedFileId,
        sourceFileVersionId: event.sourceFileVersionId,
        sourcePath: event.sourcePath,
        sourceHash: claim.sourceHash,
        targetAutomationId: event.targetAutomationId,
      });
    }

    return {
      status: "ingested" as const,
      importedKeyCount: entries.length,
    };
  } catch (error) {
    const reason = userFacingIngestFailureReason(error);
    console.error("[source-file-ingest] ingest failed", {
      sourceFileVersionId: event.sourceFileVersionId,
      organizationId: event.organizationId,
      workflowRunId,
      ingestCompleted,
      ...errorLogFieldsWithoutMessage(error),
    });

    if (!ingestCompleted)
      await markSourceFileIngestStateStep({
        sourceFileVersionId: event.sourceFileVersionId,
        organizationId: event.organizationId,
        ingestState: "failed",
        ingestError: reason,
        ingestWorkflowRunId: workflowRunId,
        fromIngestingWorkflowRunId: workflowRunId,
      });

    throw error;
  } finally {
    if (sandboxId) {
      await stopSourceIngestSandboxStep(sandboxId).catch(() => undefined);
    }
  }
}
