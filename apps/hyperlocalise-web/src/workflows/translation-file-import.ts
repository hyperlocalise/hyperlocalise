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
import { sleep } from "workflow";

import {
  inferSupportedOfficeTranslationFileFormat,
  inferSupportedSegmentedSpreadsheetTranslationFileFormat,
} from "@/lib/translation/file-formats";
import { sandboxCliParsesOffice } from "@/lib/translation/sandbox-cli-version";
import {
  isBilingualDocumentFilename,
  isXliffFilename,
} from "@/lib/projects/files/bilingual-file-inspection";
import {
  readsWorkbookThroughGoSvc,
  readsOfficeAltText,
} from "@/lib/projects/files/source-file-import-settings-schema";
import { NOT_UTF8_REASON } from "@/lib/projects/files/text-file-encoding";
import { isYamlFilename, yamlLocaleRootAliases } from "@/lib/projects/files/yaml-locale-root";
import type { TranslationFileImportState } from "@/lib/projects/files/translation-file-import-state";
import { errorLogFieldsWithoutMessage } from "@/lib/safe-error-log-fields";
import type { TranslationFileImportEventData } from "@/lib/workflow/types";
import {
  createSourceIngestSandboxStep,
  getProjectSourceLocaleStep,
  getStoredFileMetadataStep,
  extractOfficeWithAltTextStep,
  extractWorkbookStringsStep,
  loadSourceFileImportSettingsByPathStep,
  prepareSourceIngestSandboxStep,
  stopSourceIngestSandboxStep,
  writeImportSettingsStep,
  writeSourceIngestFileStep,
} from "./steps/source-file-ingest";
import {
  enqueueFileTranslationsImportedActivityStep,
  extractTranslationImportEntriesStep,
  extractOfficeTranslationImportEntriesStep,
  getSourceIngestReadinessStep,
  importBilingualDocumentStep,
  importTranslationsFromEntriesStep,
  readXliffUnitKeyAliasesStep,
  readYamlSourceLocaleRootStep,
  recordTranslationFileImportStateStep,
} from "./steps/translation-file-import";

/** How often an import checks whether the source file's keys are ready. */
const SOURCE_INGEST_POLL_INTERVAL_MS = 5_000;
/** Checks before an import gives up waiting for its source: ten minutes. */
const SOURCE_INGEST_MAX_POLLS = 120;

function sanitizeSandboxFilename(filename: string): string {
  return filename.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function basename(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  const lastSlash = normalized.lastIndexOf("/");
  return lastSlash === -1 ? normalized : normalized.slice(lastSlash + 1);
}

export async function translationFileImportWorkflow(event: TranslationFileImportEventData) {
  "use workflow";

  try {
    // A file uploaded with its translations is still being read when the import starts.
    const readiness = await waitForSourceIngest(event);
    if (readiness !== "ready") {
      const error = readiness === "failed" ? "source_ingest_failed" : "source_ingest_timeout";
      await recordState(event, { status: "failed", error });
      return { status: "failed" as const, reason: error };
    }

    await recordState(event, { status: "importing" });
    return await extractAndImport(event);
  } catch (error) {
    console.error("[translation-file-import] import failed", {
      storedFileId: event.storedFileId,
      targetLocale: event.targetLocale,
      projectId: event.projectId,
      organizationId: event.organizationId,
      ...errorLogFieldsWithoutMessage(error),
    });
    const notUtf8 = error instanceof Error && error.message.includes(NOT_UTF8_REASON);
    await recordState(event, {
      status: "failed",
      error: notUtf8 ? "file_not_utf8" : "import_failed",
    }).catch(() => undefined);
    throw error;
  }
}

async function waitForSourceIngest(event: TranslationFileImportEventData) {
  const scope = {
    organizationId: event.organizationId,
    projectId: event.projectId,
    sourcePath: event.sourcePath,
    branchName: event.branchName,
  };
  let readiness = await getSourceIngestReadinessStep(scope);
  if (readiness === "waiting") {
    await recordState(event, { status: "waiting_for_source" });
  }
  for (let poll = 0; readiness === "waiting" && poll < SOURCE_INGEST_MAX_POLLS; poll += 1) {
    await sleep(SOURCE_INGEST_POLL_INTERVAL_MS);
    readiness = await getSourceIngestReadinessStep(scope);
  }
  return readiness;
}

function recordState(event: TranslationFileImportEventData, state: TranslationFileImportState) {
  return recordTranslationFileImportStateStep({
    organizationId: event.organizationId,
    storedFileId: event.storedFileId,
    state,
  });
}

async function extractAndImport(event: TranslationFileImportEventData) {
  const bilingualFilename = event.translationFilename ?? event.sourcePath;
  if (isBilingualDocumentFilename(bilingualFilename)) {
    const result = await importBilingualDocumentStep({
      organizationId: event.organizationId,
      projectId: event.projectId,
      storedFileId: event.storedFileId,
      filename: bilingualFilename,
      sourcePath: event.sourcePath,
      targetLocale: event.targetLocale,
      actorUserId: event.actorUserId ?? null,
      branchName: event.branchName,
      status: event.importStatus ?? "needs_review",
      ...(event.protections ? { protections: event.protections } : {}),
    });
    return recordImport(event, result);
  }

  // An XLIFF upload names the source keys in its unit ids, so it is read as XLIFF even when
  // the source is JSON, YAML or another format. Anything else is read as the source format.
  const isXliffTranslation = Boolean(
    event.translationFilename && isXliffFilename(event.translationFilename),
  );
  const parsePath =
    isXliffTranslation && event.translationFilename ? event.translationFilename : event.sourcePath;
  const officeFormat = inferSupportedOfficeTranslationFileFormat(parsePath);
  const isSpreadsheet = Boolean(inferSupportedSegmentedSpreadsheetTranslationFileFormat(parsePath));
  // .xls sources download as .xlsx, so either may come back; the CLI reads neither as .xls.
  if (officeFormat && (officeFormat === "xls" || !sandboxCliParsesOffice())) {
    const entries = await extractOfficeTranslationImportEntriesStep({
      organizationId: event.organizationId,
      projectId: event.projectId,
      storedFileId: event.storedFileId,
      sourcePath: event.sourcePath,
      targetLocale: event.targetLocale,
      ...(event.branchName ? { branchName: event.branchName } : {}),
    });
    return importAndRecord(event, entries);
  }

  const importSettings = isXliffTranslation
    ? null
    : await loadSourceFileImportSettingsByPathStep({
        organizationId: event.organizationId,
        projectId: event.projectId,
        sourcePath: event.sourcePath,
        branchName: event.branchName,
      });
  if (importSettings && readsWorkbookThroughGoSvc(parsePath, importSettings)) {
    const workbookEntries = await extractWorkbookStringsStep({
      organizationId: event.organizationId,
      projectId: event.projectId,
      storedFileId: event.storedFileId,
      targetLocale: event.targetLocale,
      importSettings,
    });
    const { entriesByStoredKey, hlEntriesPayloadToStringMap } =
      await import("@/lib/projects/files/hl-entries");
    return importAndRecord(event, entriesByStoredKey(hlEntriesPayloadToStringMap(workbookEntries)));
  }

  if (importSettings && readsOfficeAltText(parsePath, importSettings)) {
    const officeEntries = await extractOfficeWithAltTextStep({
      organizationId: event.organizationId,
      storedFileId: event.storedFileId,
      sourcePath: parsePath,
      importSettings,
    });
    const { entriesByStoredKey, hlEntriesPayloadToStringMap } =
      await import("@/lib/projects/files/hl-entries");
    return importAndRecord(event, entriesByStoredKey(hlEntriesPayloadToStringMap(officeEntries)));
  }

  let sandboxId: string | null = null;

  try {
    const storedFile = await getStoredFileMetadataStep(event.storedFileId, event.organizationId);

    const inputFilename = sanitizeSandboxFilename(basename(parsePath) || storedFile.filename);
    ({ sandboxId } = await createSourceIngestSandboxStep());

    await prepareSourceIngestSandboxStep(sandboxId);
    const written = await writeSourceIngestFileStep(sandboxId, inputFilename, {
      id: event.storedFileId,
      organizationId: event.organizationId,
    });

    const sourceLocale = isSpreadsheet
      ? await getProjectSourceLocaleStep({
          organizationId: event.organizationId,
          projectId: event.projectId,
        })
      : null;
    const importSettingsPath = await writeImportSettingsStep(
      sandboxId,
      event.sourcePath,
      importSettings,
    );
    const extractedEntries = await extractTranslationImportEntriesStep({
      sandboxId,
      filePath: inputFilename,
      targetLocale: event.targetLocale,
      sourceLocale,
      ...(importSettingsPath ? { importSettingsPath } : {}),
      ...(written?.unreadableText ? { unreadableText: true } : {}),
    });
    const { entriesByStoredKey, hlEntriesPayloadToStringMap } =
      await import("@/lib/projects/files/hl-entries");
    const entries = entriesByStoredKey(hlEntriesPayloadToStringMap(extractedEntries));
    // XLIFF units are read by id; an id that is not a source key falls back to the unit's name.
    let keyAliases: Record<string, string> | undefined;
    if (isXliffTranslation && !isXliffFilename(event.sourcePath)) {
      keyAliases = await readXliffUnitKeyAliasesStep({
        organizationId: event.organizationId,
        storedFileId: event.storedFileId,
      });
    } else if (isYamlFilename(parsePath)) {
      // A Rails file's keys start with its own locale: `fr.title` translates `en.title`.
      const sourceRoot = await readYamlSourceLocaleRootStep({
        organizationId: event.organizationId,
        projectId: event.projectId,
        sourcePath: event.sourcePath,
        branchName: event.branchName,
      });
      keyAliases = sourceRoot
        ? yamlLocaleRootAliases(Object.keys(entries), sourceRoot, event.targetLocale)
        : undefined;
    }

    return await importAndRecord(event, entries, keyAliases);
  } finally {
    if (sandboxId) {
      await stopSourceIngestSandboxStep(sandboxId).catch(() => undefined);
    }
  }
}

async function importAndRecord(
  event: TranslationFileImportEventData,
  entries: Record<string, string>,
  keyAliases?: Record<string, string>,
) {
  const result = await importTranslationsFromEntriesStep({
    organizationId: event.organizationId,
    projectId: event.projectId,
    sourcePath: event.sourcePath,
    targetLocale: event.targetLocale,
    entries,
    actorUserId: event.actorUserId ?? null,
    branchName: event.branchName,
    // An upload puts what it changed in review unless the person chose (and may) approve.
    status: event.importStatus ?? "needs_review",
    ...(keyAliases ? { keyAliases } : {}),
    ...(event.protections ? { protections: event.protections } : {}),
  });
  return recordImport(event, result);
}

async function recordImport(
  event: TranslationFileImportEventData,
  result: Awaited<ReturnType<typeof importTranslationsFromEntriesStep>>,
) {
  await recordState(event, {
    status: "imported",
    imported: result.imported,
    unchanged: result.unchanged,
    empty: result.empty,
    unmatched: result.unmatched,
    ...(result.hidden ? { hidden: result.hidden } : {}),
    ...(result.locked ? { locked: result.locked } : {}),
    ...(result.equalToSource ? { equalToSource: result.equalToSource } : {}),
    ...(result.keptApproved ? { keptApproved: result.keptApproved } : {}),
    ...(result.qaMustFix ? { qaMustFix: result.qaMustFix } : {}),
    ...(result.skippedKeys && Object.keys(result.skippedKeys).length > 0
      ? { skippedKeys: result.skippedKeys }
      : {}),
  });

  await enqueueFileTranslationsImportedActivityStep({
    actorUserId: event.actorUserId ?? null,
    organizationId: event.organizationId,
    projectId: event.projectId,
    sourcePath: event.sourcePath,
    storedFileId: event.storedFileId,
    targetLocale: event.targetLocale,
  });

  return {
    status: "imported" as const,
    matched: result.matched,
    imported: result.imported,
    skipped: result.skipped,
  };
}
