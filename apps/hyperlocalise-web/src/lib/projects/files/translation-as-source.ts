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

import { sql } from "drizzle-orm";

import { db, type schema } from "@/lib/database/client";
import {
  getLatestRepositorySourceFileVersion,
  getStoredFileContent,
} from "@/lib/file-storage/records";
import type { FileStorageAdapter } from "@/lib/file-storage/types";
import { err, fromThrowableAsync, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import { projectBranchService } from "@/lib/projects/branches/project-branch-service";
import {
  readOfficeIngestSourceTexts,
  type IngestSourceTextsError,
} from "@/lib/projects/files/ingest-source-texts";
import { readOfficeSourceTexts } from "@/lib/projects/files/office-source-entries";
import { loadProjectOfficeTranslationDownload } from "@/lib/projects/files/office-translation-download";
import { getRepositorySourceFileImportSettings } from "@/lib/projects/files/source-file-import-settings";
import type { RepositorySourceFileImportSettings } from "@/lib/projects/files/source-file-import-settings-schema";
import { loadSegmentationForIngest } from "@/lib/projects/files/source-file-segmentation";
import { normalizeSegmentationSettings } from "@/lib/projects/files/source-file-segmentation-schema";
import {
  uploadSourceFile,
  type SourceFileUploadInput,
} from "@/lib/projects/files/source-file-upload-service";
import {
  getTranslationAsSourceDestinationFile,
  translationAsSourceDestinationPath,
  translationAsSourceDestinationRefusal,
} from "@/lib/projects/files/translation-as-source-destination";
import { translationSourceFingerprintSql } from "@/lib/projects/files/translation-as-source-fingerprint";
import {
  supportsTranslationAsSource,
  textTranslationAsSourceFormat,
  TRANSLATION_AS_SOURCE_UPLOAD_SURFACE,
} from "@/lib/projects/files/translation-as-source-support";
import {
  buildTextTranslationAsSource,
  readTextSourceTexts,
} from "@/lib/projects/files/translation-as-source-text-file";
import {
  getProjectTranslationsByKeyIds,
  getRepositorySourceFileByPath,
  listProjectTranslationKeysForFile,
} from "@/lib/projects/translations/project-translation-service";
import { shouldPrefillTranslation } from "@/lib/projects/translations/translation-prefill";
import { ooxmlHasLetter } from "@/lib/translation/ooxml/ooxml-paragraph";
import { sandboxCliParsesOffice } from "@/lib/translation/sandbox-cli-version";
import {
  findDeliverableTranslationIds,
  loadProjectDeliveryRequirement,
} from "@/lib/projects/delivery/delivery-requirement";

type ProjectRecord = typeof schema.projects.$inferSelect;

/** How many unapproved strings are listed in a refusal. */
export const TRANSLATION_AS_SOURCE_MISSING_SAMPLE = 20;

const MISSING_SOURCE_TEXT_MAX_LENGTH = 200;

/** A string that still needs an approved translation, as its source text reads in the editor. */
export type TranslationAsSourceMissingString = { key: string; sourceText: string };

const KEYS_PAGE_SIZE = 500;
const KEY_ORDER = new Intl.Collator("en", { numeric: true });

export type TranslationAsSourceError =
  | { code: "unsupported_file_format" }
  | { code: "same_project" }
  | { code: "project_not_native" }
  | { code: "locale_not_a_target" }
  | { code: "destination_source_locale_mismatch" }
  | { code: "source_file_not_found" }
  | { code: "source_file_not_ready" }
  | { code: "source_file_read_failed" }
  | { code: "no_strings" }
  | {
      code: "translations_not_approved";
      missingCount: number;
      totalCount: number;
      missingStrings: TranslationAsSourceMissingString[];
    }
  | { code: "file_build_failed" }
  | { code: "file_cannot_be_written" }
  | { code: "file_reads_differently" }
  /** go-svc could not read the built file back just now; sending again may work. */
  | { code: "file_check_unavailable" }
  | { code: "destination_file_replaced" }
  | { code: "destination_branch_protected" }
  | { code: "upload_failed" };

export type TranslationAsSourceResult = {
  destinationProjectId: string;
  sourcePath: string;
  sourceFileVersionId: string;
  stringCount: number;
};

/** Whether `destination` can take `source`'s translations as its source text. */
export function isTranslationSourceDestination(
  source: Pick<ProjectRecord, "id" | "source" | "targetLocales">,
  destination: Pick<ProjectRecord, "id" | "source" | "sourceLocale">,
): boolean {
  return (
    destination.id !== source.id &&
    source.source === "native" &&
    destination.source === "native" &&
    destination.sourceLocale != null &&
    source.targetLocales.includes(destination.sourceLocale)
  );
}

/** A string of the file as it is sent: its source text and the approved translation written over it. */
type SentString = { sourceText: string; translation: string | null; isHidden: boolean };

/** An empty string of a JSON file has nothing to translate: it is sent as it is, still empty. */
function isBlank(string: { sourceText: string }): boolean {
  return string.sourceText.trim() === "";
}

/**
 * Every key of the file with its `locale` translation, and the visible ones with text to
 * translate but no approved translation.
 */
async function loadFileStrings(input: {
  organizationId: string;
  projectId: string;
  repositorySourceFileId: string;
  locale: string;
}): Promise<{
  totalCount: number;
  missingCount: number;
  missingStrings: TranslationAsSourceMissingString[];
  strings: Map<string, SentString>;
}> {
  let totalCount = 0;
  let missingCount = 0;
  const missingStrings: TranslationAsSourceMissingString[] = [];
  const strings = new Map<string, SentString>();

  const requirement = await loadProjectDeliveryRequirement(input);

  for (let offset = 0; ; offset += KEYS_PAGE_SIZE) {
    const keys = await listProjectTranslationKeysForFile({
      organizationId: input.organizationId,
      projectId: input.projectId,
      repositorySourceFileId: input.repositorySourceFileId,
      limit: KEYS_PAGE_SIZE,
      offset,
      // Dropped strings stay in the map as hidden, so the read-back check knows them.
      includeSyncHidden: true,
    });
    if (keys.length === 0) {
      break;
    }

    const translations = await getProjectTranslationsByKeyIds({
      organizationId: input.organizationId,
      projectId: input.projectId,
      translationKeyIds: keys.map((key) => key.id),
      targetLocale: input.locale,
    });
    const translationByKeyId = new Map(
      translations.map((translation) => [translation.translationKeyId, translation]),
    );
    const deliverableIds = await findDeliverableTranslationIds({
      organizationId: input.organizationId,
      projectId: input.projectId,
      requirement,
      translations,
    });

    for (const key of keys) {
      const translation = translationByKeyId.get(key.id);
      const approved =
        translation?.status === "approved" &&
        deliverableIds.has(translation.id) &&
        shouldPrefillTranslation({ targetText: translation.text, status: translation.status });
      strings.set(key.key, {
        sourceText: key.sourceText,
        translation: approved ? translation.text : null,
        isHidden: key.isHidden,
      });
      if (key.isHidden || isBlank(key)) {
        continue;
      }
      totalCount += 1;
      if (approved) {
        continue;
      }
      missingCount += 1;
      missingStrings.push(missingString(key.key, { ...key, translation: null }));
    }

    if (keys.length < KEYS_PAGE_SIZE) {
      break;
    }
  }

  // Keys sort as text ("#10" before "#2"); numbers in them are ordered as numbers instead.
  missingStrings.sort((left, right) => KEY_ORDER.compare(left.key, right.key));
  return {
    totalCount,
    missingCount,
    missingStrings: missingStrings.slice(0, TRANSLATION_AS_SOURCE_MISSING_SAMPLE),
    strings,
  };
}

function missingString(key: string, sent: SentString): TranslationAsSourceMissingString {
  return { key, sourceText: sent.sourceText.slice(0, MISSING_SOURCE_TEXT_MAX_LENGTH) };
}

function sameText(left: string, right: string): boolean {
  return left.replace(/\s+/g, " ").trim() === right.replace(/\s+/g, " ").trim();
}

/**
 * What stops the built file, read as the destination will read it, from being sent: a string
 * still in the file without an approved translation (one hidden by hand), or a reading that is
 * not the original's strings with their translations. A sheet whose first row names the
 * destination's source language after translation is read by rows there, not by cells.
 */
function readBackProblem(
  readBack: Readonly<Record<string, string>>,
  strings: ReadonlyMap<string, SentString>,
): Extract<
  TranslationAsSourceError,
  { code: "translations_not_approved" | "file_reads_differently" }
> | null {
  const differs = { code: "file_reads_differently" } as const;
  const keys = Object.keys(readBack);
  if (keys.length === 0) {
    return differs;
  }
  const unapproved: TranslationAsSourceMissingString[] = [];
  for (const key of keys) {
    const sent = strings.get(key);
    if (!sent) {
      return differs;
    }
    if (sent.translation === null) {
      if (!isBlank(sent)) {
        unapproved.push(missingString(key, sent));
      }
    } else if (
      sameText(readBack[key] ?? "", sent.sourceText) &&
      !sameText(sent.translation, sent.sourceText)
    ) {
      // The original text where a translation was to be written.
      return differs;
    }
  }
  if (unapproved.length > 0) {
    return {
      code: "translations_not_approved",
      missingCount: unapproved.length,
      totalCount: keys.length,
      missingStrings: unapproved.slice(0, TRANSLATION_AS_SOURCE_MISSING_SAMPLE),
    };
  }
  // Every visible string arrives, unless its translation has no letters and so is no string.
  for (const [key, sent] of strings) {
    if (
      !sent.isHidden &&
      sent.translation !== null &&
      ooxmlHasLetter(sent.translation) &&
      !Object.hasOwn(readBack, key)
    ) {
      return differs;
    }
  }
  return null;
}

type BuiltFile = {
  file: { content: Buffer | Uint8Array; contentType: string };
  /** The built file's strings, as the destination's ingest will read them. */
  readBack: Record<string, string>;
};

type BuildError = Extract<
  TranslationAsSourceError,
  {
    code:
      | "file_build_failed"
      | "file_cannot_be_written"
      | "file_reads_differently"
      | "file_check_unavailable"
      | "source_file_not_ready";
  }
>;

/** A read-back go-svc could not make is no finding about the file, and is worth retrying. */
function readBackFailure(
  error: IngestSourceTextsError,
): Extract<BuildError, { code: "file_reads_differently" | "file_check_unavailable" }> {
  return error.code === "reader_unavailable"
    ? { code: "file_check_unavailable" }
    : { code: "file_reads_differently" };
}

/** A Word or Excel file, built the way its download is and read as the destination's ingest reads it. */
async function buildAndReadOfficeFile(input: {
  scope: { organizationId: string; projectId: string; sourcePath: string; branchName: string };
  versionId: string;
  destinationPath: string;
  locale: string;
  importSettings: RepositorySourceFileImportSettings | undefined;
}): Promise<Result<BuiltFile, BuildError>> {
  const built = await loadProjectOfficeTranslationDownload({
    ...input.scope,
    targetLocale: input.locale,
    approvedTranslationsOnly: true,
  });
  // The writer refused this file: the same file and translations are refused again.
  if (
    isErr(built) &&
    built.error.code !== "project_not_found" &&
    built.error.code !== "source_content_not_found"
  ) {
    return err({ code: "file_cannot_be_written" });
  }
  if (isErr(built) || !built.value) {
    return err({ code: "file_build_failed" });
  }

  // The builder takes the newest version as its template, which must still be the one checked.
  const builtFrom = await getLatestRepositorySourceFileVersion(input.scope);
  if (builtFrom?.id !== input.versionId) {
    return err({ code: "source_file_not_ready" });
  }

  // Read as the destination's ingest will: through the sandbox's parser when its CLI reads
  // Office, otherwise with the app's Office reader. The destination path is never `.xls`.
  const readInput = {
    sourcePath: input.destinationPath,
    content: built.value.content,
    sourceLocale: input.locale,
    importSettings: input.importSettings,
  };
  if (!sandboxCliParsesOffice()) {
    const readBack = await readOfficeSourceTexts(readInput);
    if (isErr(readBack)) {
      return err({ code: "file_reads_differently" });
    }
    return ok({ file: built.value, readBack: readBack.value });
  }
  const readBack = await readOfficeIngestSourceTexts(readInput);
  if (isErr(readBack)) {
    return err(readBackFailure(readBack.error));
  }
  return ok({ file: built.value, readBack: readBack.value });
}

/**
 * A JSON or HTML file: the approved translations written into the checked version's own upload,
 * then read as the destination's ingest will read the file at `destinationPath`, with the
 * import settings the send gives it and the segmentation that file has there.
 */
async function buildAndReadTextFile(input: {
  organizationId: string;
  sourceProjectId: string;
  destinationProjectId: string;
  destinationPath: string;
  storedFileId: string;
  strings: ReadonlyMap<string, SentString>;
  importSettings: RepositorySourceFileImportSettings | undefined;
}): Promise<Result<BuiltFile, BuildError>> {
  // Read where the Office and HTML download builders read the original from.
  const template = await fromThrowableAsync(
    getStoredFileContent({
      organizationId: input.organizationId,
      projectId: input.sourceProjectId,
      fileId: input.storedFileId,
    }),
  );
  if (isErr(template)) {
    return err({ code: "file_build_failed" });
  }

  const translations: Record<string, string> = {};
  for (const [key, sent] of input.strings) {
    if (sent.translation !== null) {
      translations[key] = sent.translation;
    }
  }
  const built = buildTextTranslationAsSource({
    sourcePath: input.destinationPath,
    template: Buffer.from(template.value.content),
    translations,
  });
  if (isErr(built)) {
    return err(built.error);
  }

  const destinationFile = await getRepositorySourceFileByPath({
    organizationId: input.organizationId,
    projectId: input.destinationProjectId,
    sourcePath: input.destinationPath,
    branchName: DEFAULT_PROJECT_BRANCH_NAME,
  });
  const segmentation = destinationFile
    ? await loadSegmentationForIngest({
        organizationId: input.organizationId,
        projectId: input.destinationProjectId,
        repositorySourceFileId: destinationFile.id,
      })
    : normalizeSegmentationSettings(null);
  const readBack = await readTextSourceTexts({
    sourcePath: input.destinationPath,
    content: built.value.content,
    importSettings: input.importSettings,
    segmentation,
  });
  if (isErr(readBack)) {
    return err(readBackFailure(readBack.error));
  }
  return ok({ file: built.value, readBack: readBack.value });
}

/** Whether the destination's default branch, which a send writes to, takes uploads. */
async function destinationBranchIsProtected(input: {
  organizationId: string;
  destinationProjectId: string;
  actorUserId: string | null;
}): Promise<boolean> {
  await projectBranchService.ensureDefaultBranch({
    organizationId: input.organizationId,
    projectId: input.destinationProjectId,
    createdByUserId: input.actorUserId,
  });
  const writable = await projectBranchService.assertWritable({
    projectId: input.destinationProjectId,
    branchName: DEFAULT_PROJECT_BRANCH_NAME,
  });
  return isErr(writable) && writable.error === "protected_branch";
}

type TranslationAsSourceInput = {
  organizationId: string;
  sourceProject: ProjectRecord;
  destinationProject: ProjectRecord;
  sourcePath: string;
  locale: string;
  actorUserId: string | null;
  /** The workflow step making an automatic send, recorded on the version it makes. */
  workflowStepKey?: string;
  /** The destination's version at that path a person chose to replace. */
  replaceVersionId?: string;
};

type BuiltTranslationAsSource = {
  file: { filename: string; contentType: string; content: Buffer | Uint8Array };
  destinationPath: string;
  /** The file in the sending project. */
  repositorySourceFileId: string;
  importSettings: RepositorySourceFileImportSettings | undefined;
  translationSource: NonNullable<SourceFileUploadInput["translationSource"]>;
  stringCount: number;
};

/**
 * The checks and the build of a send (see `sendTranslationAsSource`), without writing anything to
 * the destination.
 */
export async function buildTranslationAsSource(
  input: TranslationAsSourceInput,
): Promise<Result<BuiltTranslationAsSource, TranslationAsSourceError>> {
  const { sourceProject, destinationProject } = input;

  if (!supportsTranslationAsSource(input.sourcePath)) {
    return err({ code: "unsupported_file_format" });
  }
  if (sourceProject.id === destinationProject.id) {
    return err({ code: "same_project" });
  }
  if (sourceProject.source !== "native" || destinationProject.source !== "native") {
    return err({ code: "project_not_native" });
  }
  if (!sourceProject.targetLocales.includes(input.locale)) {
    return err({ code: "locale_not_a_target" });
  }
  if (destinationProject.sourceLocale !== input.locale) {
    return err({ code: "destination_source_locale_mismatch" });
  }

  const scope = {
    organizationId: input.organizationId,
    projectId: sourceProject.id,
    sourcePath: input.sourcePath,
    branchName: DEFAULT_PROJECT_BRANCH_NAME,
  };
  const [sourceFile, version] = await Promise.all([
    getRepositorySourceFileByPath(scope),
    getLatestRepositorySourceFileVersion(scope),
  ]);
  if (!sourceFile || !version) {
    return err({ code: "source_file_not_found" });
  }
  if (version.ingestState === "failed") {
    return err({ code: "source_file_read_failed" });
  }
  // Keys belong to the last ingested version; a newer one still being read may not match them.
  if (version.ingestState !== "ingested") {
    return err({ code: "source_file_not_ready" });
  }

  // Read before the translations: a change made after it, even one the file then carries,
  // makes the file read as changed since sent, never the reverse.
  const fingerprinted = await db.execute<{ fingerprint: string }>(
    sql`select ${translationSourceFingerprintSql({
      organizationId: input.organizationId,
      projectId: sourceProject.id,
      repositorySourceFileId: sourceFile.id,
      locale: input.locale,
    })} as fingerprint`,
  );
  const fingerprint = fingerprinted.rows[0].fingerprint;

  const { strings, ...unapproved } = await loadFileStrings({
    organizationId: input.organizationId,
    projectId: sourceProject.id,
    repositorySourceFileId: sourceFile.id,
    locale: input.locale,
  });
  if ([...strings.values()].every(isBlank)) {
    return err({ code: "no_strings" });
  }
  if (unapproved.missingCount > 0) {
    return err({ code: "translations_not_approved", ...unapproved });
  }

  // An .xls file is sent as .xlsx, and a JSON or HTML path names the language sent.
  const destinationPath = translationAsSourceDestinationPath(version.sourcePath, {
    sourceLocale: sourceProject.sourceLocale,
    locale: input.locale,
  });
  const destination = {
    organizationId: input.organizationId,
    destinationProjectId: destinationProject.id,
    destinationPath,
    repositorySourceFileId: sourceFile.id,
  };
  if (
    await destinationBranchIsProtected({
      organizationId: input.organizationId,
      destinationProjectId: destinationProject.id,
      actorUserId: input.actorUserId,
    })
  ) {
    return err({ code: "destination_branch_protected" });
  }
  const replacing = translationAsSourceDestinationRefusal(
    await getTranslationAsSourceDestinationFile(destination),
    input.replaceVersionId,
  );
  if (replacing) {
    return err(replacing);
  }

  const importSettings = (await getRepositorySourceFileImportSettings(scope))?.importSettings;
  const textFormat = textTranslationAsSourceFormat(version.sourcePath);
  const built = textFormat
    ? await buildAndReadTextFile({
        organizationId: input.organizationId,
        sourceProjectId: sourceProject.id,
        destinationProjectId: destinationProject.id,
        destinationPath,
        storedFileId: version.storedFileId,
        strings,
        importSettings,
      })
    : await buildAndReadOfficeFile({
        scope,
        versionId: version.id,
        destinationPath,
        locale: input.locale,
        importSettings,
      });
  if (isErr(built)) {
    return err(built.error);
  }
  const { file, readBack } = built.value;
  const problem = readBackProblem(readBack, strings);
  if (problem) {
    return err(problem);
  }

  // A file may have arrived there while this one was being built.
  const replacingNow = translationAsSourceDestinationRefusal(
    await getTranslationAsSourceDestinationFile(destination),
    input.replaceVersionId,
  );
  if (replacingNow) {
    return err(replacingNow);
  }

  return ok({
    file: {
      filename: path.posix.basename(destinationPath),
      contentType: file.contentType,
      content: file.content,
    },
    destinationPath,
    repositorySourceFileId: sourceFile.id,
    importSettings,
    translationSource: {
      projectId: sourceProject.id,
      locale: input.locale,
      sourceFileVersionId: version.id,
      fingerprint,
      ...(input.actorUserId === null ? { sentAutomatically: true as const } : {}),
      ...(input.workflowStepKey ? { workflowStepKey: input.workflowStepKey } : {}),
    },
    stringCount: Object.keys(readBack).length,
  });
}

/**
 * Builds `sourcePath` in `locale` from approved translations and uploads it to
 * `destinationProject` as a source file under the same path (`.xlsx` for an `.xls` file), so
 * both projects key the file's strings alike and a later send updates the same strings. Each
 * send gives the destination file the original's import settings, which the file was built
 * through. A send reads the file on the sending project's default branch and writes it to the
 * destination's default branch; files at the same path on other branches play no part.
 *
 * Refused while any string in the file lacks an approved translation: the writers keep the
 * original text where a translation is missing, which the destination would read as source. An
 * empty string needs no translation and stays empty.
 * Refused too when the destination would not read the built file as the original's strings, and
 * when the destination's file at that path did not come from this file's last send, unless
 * `replaceVersionId` names that very version (a person saw it and chose to replace it).
 *
 * `actorUserId` is null for a send the app makes by itself, which is marked `sentAutomatically`
 * and never replaces a file it was not shown.
 */
export async function sendTranslationAsSource(
  input: TranslationAsSourceInput & {
    deferAfterResponse?: (task: () => Promise<unknown>) => void;
    fileStorageAdapter?: FileStorageAdapter;
  },
): Promise<Result<TranslationAsSourceResult, TranslationAsSourceError>> {
  const built = await buildTranslationAsSource(input);
  if (isErr(built)) {
    return built;
  }
  const { file, destinationPath, importSettings, translationSource, stringCount } = built.value;

  const uploaded = await uploadSourceFile({
    organizationId: input.organizationId,
    project: input.destinationProject,
    file,
    sourcePath: destinationPath,
    branch: DEFAULT_PROJECT_BRANCH_NAME,
    importSettings,
    uploadSurface: TRANSLATION_AS_SOURCE_UPLOAD_SURFACE,
    uploadedByUserId: input.actorUserId,
    actorUserId: input.actorUserId,
    translationSource,
    deferAfterResponse: input.deferAfterResponse,
    fileStorageAdapter: input.fileStorageAdapter,
  });
  // The branch may have been protected while the file was being built.
  if (isErr(uploaded) && uploaded.error.code === "protected_branch") {
    return err({ code: "destination_branch_protected" });
  }
  if (isErr(uploaded) || uploaded.value.destination !== "native") {
    return err({ code: "upload_failed" });
  }

  return ok({
    destinationProjectId: input.destinationProject.id,
    sourcePath: destinationPath,
    sourceFileVersionId: uploaded.value.file.sourceFileVersionId,
    stringCount,
  });
}
