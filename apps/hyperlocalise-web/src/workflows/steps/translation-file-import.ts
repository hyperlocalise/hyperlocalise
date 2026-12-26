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
import type { TranslationFileImportState } from "@/lib/projects/files/translation-file-import-state";

export async function extractTranslationImportEntriesStep(input: {
  sandboxId: string;
  filePath: string;
  targetLocale: string;
  /** Names the source column of workbooks; other formats ignore it. */
  sourceLocale?: string | null;
  /** Sandbox path of the source's import settings; omitted when the format has none. */
  importSettingsPath?: string | null;
  /** The file is not UTF-8: refuse it when a translation lost letters, instead of saving it. */
  unreadableText?: boolean;
}) {
  "use step";
  const { extractSandboxEntries } = await import("@/lib/translation/sandbox");
  const { sandboxEntriesLocaleOptions } = await import("@/lib/translation/sandbox-cli-release");
  const importSettingsPath = input.importSettingsPath?.trim();
  const result = await extractSandboxEntries(input.sandboxId, input.filePath, {
    locale: input.targetLocale,
    ...sandboxEntriesLocaleOptions(input.filePath, input.sourceLocale, input.targetLocale),
    ...(importSettingsPath ? { importSettingsPath } : {}),
  });
  const { hasLostCharacters, NOT_UTF8_REASON } =
    await import("@/lib/projects/files/text-file-encoding");
  if (input.unreadableText && (!result.ok || hasLostCharacters(result.entries))) {
    throw new Error(`failed to extract entries for ${input.filePath}: ${NOT_UTF8_REASON}`);
  }
  if (!result.ok) {
    throw new Error(`failed to extract entries for ${input.filePath}: exitCode=${result.exitCode}`);
  }
  return result.entries;
}

export async function extractOfficeTranslationImportEntriesStep(input: {
  organizationId: string;
  projectId: string;
  storedFileId: string;
  sourcePath: string;
  targetLocale: string;
  /** Native version branch; Excel import settings are looked up on this file. */
  branchName?: string | null;
}): Promise<Record<string, string>> {
  "use step";
  const { loadProjectOfficeTargetEntries } =
    await import("@/lib/projects/files/office-source-entries");
  const entries = await loadProjectOfficeTargetEntries(input);
  if (!entries.ok) {
    throw new Error(`failed to extract entries from the Office file: ${entries.error.code}`);
  }
  return entries.value;
}

export async function importTranslationsFromEntriesStep(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  entries: Record<string, string>;
  actorUserId?: string | null;
  branchName?: string | null;
  status?: "approve_changed" | "approved" | "needs_review";
  keyAliases?: Record<string, string>;
  protections?: { allowEqualToSource?: boolean; overwriteApproved?: boolean };
}) {
  "use step";
  const { importApprovedProjectTranslationsFromEntries } =
    await import("@/lib/projects/translations/project-translation-service");
  return importApprovedProjectTranslationsFromEntries({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
    targetLocale: input.targetLocale,
    entries: input.entries,
    actorUserId: input.actorUserId ?? null,
    branchName: input.branchName,
    status: input.status,
    keyAliases: input.keyAliases,
    ...(input.protections ? { protections: input.protections } : {}),
  });
}

/** Imports a Trados or memoQ file: its translations, with the status and lock of each. */
export async function importBilingualDocumentStep(input: {
  organizationId: string;
  projectId: string;
  storedFileId: string;
  filename: string;
  sourcePath: string;
  targetLocale: string;
  actorUserId: string | null;
  branchName?: string | null;
  status: "approve_changed" | "approved" | "needs_review";
  protections?: { allowEqualToSource?: boolean; overwriteApproved?: boolean };
}) {
  "use step";
  const { getStoredFileContentStep } = await import("./translation-job");
  const { readBilingualDocument } = await import("@/lib/projects/files/bilingual-document");
  const { importBilingualDocumentTranslations } =
    await import("@/lib/projects/files/bilingual-document-import");
  const { storedFileId, filename, ...target } = input;
  const content = await getStoredFileContentStep(storedFileId, input.organizationId);
  const { segments } = await readBilingualDocument({ filename, content });
  return importBilingualDocumentTranslations({ ...target, segments });
}

/**
 * Reads an uploaded XLIFF file's unit `id` to `name`/`resname` pairs, so units whose ids are a
 * translation tool's own (such as Crowdin's) still match the source keys their names carry.
 */
export async function readXliffUnitKeyAliasesStep(input: {
  organizationId: string;
  storedFileId: string;
}): Promise<Record<string, string>> {
  "use step";
  const { getStoredFileContentStep } = await import("./translation-job");
  const { xliffUnitKeyAliases } = await import("@/lib/projects/files/bilingual-file-inspection");
  const content = await getStoredFileContentStep(input.storedFileId, input.organizationId);
  return xliffUnitKeyAliases(Buffer.from(content).toString("utf8"));
}

/** The locale a Rails-style YAML source file has as its only top-level key, or null. */
export async function readYamlSourceLocaleRootStep(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  branchName?: string | null;
}): Promise<string | null> {
  "use step";
  const { loadYamlSourceLocaleRoot } = await import("@/lib/projects/files/yaml-source-locale-root");
  return loadYamlSourceLocaleRoot(input);
}

export async function getSourceIngestReadinessStep(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  branchName?: string | null;
}) {
  "use step";
  const { getSourceIngestReadiness } =
    await import("@/lib/projects/files/translation-file-import-state");
  return getSourceIngestReadiness(input);
}

export async function recordTranslationFileImportStateStep(input: {
  organizationId: string;
  storedFileId: string;
  state: TranslationFileImportState;
}) {
  "use step";
  const { recordTranslationFileImportState } =
    await import("@/lib/projects/files/translation-file-import-state");
  await recordTranslationFileImportState(input);
}

export async function enqueueFileTranslationsImportedActivityStep(input: {
  actorUserId?: string | null;
  organizationId: string;
  projectId: string;
  sourcePath: string;
  storedFileId?: string | null;
  targetLocale: string;
}) {
  "use step";
  const { enqueueFileTranslationsImportedActivity, sessionActivityActor } =
    await import("@/lib/activity-log/file-segment-events");
  await enqueueFileTranslationsImportedActivity({
    ...sessionActivityActor(input.actorUserId),
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
    storedFileId: input.storedFileId,
    targetLocale: input.targetLocale,
  });
}
