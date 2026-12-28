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
import type { PretranslationOverride } from "@/lib/projects/pretranslation-policy";
import {
  failureCauseMessage,
  mainFailureCause,
  sumFailureCounts,
  workspaceKeyFailureCause,
  type FailureCause,
  type FailureCounts,
} from "@/lib/job-events/failure-cause";
import {
  addLaraCharacters,
  keepLaraLocales,
  type LaraCharacters,
} from "@/lib/billing/lara-characters";
import type { CliImportSettings } from "@/lib/projects/files/import-settings-cli";
import { getWorkflowMetadata, sleep } from "workflow";

import {
  glossaryFailureFeedback,
  glossaryTermsForTargetLocale,
  validateGlossaryTermsInTranslation,
} from "@/lib/glossary/validate-glossary-terms-in-translation";
import { planFilePretranslation } from "@/lib/projects/translations/plan-file-pretranslation";
import { fileTranslationAnswerOutcome } from "@/workflows/file-translation-answer-outcome";
import { isScannedPdfCliOutput, scannedPdfEntries } from "@/lib/projects/files/scanned-pdf-entries";
import {
  fileKeysByStoredKey,
  hlEntriesPayloadToStringMap,
  type HlEntriesPayload,
} from "@/lib/projects/files/hl-entries";
import { htmlCopySourcePrefills } from "@/lib/projects/files/html-copy-source";
import {
  excelTargetColumnMissingMessage,
  providerKeyRejectedMessage,
} from "@/lib/projects/jobs/job-failure-details";
import { choiceProviderLabel } from "@/lib/providers/shared/model-preferences";
import {
  inferSupportedFileTranslationFileFormat,
  inferSupportedTranslationFileFormat,
  isImageTranslationFileFormat,
  isOfficeTranslationFileFormat,
  isPdfTranslationFileFormat,
  isDocumentTranslationFileFormat,
  isVideoTranslationFileFormat,
  isSupportedFileTranslationFileFormat,
  type SupportedTranslationFileFormat,
} from "@/lib/translation/file-formats";
import type { SandboxTranslationContext } from "@/lib/translation/domain";
import {
  isSandboxFileTranslationFormat,
  sandboxEntriesLocaleOptions,
} from "@/lib/translation/sandbox-cli-release";
import {
  addModelTokenUsage,
  withCliBillingMetadata,
  type CliBilledTokenUsage,
} from "@/lib/translation/cli-token-usage";
import { isBilingualDocumentFilename } from "@/lib/projects/files/bilingual-file-inspection";
import {
  excelLocalesWithoutTargetColumn,
  readsExcelHeadersFooters,
  readsOfficeAltText,
} from "@/lib/projects/files/source-file-import-settings-schema";
import { jobOutputFilename, withLocaleSuffix } from "@/lib/translation/job-output-filename";
import { fileLocaleMemoryChunks } from "@/lib/translation/file-locale-memory-chunks";
import {
  customPlaceholderFeedback,
  customPlaceholderInstructions,
  findJobCustomPlaceholderMismatch,
  joinInstructions,
  partitionPrefillsByCustomPlaceholders,
} from "@/lib/translation/custom-placeholder-protection";
import { isSourceEditableSourcePath } from "@/lib/projects/files/source-text-editable-paths";
import { isWordPressPluginSourcePath } from "@/lib/projects/files/plugin-document-source-path";
import type { TranslationJobEventData } from "@/lib/workflow/types";
import { guidelineContextEvents } from "@/lib/job-events/guideline-context-events";
import { imageGlossaryRetryFeedback } from "@/lib/projects/files/image-translation-context";
import { hyperlocaliseImageModelId } from "@/lib/providers/managed-model-ids";
import type { JobEventInput, JobFailureCause } from "@/lib/job-events/job-events-contract";
import {
  captureFileAnalysisStep,
  captureFileCompletionsStep,
  claimTranslationJobStep,
  completeFileTranslationJobStep,
  convertXlsSourceForSandboxStep,
  ensureAiFeaturesAllowedStep,
  holdLaraCreditStep,
  releaseLaraCreditStep,
  failTranslationJobStep,
  getProjectOrganizationStep,
  getStoredFileContentStep,
  applyProjectSourceTextStep,
  getStoredFileStep,
  getPlaceholderPatternsForStoredFileStep,
  getRepositorySourcePathForStoredFileStep,
  loadProjectTranslationsAsPrefilledEntriesStep,
  localizeImageVariantForJobStep,
  localizeVideoVariantForJobStep,
  readImageSourceTextForJobStep,
  persistFileProjectTranslationsStep,
  persistFileTranslationMemoryEntriesStep,
  persistDocumentVariantBytesStep,
  recordJobEventsStep,
  resolveFilePretranslationPolicyStep,
  resolveTranslationModelGroupsStep,
  matchFileLocaleMemoryChunkStep,
  planFileLocaleMemoryStep,
  prepareFileLocaleMemoryStep,
  storeOutputFileStep,
} from "./steps/translation-job";
import { getSourceIngestReadinessStep } from "./steps/translation-file-import";
import { enqueueFileTranslationFollowUpStep } from "./steps/file-translation-follow-up";
import {
  FileTranslationWorkflowError,
  fileTranslationWorkflowErrorKind,
  isFileTranslationWorkflowError,
  remainingFileTranslationLocales,
  uniqueFileTranslationLocales,
  type FileTranslationWorkflowErrorCode,
} from "./file-translation-partial";
import {
  FILE_TRANSLATION_MAX_TRANSLATIONS_PER_SESSION,
  calculateFileTranslationMaxPages,
  calculateFileTranslationSandboxTimeoutMs,
  countPendingFileCharacters,
  countPendingFileTranslations,
  nextFileTranslationPageDecision,
} from "./file-translation-pagination";
import {
  fileTranslationJobContext,
  resolveFileTranslationSourceTexts,
} from "./file-translation-source-texts";
import {
  excelTargetColumnMissingLocales,
  redactedCliErrorTail,
  rejectedKeyProvider,
  type OwnKeyProvider,
} from "./file-translation-cli-output";

import {
  collectFileTranslationPageStep,
  fileTranslationReportSchema,
  isFileTranslationCliHardFailure,
} from "./file-translation-progress";
import {
  pdfHlSourceContent,
  pdfHlSourceFilename,
  renderPdfTranslationStep,
} from "./file-translation-pdf";
import {
  officeHlSourceFilename,
  readOfficeWithAltTextStep,
  renderOfficeTranslationStep,
} from "./file-translation-office";
import {
  readWorkbookWithHeadersFootersStep,
  renderWorkbookTranslationStep,
  workbookHlSourceContent,
  workbookHlSourceFilename,
} from "./file-translation-workbook";
import {
  convertBilingualDocumentStep,
  renderBilingualDocumentStep,
} from "./file-translation-bilingual";
import { readScannedPdf } from "./steps/scanned-pdf";
import type { GenerationModel } from "@/lib/translation/generation-provenance";
import {
  INVALID_TRANSLATION_MODEL_MESSAGE,
  MACHINE_TRANSLATION_NOT_SUPPORTED,
  MACHINE_TRANSLATION_NOT_SUPPORTED_MESSAGE,
  translationModelGroupsSource,
  TRANSLATION_MODEL_KEY_MISSING,
  type TranslationModelChoice,
  type TranslationModelGroup,
} from "@/lib/translation/translation-model-choice";
import { safeErrorMessage } from "@/lib/safe-error-log-fields";

const PDF_SCRIPT_UNSUPPORTED_MESSAGE = "pdf script unsupported";
const PDF_RENDER_FAILED_MESSAGE = "pdf render failed";
/** Strings in a file from which fewer languages are prepared at once. */
const LARGE_FILE_STRING_COUNT = 2_000;
const PREPARATION_CONCURRENCY = 4;
/**
 * One at a time: matching is synchronous CPU work, so languages prepared together only take turns
 * on one thread while each holds its own memory slice, and one running out of memory kills both.
 */
const LARGE_FILE_PREPARATION_CONCURRENCY = 1;

/**
 * How many languages are prepared against the memory at once. Each holds its own matches and
 * copies of the file's strings in one function, so a large file prepares fewer side by side.
 */
function filePreparationConcurrency(stringCount: number): number {
  return stringCount >= LARGE_FILE_STRING_COUNT
    ? LARGE_FILE_PREPARATION_CONCURRENCY
    : PREPARATION_CONCURRENCY;
}

function shellSingleQuote(value: string) {
  return value.replaceAll("'", "'\\''");
}

function sanitizeSandboxFilename(filename: string): string {
  return filename.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function getSandboxInputFilename(attachmentFilename: string): string {
  return sanitizeSandboxFilename(attachmentFilename);
}

function getSandboxOutputFilename(attachmentFilename: string, targetLocale: string): string {
  return withLocaleSuffix(sanitizeSandboxFilename(attachmentFilename), targetLocale);
}

function getSandboxOutputFilenamePattern(attachmentFilename: string): string {
  const inputFilename = sanitizeSandboxFilename(attachmentFilename);
  const lastDot = inputFilename.lastIndexOf(".");
  if (lastDot === -1) {
    return `${inputFilename}-{{target}}`;
  }

  const name = inputFilename.slice(0, lastDot);
  const ext = inputFilename.slice(lastDot);
  return `${name}-{{target}}${ext}`;
}

function xlsxFilename(filename: string): string {
  return filename.replace(/\.xls$/i, ".xlsx");
}

function fileExtension(filename: string): string | null {
  const lastDot = filename.lastIndexOf(".");
  if (lastDot === -1 || lastDot === filename.length - 1) {
    return null;
  }
  return filename.slice(lastDot).toLowerCase();
}

/** Classify CLI failures using only known safe substrings — never log raw CLI output. */
function classifyCliFailureKind(output: string): string {
  if (output.includes("markdown AST parity mismatch")) {
    return "markdown_ast_parity_mismatch";
  }
  if (output.includes("markdown parity retry exhausted")) {
    return "markdown_parity_retry_exhausted";
  }
  if (output.includes("placeholder parity")) {
    return "placeholder_parity_mismatch";
  }
  if (output.includes("escapes root")) {
    return "path_escapes_root";
  }
  if (
    output.includes("OPENAI_API_KEY") ||
    output.includes("AI_GATEWAY_API_KEY") ||
    output.includes("ANTHROPIC_API_KEY") ||
    output.includes("GEMINI_API_KEY") ||
    output.includes("GROQ_API_KEY") ||
    output.includes("MISTRAL_API_KEY")
  ) {
    return "missing_openai_api_key";
  }
  if (output.includes("planning tasks")) {
    return "planning_failed";
  }
  if (output.includes("no extension")) {
    return "missing_file_extension";
  }
  if (excelTargetColumnMissingLocales(output).length > 0) {
    return "excel_target_column_missing";
  }
  if (output.includes("translation file parser")) {
    return "parser_failed";
  }
  return "unknown";
}

function formatDetectionLabel(input: {
  fileFormat?: string | null;
  sourceExtension?: string | null;
  sandboxInputExtension?: string | null;
}): string | null {
  const fileFormat = input.fileFormat?.trim();
  if (fileFormat) {
    return fileFormat;
  }
  const extension = input.sandboxInputExtension?.trim() || input.sourceExtension?.trim();
  if (extension) {
    return extension.startsWith(".") ? extension.slice(1) : extension;
  }
  return null;
}

/** `classifyCliFailureKind` values of a source file `hl` cannot read. */
const UNPARSABLE_SOURCE_KINDS: ReadonlySet<string> = new Set([
  "parser_failed",
  "missing_file_extension",
]);

function cliFailureKindFromMessage(message: string): string | null {
  const match = /kind=([a-z0-9_]+)/i.exec(message);
  return match?.[1] ?? null;
}

function resolveSupportedFormat(detection?: {
  fileFormat?: string | null;
  sourceExtension?: string | null;
  sandboxInputExtension?: string | null;
}): SupportedTranslationFileFormat | null {
  const fileFormat = detection?.fileFormat?.trim();
  if (
    fileFormat &&
    isSupportedFileTranslationFileFormat(fileFormat as SupportedTranslationFileFormat)
  ) {
    return fileFormat as SupportedTranslationFileFormat;
  }

  const extension = detection?.sandboxInputExtension?.trim() || detection?.sourceExtension?.trim();
  if (!extension) {
    return null;
  }
  return inferSupportedFileTranslationFileFormat(
    `file${extension.startsWith(".") ? extension : `.${extension}`}`,
  );
}

function userFacingTranslationFailureReason(
  message: string,
  detection?: {
    fileFormat?: string | null;
    sourceExtension?: string | null;
    sandboxInputExtension?: string | null;
  },
): string {
  const kind = cliFailureKindFromMessage(message);
  const supportedFormat = resolveSupportedFormat(detection);
  const detected = detection ? formatDetectionLabel(detection) : null;
  const label = detected || supportedFormat;

  if (kind === "markdown_ast_parity_mismatch" || kind === "markdown_parity_retry_exhausted") {
    return "markdown translation finished but the output structure no longer matched the source. Try again, or simplify complex markdown in the source file.";
  }
  if (kind === "placeholder_parity_mismatch") {
    return "the translation changed placeholders or markup that must stay identical to the source.";
  }
  if (kind === "missing_openai_api_key") {
    return "something went wrong while setting up the translation environment on our end.";
  }
  if (kind === "excel_target_column_missing") {
    return "set a target column for each target language in the file's Import filters, then run the job again.";
  }
  if (kind === "parser_failed" || kind === "missing_file_extension") {
    if (label && !supportedFormat) {
      return `the detected file format (${label}) is not supported for file translation.`;
    }
    return label
      ? `the ${label} file couldn't be parsed for translation.`
      : "the file couldn't be parsed for translation.";
  }

  if (supportedFormat && label) {
    return `translating the ${label} file failed. This is usually temporary. Try again.`;
  }
  if (label) {
    return `the detected file format (${label}) may not be supported, or the content didn't match what the translator expected.`;
  }
  return "the file format may not be supported, or the content didn't match what the translator expected.";
}

function isSandboxDisconnectMessage(message: string): boolean {
  return (
    message.includes("Sandbox stream was closed and is not accepting commands") ||
    message.includes("sandbox_stream_closed") ||
    message.includes("stream_ended_early") ||
    message.includes("sandbox_disconnect") ||
    message === "terminated" ||
    message.includes("fetch failed") ||
    message.includes("ECONNRESET") ||
    message.includes("UND_ERR_")
  );
}

function isSandboxTimeoutError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const err = error as { name?: unknown; code?: unknown };
  return err.name === "SandboxCommandTimeoutError" || err.code === "sandbox_timeout";
}

type FileTranslationStage = "prepare" | "extract" | "translate" | "build_output" | "save_output";

/** The job did not start, because the credit for it could not be held. */
const CREDIT_REFUSALS: ReadonlySet<string> = new Set<FileTranslationWorkflowErrorCode>([
  "ai_credit_too_low",
  "ai_features_check_failed",
]);

/** Failures with a message of their own that says more than why their strings failed. */
const SELF_EXPLAINED_FAILURES: ReadonlySet<string> = new Set<FileTranslationWorkflowErrorCode>([
  "excel_target_column_missing",
  "pdf_render_failed",
  "pdf_script_unsupported",
  "scanned_pdf_unreadable",
  "provider_key_rejected",
  "translation_model_key_missing",
  "machine_translation_not_supported",
  "ai_credit_too_low",
  "ai_features_check_failed",
]);

/** Why one language failed: its strings without a translation, by reason. */
function localeFailureDetails(counts: FailureCounts, error: unknown): JobFailureCause {
  const cause = mainFailureCause(counts);
  if (cause) return { cause, failureCounts: counts };
  // Every string has a translation, so what failed is the file.
  return SELF_EXPLAINED_FAILURES.has(fileTranslationWorkflowErrorKind(error))
    ? {}
    : { cause: "output_assembly_failed" };
}

/**
 * Why the job's languages failed. `cause` replaces the recorded message on the job page, so it is
 * left out when the message is more exact: a self-explained failure, or strings nobody answered.
 */
function jobFailureDetails(counts: FailureCounts, error: unknown) {
  const kind = fileTranslationWorkflowErrorKind(error);
  const main = mainFailureCause(counts);
  const parseFailed =
    kind === "source_entries_failed" &&
    UNPARSABLE_SOURCE_KINDS.has(
      cliFailureKindFromMessage(error instanceof Error ? error.message : "") ?? "",
    );
  const cause: FailureCause | "parse_failed" | undefined = parseFailed
    ? "parse_failed"
    : main === "no_answer" || SELF_EXPLAINED_FAILURES.has(kind)
      ? undefined
      : main;
  return {
    ...(cause ? { cause } : {}),
    ...(main ? { failureCounts: counts } : {}),
  };
}

/**
 * Why an image or a video failed. The message of a failed step names its function, so the job page
 * shows the cause's own text in its place.
 */
function mediaFailureCause(code: string, message: string): string {
  return message.includes("ai_credit_insufficient") ? "ai_credit_exhausted" : code;
}

/** The recorded reason of a cause, or null when the error's own message is better. */
function jobFailureCauseMessage(cause: FailureCause | "parse_failed" | undefined): string | null {
  return cause && cause !== "parse_failed" ? failureCauseMessage(cause) : null;
}

function leftoverFileTranslationDetails(
  error: unknown,
  detection?: {
    fileFormat?: string | null;
    sourceExtension?: string | null;
    sandboxInputExtension?: string | null;
  },
  failureCounts: FailureCounts = {},
): { message: string; code: string } & JobFailureCause {
  const failure = jobFailureDetails(failureCounts, error);
  if (error) {
    return {
      ...failure,
      message: jobFailureCauseMessage(failure.cause) ?? userFacingFailureReason(error, detection),
      code: fileTranslationWorkflowErrorKind(error),
    };
  }
  return {
    ...failure,
    message:
      "the translation could not finish every locale. This is usually temporary. A retry was started.",
    code: "leftover_locales",
  };
}

function userFacingFailureReason(
  error: unknown,
  detection?: {
    fileFormat?: string | null;
    sourceExtension?: string | null;
    sandboxInputExtension?: string | null;
  },
): string {
  const message = error instanceof Error ? error.message : "Unknown translation failure";

  if (
    isFileTranslationWorkflowError(error) &&
    (error.code === "scanned_pdf_unreadable" ||
      error.code === "excel_target_column_missing" ||
      error.code === "provider_key_rejected" ||
      CREDIT_REFUSALS.has(error.code))
  ) {
    return message;
  }

  if (message.startsWith("glossary validation failed")) {
    return message;
  }

  if (message.includes(TRANSLATION_MODEL_KEY_MISSING)) {
    return "the model this job asks for belongs to a provider whose key was removed. Add the key back in AI engine, or pick another model.";
  }

  if (message.includes(MACHINE_TRANSLATION_NOT_SUPPORTED)) {
    return MACHINE_TRANSLATION_NOT_SUPPORTED_MESSAGE;
  }

  if (isSandboxDisconnectMessage(message)) {
    return "the translation environment disconnected mid-run. This is usually temporary. Try again.";
  }

  if (
    message.includes("hyperlocalise CLI installation failed") ||
    message.includes("sandbox tool installation failed")
  ) {
    return "something went wrong while setting up the translation environment on our end.";
  }

  if (message.includes("failed to download attachment")) {
    return "the attachment couldn't be retrieved. It may have been too large or the link expired.";
  }

  if (message.includes("translation failed") || message.includes("failed to extract entries")) {
    return userFacingTranslationFailureReason(message, detection);
  }

  if (message.startsWith(PDF_SCRIPT_UNSUPPORTED_MESSAGE)) {
    return "the translated text uses a script the PDF writer can't render yet, such as Arabic, Hebrew, or Indic scripts.";
  }

  if (message.startsWith(PDF_RENDER_FAILED_MESSAGE)) {
    return "the translations finished, but they couldn't be written back into the PDF.";
  }

  if (message.includes("failed to read translated file")) {
    return "the translation finished, but the output file couldn't be read back. This is usually temporary.";
  }

  if (isSandboxTimeoutError(error)) {
    return "the translation took too long to finish. Try the job again.";
  }

  return "the translation failed before it could finish. This is usually temporary.";
}

function heldCountPayload(heldCount: number) {
  return heldCount > 0 ? { heldCount } : {};
}

function localeOutcomeEvents(
  outputFiles: ReadonlyArray<{ fileId: string; locale: string }>,
  failedLocales: readonly string[],
  failureOf: (locale: string) => JobFailureCause,
  heldCountOf: (locale: string) => number,
): JobEventInput[] {
  return [
    ...outputFiles.map((file): JobEventInput => ({
      type: "locale_completed",
      locale: file.locale,
      payload: { fileId: file.fileId, ...heldCountPayload(heldCountOf(file.locale)) },
    })),
    ...failedLocales.map((locale): JobEventInput => ({
      type: "locale_failed",
      locale,
      payload: failureOf(locale),
    })),
  ];
}

async function createSandboxStep() {
  "use step";
  const { createTranslationSandbox } = await import("@/lib/translation/sandbox");
  return createTranslationSandbox();
}

async function updateSandboxTimeoutStep(sandboxId: string, timeoutMs: number) {
  "use step";
  const { updateTranslationSandboxTimeout } = await import("@/lib/translation/sandbox");
  return updateTranslationSandboxTimeout(sandboxId, timeoutMs);
}

async function prepareSandboxStep(sandboxId: string) {
  "use step";
  const { prepareSandbox } = await import("@/lib/translation/sandbox");
  return prepareSandbox(sandboxId);
}

async function writeSourceFileStep(sandboxId: string, filename: string, content: Buffer | string) {
  "use step";
  const { writeFileToSandbox } = await import("@/lib/translation/sandbox");
  const { withoutGettextByteOrderMark } = await import("@/lib/projects/files/text-file-encoding");
  return writeFileToSandbox(
    sandboxId,
    filename,
    withoutGettextByteOrderMark(
      filename,
      typeof content === "string" ? Buffer.from(content, "utf8") : content,
    ),
  );
}

async function recreateSandboxWithSourceStep(input: {
  previousSandboxId: string | null;
  filename: string;
  content: Buffer | string;
  timeoutMs: number;
}) {
  "use step";
  const {
    createTranslationSandbox,
    prepareSandbox,
    disposeTranslationSandbox,
    writeFileToSandbox,
  } = await import("@/lib/translation/sandbox");
  const { withoutGettextByteOrderMark } = await import("@/lib/projects/files/text-file-encoding");

  if (input.previousSandboxId) {
    try {
      await disposeTranslationSandbox(input.previousSandboxId);
    } catch {
      // Best-effort cleanup of the dead sandbox.
    }
  }

  const { sandboxId } = await createTranslationSandbox(input.timeoutMs);
  await prepareSandbox(sandboxId);
  await writeFileToSandbox(
    sandboxId,
    input.filename,
    withoutGettextByteOrderMark(
      input.filename,
      typeof input.content === "string" ? Buffer.from(input.content, "utf8") : input.content,
    ),
  );
  return { sandboxId };
}

async function runTranslationStep(
  sandboxId: string,
  inputFile: string,
  outputPattern: string,
  sourceLocale: string | null,
  targetLocales: string[],
  instructions: string | null,
  context: SandboxTranslationContext,
  prefilledByLocale: Record<string, Record<string, string>>,
  options?: {
    force?: boolean;
    maxTranslations?: number;
    organizationId?: string;
    jobId?: string;
    /** The model the job names; the workspace default when null. */
    model?: TranslationModelChoice | null;
    /** The source's import settings; `hl run` reads and writes the file through them. */
    importSettings?: CliImportSettings | null;
  },
) {
  "use step";

  const {
    buildMultiLocaleTempConfig,
    getSandboxTranslationEnv,
    isSandboxDisconnectError,
    readSandboxCliTokenUsage,
    recoverTranslationSandboxSession,
    runSandboxCommand,
    sandboxI18nConfigPath,
    sandboxTranslationCommandTimeoutMs,
    writeFileToSandbox,
    writeTempConfig,
  } = await import("@/lib/translation/sandbox");
  const { appendHlRunReportOutput } = await import("@/lib/translation/cli-token-usage");
  const { loadSandboxByokCredential } = await import("@/lib/translation/sandbox-byok");
  const { isSandboxMachineTranslation, sandboxLaraEngineId } =
    await import("@/lib/translation/sandbox-llm");
  let byok: Awaited<ReturnType<typeof loadSandboxByokCredential>> = null;
  if (options?.organizationId) {
    try {
      byok = await loadSandboxByokCredential(options.organizationId, options.model);
    } catch (error) {
      if (error instanceof Error && error.message === TRANSLATION_MODEL_KEY_MISSING) {
        return { ok: false as const, reason: TRANSLATION_MODEL_KEY_MISSING };
      }
      if (error instanceof Error && error.message === MACHINE_TRANSLATION_NOT_SUPPORTED) {
        return { ok: false as const, reason: MACHINE_TRANSLATION_NOT_SUPPORTED };
      }
      throw error;
    }
  }

  const { randomUUID } = await import("node:crypto");
  const invocationId = randomUUID();
  const reportPath = `/tmp/report-${invocationId}.json`;
  // What happened to every string. The CLI writes it even when the run fails.
  const entriesPath = `/tmp/entries-${invocationId}.json`;
  const outputEntriesFlag = ` --output-entries '${shellSingleQuote(entriesPath)}'`;
  // Written on every run, so a recreated sandbox has it too.
  const importSettingsPath = await writeImportSettingsToSandbox(sandboxId, options?.importSettings);
  const config = buildMultiLocaleTempConfig(
    inputFile,
    outputPattern,
    sourceLocale,
    targetLocales,
    instructions,
    context,
    byok,
    importSettingsPath,
  );
  await writeTempConfig(sandboxId, config, sandboxI18nConfigPath);

  const localeFlags =
    targetLocales.length > 0
      ? targetLocales.map((locale) => `--locale '${shellSingleQuote(locale)}'`).join(" ")
      : "";

  let prefilledFlags = "";
  const localesWithPrefill = Object.entries(prefilledByLocale).filter(
    ([, entries]) => Object.keys(entries).length > 0,
  );
  if (localesWithPrefill.length > 0) {
    // The CLI converts stored HTML translations from older key layouts itself and reports the
    // ones it cannot use, so they go as they are.
    const nested = Object.fromEntries(localesWithPrefill);
    const prefilledPath = "/tmp/prefilled-by-locale.json";
    await writeFileToSandbox(sandboxId, prefilledPath, Buffer.from(JSON.stringify(nested), "utf8"));
    prefilledFlags = ` --prefilled-entries '${shellSingleQuote(prefilledPath)}'`;
  }

  const localeArg = localeFlags ? ` ${localeFlags}` : "";
  // First runs use --force for a clean slate. Same-sandbox retries omit it so
  // `.hyperlocalise.lock.json` can skip completed tasks / resume checkpoints.
  const forceFlag = options?.force === false ? "" : " --force";
  const maxTranslations = options?.maxTranslations;
  const maxTranslationsFlag =
    typeof maxTranslations === "number" && maxTranslations > 0
      ? ` --max-translations ${maxTranslations}`
      : "";
  try {
    const result = await runSandboxCommand(
      sandboxId,
      "bash",
      [
        "-lc",
        appendHlRunReportOutput(
          `hl run --config '${shellSingleQuote(sandboxI18nConfigPath)}'${localeArg}${forceFlag}${maxTranslationsFlag} --keep-completed-on-failure --workers 4 --progress off${prefilledFlags}${outputEntriesFlag}`,
          reportPath,
        ),
      ],
      {
        env: getSandboxTranslationEnv(byok),
        timeoutMs: sandboxTranslationCommandTimeoutMs,
      },
    );
    const writtenEntries = await readHlRunWrittenEntries(sandboxId, entriesPath, options?.jobId);
    const { readTranslatedFile } = await import("@/lib/translation/sandbox");
    const report = (await readTranslatedFile(sandboxId, reportPath)).toString("utf8");
    const reportPayload = JSON.parse(report) as unknown;
    const progress = fileTranslationReportSchema.parse(reportPayload);
    const tokenUsage = withCliBillingMetadata(
      await readSandboxCliTokenUsage(sandboxId, reportPath),
      byok,
    );
    const failures = workspaceKeyFailures({
      causesByLocale: writtenEntries.failureCausesByLocale,
      provider: byok && !byok.managed ? byok.provider : null,
      output: progress.failed > 0 ? result.output : "",
    });
    return {
      ok: true as const,
      ...result,
      progress,
      tokenUsage,
      /** Whether a machine translation engine translated, not an LLM. */
      machineTranslation: isSandboxMachineTranslation(byok),
      /** The Lara engine that translated, whose characters we bill. */
      laraEngineId: sandboxLaraEngineId(byok),
      writtenKeysByLocale: writtenEntries.writtenKeysByLocale,
      translatedKeysByLocale: writtenEntries.translatedKeysByLocale,
      failureCausesByLocale: failures.causesByLocale,
      keyRefusedBy: failures.keyRefusedBy,
      // CLIs before `error.reason` only print it.
      targetColumnMissingLocales: [
        ...new Set([
          ...writtenEntries.targetColumnMissingLocales,
          ...excelTargetColumnMissingLocales(result.output),
        ]),
      ],
    };
  } catch (error) {
    // Returned as data, so the workflow can recreate the sandbox when session recovery inside
    // runSandboxCommand is not enough. Anything else thrown is a crash.
    if (isSandboxDisconnectError(error)) {
      try {
        await recoverTranslationSandboxSession(sandboxId);
      } catch {
        // Ignore — workflow will recreate.
      }
      return { ok: false as const, reason: "sandbox_disconnect" as const };
    }
    if (isSandboxTimeoutError(error)) {
      return { ok: false as const, reason: "sandbox_timeout" as const };
    }
    throw error;
  }
}
runTranslationStep.maxRetries = 0;

/**
 * Renames failures of the workspace's own provider key, which the workspace can fix, and names the
 * provider when it refused the key.
 */
function workspaceKeyFailures(input: {
  causesByLocale: Record<string, Record<string, FailureCause>>;
  /** The provider of the workspace's own key; null on the managed gateway. */
  provider: OwnKeyProvider | null;
  output: string;
}) {
  // CLIs before `error.reason` report every model failure as `model_error` and only print why.
  const printed = rejectedKeyProvider(input.output);
  if (!input.provider && !printed) {
    return { causesByLocale: input.causesByLocale, keyRefusedBy: null };
  }
  const causesByLocale = Object.fromEntries(
    Object.entries(input.causesByLocale).map(([locale, causes]) => [
      locale,
      Object.fromEntries(
        Object.entries(causes).map(([key, cause]) => [
          key,
          printed && cause === "model_error"
            ? ("provider_key_rejected" as const)
            : workspaceKeyFailureCause(cause),
        ]),
      ),
    ]),
  );
  const refused = Object.values(causesByLocale).some((causes) =>
    Object.values(causes).includes("provider_key_rejected"),
  );
  return { causesByLocale, keyRefusedBy: printed ?? (refused ? input.provider : null) };
}

/**
 * Reads what `hl run --output-entries` wrote. The CLI writes it even when the run fails, so a
 * missing or unreadable file means the run broke before it finished, and the step fails.
 */
async function readHlRunWrittenEntries(sandboxId: string, path: string, jobId?: string) {
  const { readTranslatedFile } = await import("@/lib/translation/sandbox");
  const { readSandboxHlRunWrittenEntries } = await import("@/lib/translation/hl-run-entries");
  const result = await readSandboxHlRunWrittenEntries(sandboxId, path, readTranslatedFile);
  if (!result.ok) {
    console.warn("[file-translation-workflow] hl run entries not read", {
      jobId,
      sandboxId,
      reason: result.reason,
    });
    throw new Error(`hl run entries ${result.reason}`);
  }
  console.info("[file-translation-workflow] hl run entries", {
    jobId,
    sandboxId,
    ...result.written.summary,
  });
  return result.written;
}

/** Writes the source's import settings into the sandbox; returns their path, or null. */
async function writeImportSettingsToSandbox(
  sandboxId: string,
  settings: CliImportSettings | null | undefined,
): Promise<string | null> {
  if (!settings) {
    return null;
  }
  const { writeFileToSandbox } = await import("@/lib/translation/sandbox");
  const { IMPORT_SETTINGS_SANDBOX_FILENAME } =
    await import("@/lib/projects/files/import-settings-cli");
  await writeFileToSandbox(
    sandboxId,
    IMPORT_SETTINGS_SANDBOX_FILENAME,
    Buffer.from(JSON.stringify(settings), "utf8"),
  );
  return IMPORT_SETTINGS_SANDBOX_FILENAME;
}

/**
 * A source's saved import settings, read by `hl entries` and `hl run` themselves, or null when
 * the settings for the file's format are not active.
 */
async function readImportSettingsStep(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  branchName?: string | null;
}): Promise<CliImportSettings | null> {
  "use step";
  const { cliImportSettings } = await import("@/lib/projects/files/import-settings-cli");
  const { sourcePathImportKind } =
    await import("@/lib/projects/files/source-file-import-settings-schema");
  if (!sourcePathImportKind(input.sourcePath)) {
    return null;
  }
  const { getRepositorySourceFileImportSettings } =
    await import("@/lib/projects/files/source-file-import-settings");
  const saved = await getRepositorySourceFileImportSettings(input);
  return cliImportSettings(input.sourcePath, saved?.importSettings);
}

async function extractEntriesStep(
  sandboxId: string,
  path: string,
  options?: { sourcePath?: string; sourceLocale?: string; locale?: string },
  importSettings?: CliImportSettings | null,
) {
  "use step";
  // Use extractSandboxEntries so UTF-8 entries are read via binary file IO,
  // not sandbox stdout string capture (which can turn multi-byte chars into �).
  const { extractSandboxEntries } = await import("@/lib/translation/sandbox");
  const importSettingsPath = await writeImportSettingsToSandbox(sandboxId, importSettings);
  const result = await extractSandboxEntries(sandboxId, path, {
    ...options,
    ...(importSettingsPath ? { importSettingsPath } : {}),
  });
  if (!result.ok) {
    return {
      ok: false as const,
      isScannedPdf: isScannedPdfCliOutput(result.output),
      exitCode: result.exitCode,
      kind: classifyCliFailureKind(result.output),
    };
  }
  return { ok: true as const, entries: hlEntriesPayloadToStringMap(result.entries) };
}

async function readOutputStep(sandboxId: string, outputFile: string, _attempt: 1 | 2) {
  "use step";
  const { readTranslatedFile } = await import("@/lib/translation/sandbox");
  return readTranslatedFile(sandboxId, outputFile);
}

async function stopSandboxStep(sandboxId: string) {
  "use step";
  const { disposeTranslationSandbox } = await import("@/lib/translation/sandbox");
  return disposeTranslationSandbox(sandboxId);
}

async function logDiagnosticsStep(
  jobId: string,
  targetLocale: string,
  content: Buffer,
  outputFilename: string,
) {
  "use step";

  const { logTranslatedFileDiagnostics } = await import("@/lib/translation/diagnostics");
  return logTranslatedFileDiagnostics(
    jobId,
    "file-translation",
    targetLocale,
    content,
    outputFilename,
  );
}

async function assembleFileTranslationContextStep(input: {
  jobId: string;
  projectId: string;
  sourceLocale: string;
  targetLocales: string[];
  sourceContent?: Uint8Array;
  /** Text to match glossary terms against when the file bytes are not text. */
  sourceText?: string;
  metadata?: Record<string, string>;
  /** The models the job translates on, with the languages of each. */
  modelGroups: TranslationModelGroup[];
  /**
   * Gateway model that generates the output when it is not the sandbox text model,
   * such as the image model. Recorded as the job's generation model.
   */
  generationModelId?: string;
}) {
  "use step";

  const { and, eq } = await import("drizzle-orm");
  const { db, schema } = await import("@/lib/database/client");
  const { updateJobs } = await import("@/lib/job-change-events/job-writes");
  const { listGlossaryTermsForProject, FILE_TRANSLATION_GLOSSARY_PAIR_LIMIT } =
    await import("@/lib/glossary/query-glossary-terms");
  const { sourceContainsTerm } =
    await import("@/lib/glossary/validate-glossary-terms-in-translation");

  const [project] = await db
    .select({
      id: schema.projects.id,
      name: schema.projects.name,
      organizationId: schema.projects.organizationId,
      translationContext: schema.projects.translationContext,
    })
    .from(schema.projects)
    .where(eq(schema.projects.id, input.projectId))
    .limit(1);

  if (!project) {
    throw new Error(`project ${input.projectId} not found`);
  }

  const { resolveWorkspaceKnowledgeFlag } = await import("@/lib/flags/workspace-flags");
  const { loadTranslationGuidelines } = await import("@/lib/translation/context");
  const { loadSandboxByokCredential } = await import("@/lib/translation/sandbox-byok");
  const { isSandboxMachineTranslation, resolveSandboxLlmProfile, sandboxMachineTranslationModel } =
    await import("@/lib/translation/sandbox-llm");
  const { env } = await import("@/lib/env");
  const { generationModelFromGatewayId, generationModelsOf, glossaryUses, NO_GUIDELINES_USED } =
    await import("@/lib/translation/generation-provenance");
  const { recordJobGenerationProvenance } =
    await import("@/lib/translation/generation-provenance-store");

  const { glossarySourceText, guidelineSourceText } = resolveFileTranslationSourceTexts(
    input.sourceText ?? input.sourceContent ?? "",
  );
  const jobContext = fileTranslationJobContext(input.metadata);
  const knowledgeMemoryEnabled = await resolveWorkspaceKnowledgeFlag({
    organizationId: project.organizationId,
  }).catch(() => false);
  const modelGroups: Array<{
    byok: Awaited<ReturnType<typeof loadSandboxByokCredential>>;
    locales: string[];
  }> = [];
  for (const { model, locales } of input.generationModelId
    ? [{ model: null, locales: input.targetLocales }]
    : input.modelGroups) {
    try {
      modelGroups.push({
        byok: input.generationModelId
          ? null
          : await loadSandboxByokCredential(project.organizationId, model),
        locales,
      });
    } catch (error) {
      // The languages of the other models still translate. The run of this one says what is wrong.
      const canGoOnWithoutIt =
        input.modelGroups.length > 1 &&
        error instanceof Error &&
        (error.message === TRANSLATION_MODEL_KEY_MISSING ||
          error.message === MACHINE_TRANSLATION_NOT_SUPPORTED);
      if (!canGoOnWithoutIt) throw error;
    }
  }
  // An engine takes no guidelines, glossary or instructions. Glossary terms still check its answers.
  const promptedLocales = modelGroups.flatMap(({ byok, locales }) =>
    isSandboxMachineTranslation(byok) ? [] : locales,
  );
  const machineTranslation = promptedLocales.length === 0;
  const [attachedTerms, guidelines] = await Promise.all([
    listGlossaryTermsForProject({
      organizationId: project.organizationId,
      projectId: input.projectId,
      sourceLocale: input.sourceLocale,
      targetLocales: input.targetLocales,
      maxPairs: FILE_TRANSLATION_GLOSSARY_PAIR_LIMIT,
    }),
    knowledgeMemoryEnabled && !machineTranslation
      ? loadTranslationGuidelines({
          project,
          sourceLocale: input.sourceLocale,
          targetLocales: promptedLocales,
          sourceText: guidelineSourceText,
          context: jobContext,
          metadata: input.metadata,
        })
      : null,
  ]);

  const { unsupportedEngineLocales } = await import("@/lib/translation/lara-file-translation");
  const unsupportedLocales: string[] = [];
  for (const { byok, locales } of modelGroups) {
    if (!isSandboxMachineTranslation(byok)) continue;
    unsupportedLocales.push(...(await unsupportedEngineLocales(byok, input.sourceLocale, locales)));
  }

  const matchedTerms = attachedTerms
    .filter((term) => sourceContainsTerm(glossarySourceText, term))
    .slice(0, 50);
  const glossaryTerms = matchedTerms.map(
    ({
      sourceTerm,
      targetTerm,
      targetLocale,
      description,
      forbidden,
      caseSensitive,
      exactFormOnly,
      acceptedTargetTerms,
      overriddenBy,
    }) => ({
      sourceTerm,
      targetTerm,
      targetLocale,
      description,
      forbidden,
      caseSensitive,
      ...(exactFormOnly ? { exactFormOnly } : {}),
      ...(acceptedTargetTerms ? { acceptedTargetTerms } : {}),
      ...(overriddenBy ? { overriddenBy } : {}),
    }),
  );

  const context = {
    projectName: project.name,
    projectTranslationContext: project.translationContext,
    jobContext,
    knowledgeMemory: guidelines?.text || null,
    glossaryTerms,
  } satisfies SandboxTranslationContext;

  const generationModel = (
    byok: Awaited<ReturnType<typeof loadSandboxByokCredential>>,
  ): GenerationModel => {
    if (input.generationModelId) {
      return generationModelFromGatewayId(input.generationModelId, "gateway");
    }
    if (isSandboxMachineTranslation(byok)) {
      const { modelId, credentialSource } = sandboxMachineTranslationModel(byok);
      return generationModelFromGatewayId(modelId, credentialSource);
    }
    const { provider, model } = resolveSandboxLlmProfile(env, byok);
    if (byok && !byok.managed) return { provider, model, credentialSource: "byok" };
    return provider === "ai_gateway"
      ? generationModelFromGatewayId(model, "gateway")
      : { provider, model, credentialSource: "gateway" };
  };
  await recordJobGenerationProvenance(input.jobId, {
    guidelines: guidelines?.used ?? NO_GUIDELINES_USED,
    // Only a prompt is given terms and instructions.
    glossaries: machineTranslation ? [] : glossaryUses(matchedTerms),
    translationMemories: [],
    customInstructions: !machineTranslation && Boolean(input.metadata?.instructions?.trim()),
    ...generationModelsOf(
      modelGroups.map(({ byok, locales }) => ({ model: generationModel(byok), locales })),
    ),
  });

  await updateJobs(db, {
    set: {
      contextSnapshot: {
        assembledAt: new Date().toISOString(),
        project,
        job: {
          sourceLocale: input.sourceLocale,
          targetLocales: input.targetLocales,
          metadata: input.metadata,
        },
        glossaryTerms,
      },
    },
    where: and(eq(schema.jobs.id, input.jobId), eq(schema.jobs.projectId, input.projectId)),
  });

  return {
    context,
    unsupportedLocales,
    knowledgeMemoryEnabled: knowledgeMemoryEnabled && !machineTranslation,
    guidelineTrace: guidelines?.trace ?? null,
  };
}

/** How often a job checks whether its source file is read, and how many times: two minutes. */
const SOURCE_INGEST_POLL_INTERVAL_MS = 2_000;
const SOURCE_INGEST_MAX_POLLS = 60;

/** Goes on after the last check, so a file that cannot be read does not hold the job for good. */
async function waitForSourceIngest(scope: Parameters<typeof getSourceIngestReadinessStep>[0]) {
  for (let poll = 0; poll < SOURCE_INGEST_MAX_POLLS; poll += 1) {
    if ((await getSourceIngestReadinessStep(scope)) !== "waiting") return;
    await sleep(SOURCE_INGEST_POLL_INTERVAL_MS);
  }
}

export async function fileTranslationJobWorkflow(event: TranslationJobEventData) {
  "use workflow";

  const { workflowRunId } = getWorkflowMetadata();
  const claim = await claimTranslationJobStep({ event, runId: workflowRunId });

  if (claim.kind === "skipped") {
    return claim.job;
  }

  if (claim.job.type !== "file") {
    throw new Error(`fileTranslationJobWorkflow received non-file job: ${claim.job.type}`);
  }

  const jobInput =
    event.type === "file"
      ? (claim.job.inputPayload as {
          sourceFileId: string;
          fileFormat: string;
          sourceLocale: string;
          targetLocales: string[];
          metadata?: Record<string, string>;
          ignoreTranslationMemory?: boolean;
          pretranslation?: PretranslationOverride;
          branch?: string;
        })
      : null;

  if (!jobInput) {
    await failTranslationJobStep({
      jobId: claim.job.id,
      projectId: claim.job.projectId,
      workflowRunId: claim.job.workflowRunId,
      code: "invalid_file_job_input",
      message: "missing or invalid file translation job input",
    });
    throw new Error("invalid file job input");
  }
  // A retry of the languages left runs only those; the job keeps its full list.
  const parsedInput = event.targetLocales?.length
    ? { ...jobInput, targetLocales: event.targetLocales }
    : jobInput;

  const recordEvents = async (events: JobEventInput[]) => {
    if (events.length === 0) return;
    await recordJobEventsStep({
      jobId: claim.job.id,
      workflowRunId: claim.job.workflowRunId,
      events,
    });
  };
  await recordEvents([
    { type: "job_started", payload: { targetLocales: parsedInput.targetLocales } },
  ]);

  let organizationId: string;
  try {
    organizationId = await getProjectOrganizationStep(claim.job.projectId);
  } catch {
    await failTranslationJobStep({
      jobId: claim.job.id,
      projectId: claim.job.projectId,
      workflowRunId: claim.job.workflowRunId,
      code: "translation_project_not_found",
      message: `project ${claim.job.projectId} not found`,
    });
    throw new Error("project not found");
  }

  // A pinned model that no longer validates fails the job here, before any step reads it.
  const jobModels = await resolveTranslationModelGroupsStep({
    organizationId,
    metadata: parsedInput.metadata,
    targetLocales: parsedInput.targetLocales,
  });
  if (!jobModels.ok) {
    await failTranslationJobStep({
      jobId: claim.job.id,
      projectId: claim.job.projectId,
      workflowRunId: claim.job.workflowRunId,
      code: jobModels.code,
      message: INVALID_TRANSLATION_MODEL_MESSAGE,
    });
    return { status: "failed" as const, reason: jobModels.code };
  }
  const modelGroups = jobModels.groups;
  const modelGroupOf = (locale: string) =>
    modelGroups.find(({ locales }) => locales.includes(locale))!;
  /** The languages split by model, because one `hl run` uses one model. */
  const byModel = (locales: readonly string[]) =>
    modelGroups
      .map((group) => group.locales.filter((locale) => locales.includes(locale)))
      .filter((group) => group.length > 0);
  const aiFeatures = await ensureAiFeaturesAllowedStep({
    organizationId,
    projectId: claim.job.projectId,
    modelSource: translationModelGroupsSource(modelGroups),
  });
  if (!aiFeatures.ok) {
    await failTranslationJobStep({
      jobId: claim.job.id,
      projectId: claim.job.projectId,
      workflowRunId: claim.job.workflowRunId,
      code: aiFeatures.error.code,
      message: aiFeatures.error.message,
    });
    return { status: "failed" as const, reason: aiFeatures.error.code };
  }

  const sourceIsOffice = isOfficeTranslationFileFormat(
    parsedInput.fileFormat as SupportedTranslationFileFormat,
  );
  const sourceIsPdf = isPdfTranslationFileFormat(
    parsedInput.fileFormat as SupportedTranslationFileFormat,
  );
  /** The text read from the source, when it is a scanned PDF. */
  let scanText: Record<string, string> | undefined;
  if (sourceIsOffice && !isSandboxFileTranslationFormat(parsedInput.fileFormat)) {
    await failTranslationJobStep({
      jobId: claim.job.id,
      projectId: claim.job.projectId,
      workflowRunId: claim.job.workflowRunId,
      code: "office_file_manual_cat",
      message:
        "Office files are translated as segments. Upload the file to the project and translate its segments in CAT.",
    });
    return { status: "failed" as const, reason: "office_file_manual_cat" };
  }

  if (isImageTranslationFileFormat(parsedInput.fileFormat as SupportedTranslationFileFormat)) {
    let sourceFile: Awaited<ReturnType<typeof getStoredFileStep>>;
    try {
      sourceFile = await getStoredFileStep(parsedInput.sourceFileId, organizationId);
    } catch {
      await failTranslationJobStep({
        jobId: claim.job.id,
        projectId: claim.job.projectId,
        workflowRunId: claim.job.workflowRunId,
        code: "source_file_not_found",
        message: `source file ${parsedInput.sourceFileId} not found`,
      });
      throw new Error("source file not found");
    }

    const repositorySourcePath =
      (await getRepositorySourcePathForStoredFileStep(
        parsedInput.sourceFileId,
        organizationId,
        parsedInput.branch,
      )) ?? sourceFile.filename;

    const outputFiles: Array<{ fileId: string; locale: string; filename: string }> = [];
    try {
      // Image jobs get the same project context as text jobs. Glossary terms are
      // matched against the text in the image.
      const imageSourceText = await readImageSourceTextForJobStep({
        organizationId,
        projectId: claim.job.projectId,
        storedFileId: parsedInput.sourceFileId,
        sourceLocale: parsedInput.sourceLocale,
        targetLocales: parsedInput.targetLocales,
      });
      const assembled = await assembleFileTranslationContextStep({
        jobId: claim.job.id,
        projectId: claim.job.projectId,
        sourceLocale: parsedInput.sourceLocale,
        targetLocales: parsedInput.targetLocales,
        sourceText: imageSourceText,
        metadata: parsedInput.metadata,
        modelGroups,
        generationModelId: hyperlocaliseImageModelId,
      });
      await recordEvents([
        {
          type: "context_ready",
          payload: { glossaryTermCount: assembled.context.glossaryTerms?.length ?? 0 },
        },
        ...guidelineContextEvents({
          enabled: assembled.knowledgeMemoryEnabled,
          trace: assembled.guidelineTrace,
        }),
      ]);
      const imageInstructions = parsedInput.metadata?.instructions ?? null;

      for (const targetLocale of parsedInput.targetLocales) {
        const localize = (retryFeedback?: string) =>
          localizeImageVariantForJobStep({
            organizationId,
            projectId: claim.job.projectId,
            sourcePath: repositorySourcePath,
            targetLocale,
            sourceLocale: parsedInput.sourceLocale,
            sourceStoredFileId: parsedInput.sourceFileId,
            branchName: parsedInput.branch,
            sourceJobId: claim.job.id,
            context: assembled.context,
            instructions: imageInstructions,
            sourceText: imageSourceText,
            retryFeedback,
          });
        let output = await localize();
        if (output.glossaryFailures.length > 0) {
          // Same as text jobs: retry once with the glossary rules the output broke.
          await recordEvents([{ type: "locale_retrying", locale: targetLocale, payload: {} }]);
          output = await localize(imageGlossaryRetryFeedback(output.glossaryFailures));
        }
        outputFiles.push({
          fileId: output.fileId,
          locale: output.locale,
          filename: output.filename,
        });
        await recordEvents([
          {
            type: "locale_completed",
            locale: targetLocale,
            payload: {
              fileId: output.fileId,
              ...(output.glossaryChecked
                ? { glossaryIssueCount: output.glossaryFailures.length }
                : {}),
            },
          },
        ]);
      }

      await completeFileTranslationJobStep({
        jobId: claim.job.id,
        projectId: claim.job.projectId,
        workflowRunId: claim.job.workflowRunId,
        outputFiles,
      });

      return outputFiles;
    } catch (error) {
      const message = error instanceof Error ? error.message : "image translation failed";
      await failTranslationJobStep({
        jobId: claim.job.id,
        projectId: claim.job.projectId,
        workflowRunId: claim.job.workflowRunId,
        code: "image_translation_failed",
        cause: mediaFailureCause("image_translation_failed", message),
        message,
      });
      throw error;
    }
  }

  if (isVideoTranslationFileFormat(parsedInput.fileFormat as SupportedTranslationFileFormat)) {
    let sourceFile: Awaited<ReturnType<typeof getStoredFileStep>>;
    try {
      sourceFile = await getStoredFileStep(parsedInput.sourceFileId, organizationId);
    } catch {
      await failTranslationJobStep({
        jobId: claim.job.id,
        projectId: claim.job.projectId,
        workflowRunId: claim.job.workflowRunId,
        code: "source_file_not_found",
        message: `source file ${parsedInput.sourceFileId} not found`,
      });
      throw new Error("source file not found");
    }

    const repositorySourcePath =
      (await getRepositorySourcePathForStoredFileStep(
        parsedInput.sourceFileId,
        organizationId,
        parsedInput.branch,
      )) ?? sourceFile.filename;

    const outputFiles: Array<{ fileId: string; locale: string; filename: string }> = [];
    try {
      for (const targetLocale of parsedInput.targetLocales) {
        const output = await localizeVideoVariantForJobStep({
          organizationId,
          projectId: claim.job.projectId,
          sourcePath: repositorySourcePath,
          targetLocale,
          sourceLocale: parsedInput.sourceLocale,
          sourceStoredFileId: parsedInput.sourceFileId,
          branchName: parsedInput.branch,
          sourceJobId: claim.job.id,
        });
        outputFiles.push(output);
        await recordEvents([
          { type: "locale_completed", locale: targetLocale, payload: { fileId: output.fileId } },
        ]);
      }

      await completeFileTranslationJobStep({
        jobId: claim.job.id,
        projectId: claim.job.projectId,
        workflowRunId: claim.job.workflowRunId,
        outputFiles,
      });

      return outputFiles;
    } catch (error) {
      const message = error instanceof Error ? error.message : "video translation failed";
      const code = message.includes("video_duration")
        ? message.includes("unreadable")
          ? "video_duration_unreadable"
          : "video_duration_unsupported"
        : message.includes("video_edit_region_blocked")
          ? "video_edit_region_blocked"
          : message.includes("video_model_unavailable")
            ? "video_model_unavailable"
            : "video_localization_failed";
      await failTranslationJobStep({
        jobId: claim.job.id,
        projectId: claim.job.projectId,
        workflowRunId: claim.job.workflowRunId,
        code,
        cause: mediaFailureCause(code, message),
        message,
      });
      throw error;
    }
  }

  let sourceFile: Awaited<ReturnType<typeof getStoredFileStep>>;
  try {
    sourceFile = await getStoredFileStep(parsedInput.sourceFileId, organizationId);
  } catch {
    await failTranslationJobStep({
      jobId: claim.job.id,
      projectId: claim.job.projectId,
      workflowRunId: claim.job.workflowRunId,
      code: "source_file_not_found",
      message: `source file ${parsedInput.sourceFileId} not found`,
    });
    throw new Error("source file not found");
  }

  const repositorySourcePath = await getRepositorySourcePathForStoredFileStep(
    parsedInput.sourceFileId,
    organizationId,
    parsedInput.branch,
  );

  // The WordPress plugin asks for a job right after it sends the post. Until the post is read, the
  // project still has the translations of its earlier text at the same keys.
  if (repositorySourcePath && isWordPressPluginSourcePath(repositorySourcePath)) {
    await waitForSourceIngest({
      organizationId,
      projectId: claim.job.projectId,
      sourcePath: repositorySourcePath,
      branchName: parsedInput.branch,
    });
  }

  let sourceContent: Buffer;
  try {
    sourceContent = await getStoredFileContentStep(parsedInput.sourceFileId, organizationId);
  } catch (error) {
    await failTranslationJobStep({
      jobId: claim.job.id,
      projectId: claim.job.projectId,
      workflowRunId: claim.job.workflowRunId,
      code: "source_file_unavailable",
      message: `source file ${parsedInput.sourceFileId} could not be retrieved from storage`,
    });
    throw error;
  }

  // A file whose source text can be edited here is translated as the project has it.
  if (repositorySourcePath && isSourceEditableSourcePath(repositorySourcePath)) {
    try {
      sourceContent = await applyProjectSourceTextStep({
        organizationId,
        projectId: claim.job.projectId,
        sourcePath: repositorySourcePath,
        content: sourceContent,
        jobId: claim.job.id,
      });
    } catch (error) {
      await failTranslationJobStep({
        jobId: claim.job.id,
        projectId: claim.job.projectId,
        workflowRunId: claim.job.workflowRunId,
        code: "source_text_unavailable",
        message: `the project's source text for ${repositorySourcePath} could not be read`,
      });
      throw error;
    }
  }

  let sandboxId = "";
  const outputFiles: Array<{ fileId: string; locale: string; filename: string }> = [];
  let followUpJobId: string | null = null;
  let cliTokenUsage: CliBilledTokenUsage[] = [];
  // The models whose provider refused the workspace's own key, or ours for Lara. Every later
  // request would be refused too, so nothing more is sent to them, in this job or in a follow-up.
  const rejectedModels = new Set<TranslationModelGroup>();
  const isModelRejected = (locale: string) => rejectedModels.has(modelGroupOf(locale));
  // Set when the workspace's credit does not cover the job. A follow-up would be refused too.
  let creditRefused = false;
  const creditHoldIds: string[] = [];
  // Named on the job when something nobody expected stops the run.
  let stage: FileTranslationStage = "prepare";
  // Failures kept while the other languages finish, with the stage each one happened in.
  const heldFailureStages = new Map<unknown, FileTranslationStage>();
  const holdFailure = (error: unknown) => {
    heldFailureStages.set(error, stage);
    return error;
  };
  // How many of a language's strings failed for each reason. Set once the strings are known.
  let localeFailureCounts = (_locale: string): FailureCounts => ({});
  let localeHeldCount = (_locale: string): number => 0;
  const failureCountsOf = (locales: readonly string[]) =>
    sumFailureCounts(locales.map((locale) => localeFailureCounts(locale)));
  // Source characters of the Lara translations kept, by engine and language.
  let laraCharacters: LaraCharacters = {};
  const keptLaraCharacters = (): LaraCharacters | undefined => {
    // Without a project file, strings are kept only in the language's output file.
    const delivered = new Set(outputFiles.map((file) => file.locale));
    return keepLaraLocales(
      laraCharacters,
      (locale) => Boolean(repositorySourcePath) || delivered.has(locale),
    );
  };
  // Languages where all that is missing are strings Lara got wrong. The same request would give
  // the same answer, so no follow-up asks again. Set once the strings are known.
  let onlyRejectedStringsLeft = (_locale: string) => false;
  // Strings without a translation, not even one to hold for people.
  let untranslatedKeys = (_locale: string): string[] => [];
  const enqueueFollowUpForLocales = async (leftoverLocales: string[]) => {
    const locales = leftoverLocales.filter(
      (locale) =>
        !onlyRejectedStringsLeft(locale) &&
        !unsupportedLocales.includes(locale) &&
        !isModelRejected(locale),
    );
    if (creditRefused || followUpJobId || locales.length === 0) {
      return;
    }
    try {
      const followUp = await enqueueFileTranslationFollowUpStep({
        organizationId,
        parentJobId: claim.job.id,
        projectId: claim.job.projectId,
        sourceFileId: parsedInput.sourceFileId,
        fileFormat: parsedInput.fileFormat,
        sourceLocale: parsedInput.sourceLocale,
        targetLocales: locales,
        metadata: parsedInput.metadata,
        ignoreTranslationMemory: parsedInput.ignoreTranslationMemory,
        pretranslation: parsedInput.pretranslation,
        branchName: parsedInput.branch,
      });
      followUpJobId = followUp?.jobId ?? null;
    } catch {
      console.warn("[file-translation-workflow] follow-up enqueue interrupted", {
        jobId: claim.job.id,
        projectId: claim.job.projectId,
        leftoverLocaleCount: locales.length,
      });
    }
  };
  // The CLI reads legacy .xls workbooks only after conversion, and writes them as .xlsx.
  let sandboxSourceFilename = sourceFile.filename;
  let sandboxContentType = sourceFile.contentType;
  if (parsedInput.fileFormat === "xls") {
    const converted = await convertXlsSourceForSandboxStep(sourceContent);
    if (!converted) {
      await failTranslationJobStep({
        jobId: claim.job.id,
        projectId: claim.job.projectId,
        workflowRunId: claim.job.workflowRunId,
        code: "invalid_source_file",
        message: "The Excel workbook could not be read.",
      });
      return { status: "failed" as const, reason: "invalid_source_file" };
    }
    sourceContent = converted.content;
    sandboxSourceFilename = xlsxFilename(sourceFile.filename);
    sandboxContentType = converted.contentType;
  }
  // The sandbox's CLI does not know Trados and memoQ files. It translates their source text as a
  // plain XLIFF file, and the finished text is written into the file people uploaded.
  let bilingualDocument: { template: Buffer; sourceTexts: Record<string, string> } | null = null;
  if (isBilingualDocumentFilename(sourceFile.filename)) {
    const converted = await convertBilingualDocumentStep({
      filename: sourceFile.filename,
      content: sourceContent,
      sourceLocale: parsedInput.sourceLocale,
    });
    if (!converted.ok) {
      await failTranslationJobStep({
        jobId: claim.job.id,
        projectId: claim.job.projectId,
        workflowRunId: claim.job.workflowRunId,
        code: "invalid_source_file",
        message: converted.message,
      });
      return { status: "failed" as const, reason: "invalid_source_file" };
    }
    bilingualDocument = { template: sourceContent, sourceTexts: converted.sourceTexts };
    sourceContent = converted.xliff;
    sandboxSourceFilename = `${sourceFile.filename}.xliff`;
  }
  const inputFilename = getSandboxInputFilename(sandboxSourceFilename);
  const instructions = parsedInput.metadata?.instructions ?? null;
  // Languages Lara does not translate. Asking again cannot help, so they get no follow-up.
  let unsupportedLocales: string[] = [];
  const assembleContext = async (sourceText?: string) => {
    const assembled = await assembleFileTranslationContextStep({
      jobId: claim.job.id,
      projectId: claim.job.projectId,
      sourceLocale: parsedInput.sourceLocale,
      targetLocales: parsedInput.targetLocales,
      sourceContent,
      sourceText,
      metadata: parsedInput.metadata,
      modelGroups,
    });
    await recordEvents([
      {
        type: "context_ready",
        payload: { glossaryTermCount: assembled.context.glossaryTerms?.length ?? 0 },
      },
      ...guidelineContextEvents({
        enabled: assembled.knowledgeMemoryEnabled,
        trace: assembled.guidelineTrace,
      }),
    ]);
    unsupportedLocales = assembled.unsupportedLocales;
    return assembled.context;
  };
  try {
    // Office and PDF bytes are not plain text, so glossary terms are matched against segment text.
    const contextFromFile = sourceIsOffice || sourceIsPdf ? null : await assembleContext();

    ({ sandboxId } = await createSandboxStep());
    await prepareSandboxStep(sandboxId);
    await writeSourceFileStep(sandboxId, inputFilename, sourceContent);

    console.info("[file-translation-workflow] source file written to sandbox", {
      jobId: claim.job.id,
      projectId: claim.job.projectId,
      storedFileId: parsedInput.sourceFileId,
      fileFormat: parsedInput.fileFormat,
      sourceExtension: fileExtension(sourceFile.filename),
      sandboxInputExtension: fileExtension(inputFilename),
      byteLength: sourceContent.byteLength,
      hasRepositorySourcePath: Boolean(repositorySourcePath),
      targetLocaleCount: parsedInput.targetLocales.length,
      sandboxId,
    });

    // The source's import settings are applied by the CLI: `hl entries` and `hl run` read
    // JSON, HTML and Excel through them, and a mapped workbook's translations are written into
    // each locale's target column.
    const importSettings = repositorySourcePath
      ? await readImportSettingsStep({
          organizationId,
          projectId: claim.job.projectId,
          sourcePath: repositorySourcePath,
          branchName: parsedInput.branch,
        })
      : null;
    // Page headers and footers are translated only when the import settings ask for them.
    const headersFootersSettings =
      importSettings && readsExcelHeadersFooters(sourceFile.filename, importSettings)
        ? importSettings
        : null;
    // The same for picture descriptions in Word and PowerPoint files.
    const altTextSettings =
      importSettings && readsOfficeAltText(sourceFile.filename, importSettings)
        ? importSettings
        : null;
    // Stores each finished language's file and completes the job; both translation paths end here.
    const finishFileTranslation = async (finish: {
      failedLocales: string[];
      leftoverFailure: unknown;
      hlOutputBaseFilename: string;
      projectAcceptedCount: number;
      projectMatchedKeyCount: number;
    }) => {
      const { failedLocales, hlOutputBaseFilename, projectAcceptedCount, projectMatchedKeyCount } =
        finish;
      let { leftoverFailure } = finish;
      stage = "save_output";
      // Results that reach none of the file's project strings leave the editor at 0%, so
      // the job fails instead of reporting success.
      if (projectAcceptedCount > 0 && projectMatchedKeyCount === 0) {
        console.error("[file-translation-workflow] translations matched no project strings", {
          jobId: claim.job.id,
          projectId: claim.job.projectId,
          storedFileId: parsedInput.sourceFileId,
          fileFormat: parsedInput.fileFormat,
          acceptedCount: projectAcceptedCount,
          usedImportSettings: Boolean(importSettings),
        });
        await failTranslationJobStep({
          jobId: claim.job.id,
          projectId: claim.job.projectId,
          workflowRunId: claim.job.workflowRunId,
          code: "project_write_back_failed",
          message:
            "None of the translations matched a string in this file, so nothing was saved to the project. Check the file's Import filters, then run the job again.",
        });
        return { status: "failed" as const, reason: "project_write_back_failed" };
      }

      for (const targetLocale of parsedInput.targetLocales) {
        if (failedLocales.includes(targetLocale)) continue;
        try {
          const sandboxOutputFilename = getSandboxOutputFilename(
            sandboxSourceFilename,
            targetLocale,
          );
          const outputFilename = jobOutputFilename(
            bilingualDocument ? sourceFile.filename : sandboxSourceFilename,
            targetLocale,
          );
          let translatedContent: Buffer;
          if (sourceIsPdf) {
            const rendered = await renderPdfTranslationStep({
              sandboxId,
              valuesFilename: getSandboxOutputFilename(hlOutputBaseFilename, targetLocale),
              template: sourceContent,
              scanText,
              targetLocale,
            });
            if (!rendered.ok) {
              throw new FileTranslationWorkflowError(
                rendered.code,
                rendered.code === "pdf_script_unsupported"
                  ? PDF_SCRIPT_UNSUPPORTED_MESSAGE
                  : PDF_RENDER_FAILED_MESSAGE,
              );
            }
            if (rendered.overflowKeyCount > 0) {
              console.warn("[file-translation-workflow] pdf text overflow", {
                jobId: claim.job.id,
                projectId: claim.job.projectId,
                targetLocale,
                overflowKeyCount: rendered.overflowKeyCount,
              });
            }
            translatedContent = rendered.content;
          } else if (headersFootersSettings) {
            translatedContent = await renderWorkbookTranslationStep({
              sandboxId,
              valuesFilename: getSandboxOutputFilename(hlOutputBaseFilename, targetLocale),
              template: sourceContent,
              untranslatedKeys: untranslatedKeys(targetLocale),
              sourceLocale: parsedInput.sourceLocale,
              targetLocale,
              importSettings: headersFootersSettings,
            });
          } else if (altTextSettings) {
            translatedContent = await renderOfficeTranslationStep({
              sandboxId,
              valuesFilename: getSandboxOutputFilename(hlOutputBaseFilename, targetLocale),
              template: sourceContent,
              sourcePath: sourceFile.filename,
              untranslatedKeys: untranslatedKeys(targetLocale),
              targetLocale,
            });
          } else if (bilingualDocument) {
            translatedContent = await renderBilingualDocumentStep({
              sandboxId,
              translatedFilename: sandboxOutputFilename,
              filename: sourceFile.filename,
              ...bilingualDocument,
              sourceLocale: parsedInput.sourceLocale,
              targetLocale,
              approvedKeys: [
                ...Object.keys(approvedByLocale[targetLocale] ?? {}),
                ...(approvedKeysByLocale[targetLocale] ?? []),
              ],
            });
          } else {
            translatedContent = await readOutputStep(sandboxId, sandboxOutputFilename, 2);
          }
          await logDiagnosticsStep(claim.job.id, targetLocale, translatedContent, outputFilename);
          const storedOutput = await storeOutputFileStep({
            organizationId,
            projectId: claim.job.projectId,
            jobId: claim.job.id,
            filename: outputFilename,
            contentType: sandboxContentType,
            content: translatedContent,
          });
          if (
            isDocumentTranslationFileFormat(
              parsedInput.fileFormat as SupportedTranslationFileFormat,
            ) &&
            repositorySourcePath
          ) {
            await persistDocumentVariantBytesStep({
              organizationId,
              projectId: claim.job.projectId,
              sourcePath: repositorySourcePath,
              targetLocale,
              content: translatedContent,
              contentType: sourceFile.contentType,
              filename: outputFilename,
              sourceJobId: claim.job.id,
            });
          }
          outputFiles.push({
            fileId: storedOutput.id,
            locale: targetLocale,
            filename: outputFilename,
          });
        } catch (error) {
          leftoverFailure = holdFailure(error);
          console.warn("[file-translation-workflow] locale output store interrupted", {
            jobId: claim.job.id,
            projectId: claim.job.projectId,
            targetLocale,
            sandboxId,
            errorKind: fileTranslationWorkflowErrorKind(error),
          });
          failedLocales.push(targetLocale);
        }
      }

      // A delivered file that still has source text for the strings Lara got wrong is unfinished.
      const incompleteLocales = outputFiles
        .map((file) => file.locale)
        .filter((locale) => onlyRejectedStringsLeft(locale));
      if (incompleteLocales.length > 0) {
        leftoverFailure ??= new FileTranslationWorkflowError(
          "locale_translation_failed",
          "machine translation answers were rejected",
        );
      }
      const leftoverLocales = uniqueFileTranslationLocales([
        ...failedLocales,
        ...incompleteLocales,
      ]);
      await recordEvents(
        localeOutcomeEvents(
          outputFiles,
          leftoverLocales,
          (locale) => localeFailureDetails(localeFailureCounts(locale), leftoverFailure),
          localeHeldCount,
        ),
      );
      await enqueueFollowUpForLocales(leftoverLocales);
      const leftoverDetection = {
        fileFormat: parsedInput.fileFormat,
        sourceExtension: fileExtension(sourceFile.filename),
        sandboxInputExtension: fileExtension(inputFilename),
      };

      if (outputFiles.length === 0) {
        throw (
          leftoverFailure ??
          new FileTranslationWorkflowError(
            "locale_translation_failed",
            leftoverLocales.length > 0
              ? `translation failed for locales: ${leftoverLocales.join(",")}`
              : "translation failed for locales",
          )
        );
      }

      const leftoverDetails =
        leftoverLocales.length > 0
          ? leftoverFileTranslationDetails(
              leftoverFailure,
              leftoverDetection,
              failureCountsOf(leftoverLocales),
            )
          : null;

      if (leftoverDetails) {
        console.warn("[file-translation-workflow] completed with leftover locales", {
          jobId: claim.job.id,
          projectId: claim.job.projectId,
          failedLocales: leftoverLocales,
          followUpJobId,
          completedLocaleCount: outputFiles.length,
          errorKind: leftoverDetails.code,
          failureCounts: leftoverDetails.failureCounts,
        });
      }

      await completeFileTranslationJobStep({
        jobId: claim.job.id,
        projectId: claim.job.projectId,
        workflowRunId: claim.job.workflowRunId,
        outputFiles,
        tokenUsage: cliTokenUsage,
        laraCharacters: keptLaraCharacters(),
        failedLocales: leftoverLocales,
        followUpJobId,
        ...leftoverDetails,
      });

      return outputFiles;
    };

    stage = "extract";
    let officeEntries: HlEntriesPayload | null = null;
    let extracted: Awaited<ReturnType<typeof extractEntriesStep>>;
    if (headersFootersSettings) {
      officeEntries = await readWorkbookWithHeadersFootersStep({
        content: sourceContent,
        sourceLocale: parsedInput.sourceLocale,
        importSettings: headersFootersSettings,
      });
      extracted = { ok: true, entries: hlEntriesPayloadToStringMap(officeEntries) };
    } else if (altTextSettings) {
      officeEntries = await readOfficeWithAltTextStep({
        content: sourceContent,
        sourcePath: sourceFile.filename,
        importSettings: altTextSettings,
      });
      extracted = { ok: true, entries: hlEntriesPayloadToStringMap(officeEntries) };
    } else {
      extracted = await extractEntriesStep(
        sandboxId,
        inputFilename,
        sandboxEntriesLocaleOptions(inputFilename, parsedInput.sourceLocale),
        importSettings,
      );
    }
    if (!extracted.ok && extracted.isScannedPdf) {
      // Usually read when the file was uploaded, so this finds the saved text.
      const scan = await readScannedPdf({
        organizationId,
        projectId: claim.job.projectId,
        storedFileId: parsedInput.sourceFileId,
      });
      if (!scan.ok) {
        throw new FileTranslationWorkflowError("scanned_pdf_unreadable", `${scan.reason}.`);
      }
      scanText = hlEntriesPayloadToStringMap(scannedPdfEntries(scan.pages));
      extracted = { ok: true, entries: scanText };
    }
    if (!extracted.ok) {
      throw new FileTranslationWorkflowError(
        "source_entries_failed",
        `failed to extract entries: exitCode=${extracted.exitCode} kind=${extracted.kind}`,
      );
    }
    const sourceEntries = extracted.entries;
    // The project stores keys trimmed; the job keeps the file's spelling, which `hl run` needs.
    const fileKeyByStoredKey = fileKeysByStoredKey(sourceEntries);
    const toFileKey = (storedKey: string) =>
      Object.hasOwn(fileKeyByStoredKey, storedKey) ? fileKeyByStoredKey[storedKey]! : storedKey;
    stage = "prepare";
    // PDF block keys are layout positions that a rewritten PDF renumbers, so hl
    // translates a JSON copy and the PDF is rendered from its output. A workbook with page
    // headers and footers, or a document with picture descriptions, goes the same way, because
    // the released CLI does not read them.
    let hlSourceFilename = inputFilename;
    let hlSourceContent: Buffer | string = sourceContent;
    let hlOutputBaseFilename = sandboxSourceFilename;
    if (sourceIsPdf || officeEntries) {
      hlSourceFilename = altTextSettings
        ? officeHlSourceFilename(inputFilename)
        : officeEntries
          ? workbookHlSourceFilename(inputFilename)
          : pdfHlSourceFilename(inputFilename);
      hlSourceContent = officeEntries
        ? workbookHlSourceContent(officeEntries)
        : pdfHlSourceContent(sourceEntries);
      hlOutputBaseFilename = hlSourceFilename;
      await writeSourceFileStep(sandboxId, hlSourceFilename, hlSourceContent);
    }
    // The JSON copy was already read through the file's settings.
    const hlImportSettings = officeEntries ? null : importSettings;
    // Strings the project stores for this file that the job's results matched, so a job
    // whose results reach none of them does not report success.
    let projectMatchedKeyCount = 0;
    let projectAcceptedCount = 0;
    const context =
      contextFromFile ?? (await assembleContext(Object.values(sourceEntries).join("\n")));
    // The project file's custom placeholder patterns (`⟦AMOUNT1⟧`): the model is told to copy
    // the tokens, and answers or reused memory that break them are sent back.
    const placeholderPatterns = repositorySourcePath
      ? await getPlaceholderPatternsForStoredFileStep(
          parsedInput.sourceFileId,
          organizationId,
          parsedInput.branch,
        )
      : [];
    const jobInstructions = joinInstructions(
      instructions,
      customPlaceholderInstructions(Object.values(sourceEntries), placeholderPatterns),
    );
    const translatableKeys = Object.keys(sourceEntries).filter((key) => sourceEntries[key]?.trim());
    const sourceEntryCount = translatableKeys.length;
    const prefilledByLocale: Record<string, Record<string, string>> = {};
    // Strings filled from the translation memory, so Reports can tell them from the model's.
    const memoryKeysByLocale: Record<string, Set<string>> = {};
    // Strings filled from the project's saved translations. Reports counted them when they were
    // saved, so the job does not record them again as AI work.
    const projectKeysByLocale: Record<string, Set<string>> = {};
    // Of those, the ones whose text failed a check since the last page, so they are work for the
    // job after all.
    const reopenedKeysByLocale: Record<string, Set<string>> = {};
    const reopenProjectString = (locale: string, key: string) => {
      if (projectKeysByLocale[locale]?.delete(key)) {
        (reopenedKeysByLocale[locale] ??= new Set()).add(key);
      }
    };
    // Of the memory's, the exact (100%) matches the job confirms, and the ones it also locks.
    const approvedKeysByLocale: Record<string, Set<string>> = {};
    const lockKeysByLocale: Record<string, Set<string>> = {};
    // With AI fill off, the strings left for people: the output file keeps their source text,
    // and the project, memory and Reports get nothing for them.
    const heldKeysByLocale: Record<string, Set<string>> = {};
    // Of those, the ones held because Lara's answer failed our checks. They count as failed.
    const rejectedKeysByLocale: Record<string, Set<string>> = {};
    // Whether an output file may have an answer that was not kept, so it is written again.
    let outputsOutdated = false;
    // Strings whose answer already broke a glossary term once, so the next answer is their retry.
    const glossaryRetriedKeysByLocale: Record<string, Set<string>> = {};
    // Strings saved for review although their retry still breaks a glossary term; they stay out
    // of translation memory.
    const glossaryReviewKeysByLocale: Record<string, Set<string>> = {};
    // Approved project translations by language. A job keeps them even when they break a custom
    // placeholder: approved text is never overwritten, and QA flags the placeholder instead.
    const approvedByLocale: Record<string, Record<string, string>> = {};
    const confirmedByLocale: Record<string, Record<string, string>> = {};
    // Why a string's latest attempt gave no translation to keep.
    const failureCausesByLocale: Record<string, Record<string, FailureCause>> = {};
    const lastReportedProgressByLocale: Record<string, number> = {};
    const lastReportedHeldByLocale: Record<string, number> = {};
    const hasTranslation = (locale: string, key: string) =>
      key in (confirmedByLocale[locale] ?? {}) || key in (prefilledByLocale[locale] ?? {});
    const countTranslated = (locale: string) =>
      translatableKeys.filter(
        (key) => !heldKeysByLocale[locale]?.has(key) && hasTranslation(locale, key),
      ).length;
    localeHeldCount = (locale) =>
      translatableKeys.filter((key) => heldKeysByLocale[locale]?.has(key)).length;
    localeFailureCounts = (locale) =>
      sumFailureCounts(
        translatableKeys
          .filter(
            (key) =>
              rejectedKeysByLocale[locale]?.has(key) ||
              (!heldKeysByLocale[locale]?.has(key) && !hasTranslation(locale, key)),
          )
          .map((key) => ({ [failureCausesByLocale[locale]?.[key] ?? "no_answer"]: 1 })),
      );
    untranslatedKeys = (locale) => translatableKeys.filter((key) => !hasTranslation(locale, key));
    onlyRejectedStringsLeft = (locale) =>
      (rejectedKeysByLocale[locale]?.size ?? 0) > 0 &&
      translatableKeys.every((key) => hasTranslation(locale, key));
    // Leaves a string for people: the output keeps its source text and nothing is saved.
    const holdString = (locale: string, key: string) => {
      for (const keys of [approvedKeysByLocale, lockKeysByLocale, memoryKeysByLocale]) {
        keys[locale]?.delete(key);
      }
      reopenProjectString(locale, key);
      (heldKeysByLocale[locale] ??= new Set()).add(key);
      prefilledByLocale[locale] = { ...prefilledByLocale[locale], [key]: sourceEntries[key]! };
    };
    const rejectString = (locale: string, key: string) => {
      holdString(locale, key);
      (rejectedKeysByLocale[locale] ??= new Set()).add(key);
      (failureCausesByLocale[locale] ??= {})[key] = "validation_failed";
    };
    const pretranslation = await resolveFilePretranslationPolicyStep({
      organizationId,
      projectId: claim.job.projectId,
      override: parsedInput.pretranslation,
      ignoreTranslationMemory: parsedInput.ignoreTranslationMemory,
    });
    await recordEvents([
      {
        type: "strings_extracted",
        payload: {
          stringCount: sourceEntryCount,
          localeCount: parsedInput.targetLocales.length,
        },
      },
    ]);
    let translationSandboxTimeoutMs = calculateFileTranslationSandboxTimeoutMs(
      Object.keys(sourceEntries).length * parsedInput.targetLocales.length,
    );
    await updateSandboxTimeoutStep(sandboxId, translationSandboxTimeoutMs);
    let translationMaxPages = calculateFileTranslationMaxPages(
      Object.keys(sourceEntries).length * parsedInput.targetLocales.length,
    );
    const outputPattern = getSandboxOutputFilenamePattern(hlOutputBaseFilename);
    const preparationConcurrency = filePreparationConcurrency(sourceEntryCount);
    for (
      let offset = 0;
      offset < parsedInput.targetLocales.length;
      offset += preparationConcurrency
    ) {
      await Promise.all(
        parsedInput.targetLocales
          .slice(offset, offset + preparationConcurrency)
          .map(async (targetLocale) => {
            let existingPrefilled: Record<string, string> = {};
            let retryKeys: string[] = [];
            let waitingKeys: string[] = [];
            if (repositorySourcePath) {
              const projectPrefill = await loadProjectTranslationsAsPrefilledEntriesStep({
                organizationId,
                projectId: claim.job.projectId,
                sourcePath: repositorySourcePath,
                targetLocale,
                jobId: claim.job.id,
              });
              existingPrefilled = Object.fromEntries(
                Object.entries(projectPrefill.prefilled).map(([key, text]) => [
                  toFileKey(key),
                  text,
                ]),
              );
              retryKeys = projectPrefill.retryKeys.map(toFileKey);
              // A run started before the deploy replays a result without them.
              waitingKeys = (projectPrefill.waitingKeys ?? []).map(toFileKey);
              const approved: Record<string, string> = {};
              for (const key of (projectPrefill.approvedKeys ?? []).map(toFileKey)) {
                const text = existingPrefilled[key];
                if (text !== undefined) approved[key] = text;
              }
              approvedByLocale[targetLocale] = approved;
              if (projectPrefill.truncated) {
                console.warn("[file-translation-workflow] project translation prefill truncated", {
                  jobId: claim.job.id,
                  projectId: claim.job.projectId,
                  targetLocale,
                  loadedKeyCount: projectPrefill.loadedKeyCount,
                  maxKeyCount: projectPrefill.maxKeyCount,
                });
              }
              if (Object.keys(existingPrefilled).length > 0) {
                console.info("[file-translation-workflow] loaded existing project translations", {
                  jobId: claim.job.id,
                  projectId: claim.job.projectId,
                  targetLocale,
                  prefilledEntryCount: Object.keys(existingPrefilled).length,
                });
              }
              if (retryKeys.length > 0) {
                console.info("[file-translation-workflow] omitted same-as-source review prefills", {
                  jobId: claim.job.id,
                  projectId: claim.job.projectId,
                  targetLocale,
                  omittedKeyCount: retryKeys.length,
                });
              }
            }

            const retried = new Set(retryKeys);
            const savedKeys = Object.keys(existingPrefilled).filter(
              (key) => key in sourceEntries && !retried.has(key),
            );
            let tmPrefilled: Record<string, string> = {};
            let tmScores: Record<string, number> = {};
            if (sourceEntries) {
              // A memory too large to match in one step is matched in parts first, a step each,
              // so a long match is not cut off and a retry redoes only its own part.
              const memoryPlan = await planFileLocaleMemoryStep({
                projectId: claim.job.projectId,
                sourceLocale: parsedInput.sourceLocale,
                targetLocale,
                textCount: new Set(Object.values(sourceEntries)).size,
              });
              let matchedChunks: number | undefined;
              if (memoryPlan.chunks > 1) {
                const chunks = fileLocaleMemoryChunks(sourceEntries, memoryPlan.chunks);
                for (const [chunk, texts] of chunks.entries()) {
                  await matchFileLocaleMemoryChunkStep({
                    jobId: claim.job.id,
                    organizationId,
                    projectId: claim.job.projectId,
                    sourceLocale: parsedInput.sourceLocale,
                    targetLocale,
                    chunk,
                    chunkCount: chunks.length,
                    texts,
                  });
                }
                matchedChunks = chunks.length;
              }
              const tmReuse = await prepareFileLocaleMemoryStep({
                organizationId,
                projectId: claim.job.projectId,
                jobId: claim.job.id,
                sourceLocale: parsedInput.sourceLocale,
                targetLocale,
                sourceEntries,
                reuseMemory: !parsedInput.ignoreTranslationMemory,
                memoryThreshold: pretranslation.memoryThreshold,
                matchedChunks,
                savedKeys,
              });
              if (!parsedInput.ignoreTranslationMemory) {
                const tmChecked = partitionPrefillsByCustomPlaceholders({
                  sourceEntries,
                  prefills: tmReuse.prefilled,
                  patterns: placeholderPatterns,
                });
                tmPrefilled = tmChecked.kept;
                tmScores = tmReuse.scoresByKey;
                if (tmChecked.rejectedKeys.length > 0) {
                  console.info(
                    "[file-translation-workflow] skipped memory matches that break placeholders",
                    {
                      jobId: claim.job.id,
                      projectId: claim.job.projectId,
                      targetLocale,
                      skippedEntryCount: tmChecked.rejectedKeys.length,
                    },
                  );
                }
                if (Object.keys(tmPrefilled).length > 0) {
                  console.info(
                    "[file-translation-workflow] matched reusable translation memory entries",
                    {
                      jobId: claim.job.id,
                      projectId: claim.job.projectId,
                      targetLocale,
                      reusedEntryCount: Object.keys(tmPrefilled).length,
                      sourceEntryCount: Object.keys(sourceEntries).length,
                    },
                  );
                }
              } else {
                console.info("[file-translation-workflow] skipping translation memory reuse", {
                  jobId: claim.job.id,
                  projectId: claim.job.projectId,
                  targetLocale,
                  sourceEntryCount: Object.keys(sourceEntries).length,
                });
              }
            }

            // HTML cells with nothing to translate (`2026`, `©`, `${name}`) keep their
            // source, so the model never sees them. Saved translations still win.
            const copySourcePrefilled =
              sourceEntries && inferSupportedTranslationFileFormat(hlSourceFilename) === "html"
                ? htmlCopySourcePrefills(sourceEntries, placeholderPatterns)
                : {};
            const plan = planFilePretranslation({
              policy: pretranslation,
              sourceEntries,
              translatableKeys,
              copySourcePrefilled,
              tmPrefilled,
              tmScores,
              projectPrefilled: existingPrefilled,
              retryKeys,
              waitingKeys,
            });
            const merged = plan.prefilled;
            memoryKeysByLocale[targetLocale] = new Set(plan.memoryKeys);
            projectKeysByLocale[targetLocale] = new Set(plan.projectKeys);
            approvedKeysByLocale[targetLocale] = new Set(plan.approvedKeys);
            lockKeysByLocale[targetLocale] = new Set(plan.lockKeys);
            heldKeysByLocale[targetLocale] = new Set(plan.heldKeys);
            if (Object.keys(merged).length > 0) {
              prefilledByLocale[targetLocale] = merged;
            }
          }),
      );
    }

    if (sourceEntries) {
      const pendingTranslationCount = countPendingFileTranslations(
        sourceEntries,
        parsedInput.targetLocales,
        prefilledByLocale,
      );
      translationSandboxTimeoutMs =
        calculateFileTranslationSandboxTimeoutMs(pendingTranslationCount);
      translationMaxPages = calculateFileTranslationMaxPages(pendingTranslationCount);
      await updateSandboxTimeoutStep(sandboxId, translationSandboxTimeoutMs);
      console.info("[file-translation-workflow] sandbox timeout updated", {
        jobId: claim.job.id,
        projectId: claim.job.projectId,
        sourceEntryCount: Object.keys(sourceEntries).length,
        targetLocaleCount: parsedInput.targetLocales.length,
        pendingTranslationCount,
        translationMaxPages,
        translationSandboxTimeoutMs,
        sandboxId,
      });
    }

    for (const [index, { model, locales }] of modelGroups.entries()) {
      const credit = await holdLaraCreditStep({
        organizationId,
        jobId: claim.job.id,
        workflowRunId: claim.job.workflowRunId,
        // One hold for each model.
        part: index,
        model,
        characters: countPendingFileCharacters(
          sourceEntries,
          locales.filter((locale) => !unsupportedLocales.includes(locale)),
          prefilledByLocale,
        ),
      });
      if (!credit.ok) {
        creditRefused = true;
        throw new FileTranslationWorkflowError(credit.error.code, credit.error.message);
      }
      if (credit.holdId) creditHoldIds.push(credit.holdId);
    }

    const reusedEvents: JobEventInput[] = [];
    for (const locale of Object.keys(prefilledByLocale)) {
      const reusedCount = countTranslated(locale);
      if (reusedCount === 0) continue;
      lastReportedProgressByLocale[locale] = reusedCount;
      reusedEvents.push({
        type: "translations_reused",
        locale,
        payload: { reusedCount, totalCount: sourceEntryCount },
      });
    }
    await recordEvents(reusedEvents);

    const prefilledLocaleCount = Object.keys(prefilledByLocale).length;
    const prefilledEntryCount = Object.values(prefilledByLocale).reduce(
      (sum, entries) => sum + Object.keys(entries).length,
      0,
    );

    console.info("[file-translation-workflow] starting hl run", {
      jobId: claim.job.id,
      projectId: claim.job.projectId,
      storedFileId: parsedInput.sourceFileId,
      fileFormat: parsedInput.fileFormat,
      targetLocales: parsedInput.targetLocales,
      sandboxInputExtension: fileExtension(inputFilename),
      sourceEntryCount: sourceEntries ? Object.keys(sourceEntries).length : null,
      prefilledLocaleCount,
      prefilledEntryCount,
      glossaryTermCount: context.glossaryTerms?.length ?? 0,
      sandboxId,
    });

    stage = "translate";
    const retryFeedbackByLocale: Record<string, string> = {};
    /** Runs languages of one model. See `byModel`. */
    const runHlForLocales = async (
      locales: string[],
      attempt: 1 | 2,
      options?: { retryFeedback?: string; force?: boolean; maxTranslations?: number },
    ) => {
      const force = options?.force ?? true;
      const retryFeedback = options?.retryFeedback;
      const maxTranslations =
        options?.maxTranslations ?? FILE_TRANSLATION_MAX_TRANSLATIONS_PER_SESSION;
      const localeSet = new Set(locales);
      const runContext =
        context.glossaryTerms != null
          ? {
              ...context,
              glossaryTerms: context.glossaryTerms.filter((term) =>
                localeSet.has(term.targetLocale),
              ),
            }
          : context;

      const runOnce = async (runForce: boolean) => {
        const run = await runTranslationStep(
          sandboxId,
          hlSourceFilename,
          outputPattern,
          parsedInput.sourceLocale,
          locales,
          joinInstructions(jobInstructions, retryFeedback),
          runContext,
          Object.fromEntries(
            locales
              .filter((locale) => prefilledByLocale[locale])
              .map((locale) => [locale, prefilledByLocale[locale]]),
          ),
          {
            force: runForce,
            maxTranslations,
            organizationId,
            jobId: claim.job.id,
            model: modelGroupOf(locales[0]!).model,
            importSettings: hlImportSettings,
          },
        );
        if (!run.ok) throw new FileTranslationWorkflowError(run.reason, run.reason);
        return run;
      };

      let translation: Awaited<ReturnType<typeof runOnce>>;
      try {
        translation = await runOnce(force);
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (!isSandboxDisconnectMessage(message) && !isSandboxTimeoutError(error)) {
          throw error;
        }

        // Prefer same-sandbox resume without --force so the lockfile can skip
        // completed tasks. Only recreate when that still cannot accept commands.
        console.warn("[file-translation-workflow] sandbox disconnect; retrying without force", {
          jobId: claim.job.id,
          projectId: claim.job.projectId,
          sandboxId,
          targetLocales: locales,
          attempt,
          error: safeErrorMessage(message),
        });
        try {
          translation = await runOnce(false);
        } catch (retryError) {
          const retryMessage = retryError instanceof Error ? retryError.message : "";
          if (!isSandboxDisconnectMessage(retryMessage)) {
            throw retryError;
          }

          console.warn("[file-translation-workflow] sandbox disconnect; recreating sandbox", {
            jobId: claim.job.id,
            projectId: claim.job.projectId,
            previousSandboxId: sandboxId,
            targetLocales: locales,
            attempt,
            error: safeErrorMessage(retryMessage),
          });
          const recreated = await recreateSandboxWithSourceStep({
            previousSandboxId: sandboxId,
            filename: hlSourceFilename,
            content: hlSourceContent,
            timeoutMs: translationSandboxTimeoutMs,
          });
          sandboxId = recreated.sandboxId;
          // The files of the other models' languages went with the old sandbox.
          if (modelGroups.length > 1) outputsOutdated = true;
          // Fresh sandbox has no lockfile — force is irrelevant; keep caller's intent.
          translation = await runOnce(force);
        }
      }

      const deferredByLimit = translation.progress.deferredByLimit;
      const { failureCausesByLocale: runFailureCauses, keyRefusedBy } = translation;
      const missingTargetColumnLocales = translation.targetColumnMissingLocales;
      if (missingTargetColumnLocales.length > 0) {
        // Not temporary: the workbook has nowhere to write these locales until its Import
        // filters map a target column for them.
        console.error("[file-translation-workflow] hl run found no excel target column", {
          jobId: claim.job.id,
          projectId: claim.job.projectId,
          storedFileId: parsedInput.sourceFileId,
          targetLocales: locales,
          missingTargetColumnLocales,
          attempt,
          sandboxId,
        });
        throw new FileTranslationWorkflowError(
          "excel_target_column_missing",
          excelTargetColumnMissingMessage(missingTargetColumnLocales),
        );
      }
      if (
        isFileTranslationCliHardFailure(
          translation.progress,
          translation.exitCode,
          translation.output,
        )
      ) {
        const cliFailureKind = classifyCliFailureKind(translation.output);
        console.error("[file-translation-workflow] hl run failed", {
          jobId: claim.job.id,
          projectId: claim.job.projectId,
          storedFileId: parsedInput.sourceFileId,
          fileFormat: parsedInput.fileFormat,
          targetLocales: locales,
          attempt,
          force,
          maxTranslations,
          deferredByLimit,
          sandboxInputExtension: fileExtension(inputFilename),
          exitCode: translation.exitCode,
          cliOutputLength: translation.output.length,
          cliErrorTail: redactedCliErrorTail(translation.output),
          cliFailureKind,
          prefilledEntryCount,
          hasRetryFeedback: Boolean(retryFeedback),
          sandboxId,
        });
        return {
          ok: false as const,
          cliFailureKind,
          exitCode: translation.exitCode,
          deferredByLimit,
          failed: translation.progress.failed,
          keyRefusedBy,
          failureCausesByLocale: runFailureCauses,
          tokenUsage: translation.tokenUsage,
          machineTranslation: translation.machineTranslation,
          laraEngineId: translation.laraEngineId,
          writtenKeysByLocale: translation.writtenKeysByLocale,
          translatedKeysByLocale: translation.translatedKeysByLocale,
        };
      }

      if (translation.progress.failed > 0) {
        console.warn("[file-translation-workflow] hl run completed with partial failures", {
          jobId: claim.job.id,
          projectId: claim.job.projectId,
          fileFormat: parsedInput.fileFormat,
          targetLocales: locales,
          attempt,
          force,
          maxTranslations,
          deferredByLimit,
          succeeded: translation.progress.succeeded,
          failed: translation.progress.failed,
          exitCode: translation.exitCode,
          sandboxId,
        });
      } else {
        console.info("[file-translation-workflow] hl run succeeded", {
          jobId: claim.job.id,
          projectId: claim.job.projectId,
          fileFormat: parsedInput.fileFormat,
          targetLocales: locales,
          attempt,
          force,
          maxTranslations,
          deferredByLimit,
          exitCode: translation.exitCode,
        });
      }
      return {
        ok: true as const,
        deferredByLimit,
        succeeded: translation.progress.succeeded,
        failed: translation.progress.failed,
        keyRefusedBy,
        failureCausesByLocale: runFailureCauses,
        tokenUsage: translation.tokenUsage,
        machineTranslation: translation.machineTranslation,
        laraEngineId: translation.laraEngineId,
        writtenKeysByLocale: translation.writtenKeysByLocale,
        translatedKeysByLocale: translation.translatedKeysByLocale,
      };
    };

    const runPages = async (locales: string[], attempt: 1 | 2) => {
      for (let page = 0; page < translationMaxPages; page += 1) {
        const pageStarted = Date.now();
        const result = await runHlForLocales(locales, attempt, {
          force: page === 0,
          retryFeedback: locales.length === 1 ? retryFeedbackByLocale[locales[0]!] : undefined,
        });
        cliTokenUsage = addModelTokenUsage(cliTokenUsage, result.tokenUsage);
        for (const [locale, causes] of Object.entries(result.failureCausesByLocale)) {
          failureCausesByLocale[locale] = { ...failureCausesByLocale[locale], ...causes };
        }
        const delta = await collectFileTranslationPageStep({
          sandboxId,
          inputFilename: hlSourceFilename,
          outputFilenames: Object.fromEntries(
            locales.map((locale) => [
              locale,
              getSandboxOutputFilename(hlOutputBaseFilename, locale),
            ]),
          ),
          sourceEntries,
          sourceLocale: parsedInput.sourceLocale,
          confirmed: confirmedByLocale,
          writtenKeysByLocale: result.writtenKeysByLocale,
          importSettings: hlImportSettings,
          hlRunFingerprint: `${page}:${attempt}:${result.succeeded}:${result.failed}:${result.exitCode ?? "na"}`,
        });
        let acceptedCount = 0;
        let invalidCount = 0;
        if (result.machineTranslation) {
          // The CLI refused these answers. An engine takes no feedback, so it is not asked again.
          for (const [locale, causes] of Object.entries(result.failureCausesByLocale)) {
            const rejected = Object.keys(causes).filter(
              (key) => causes[key] === "validation_failed" && sourceEntries[key]?.trim(),
            );
            for (const key of rejected) rejectString(locale, key);
            confirmedByLocale[locale] = {
              ...confirmedByLocale[locale],
              ...Object.fromEntries(rejected.map((key) => [key, sourceEntries[key]!])),
            };
            acceptedCount += rejected.length;
          }
        }
        for (const [targetLocale, entries] of Object.entries(delta)) {
          const engineKeys = new Set(
            result.machineTranslation ? result.translatedKeysByLocale[targetLocale] : [],
          );
          const accepted: Record<string, string> = {};
          const feedback: string[] = [];
          const terms = glossaryTermsForTargetLocale(context.glossaryTerms ?? [], targetLocale);
          const held = heldKeysByLocale[targetLocale];
          const heldDone: Record<string, string> = {};
          for (const [key, translatedText] of Object.entries(entries)) {
            if (held?.has(key)) {
              heldDone[key] = translatedText;
              continue;
            }
            const failures = validateGlossaryTermsInTranslation({
              sourceText: sourceEntries[key]!,
              translatedText,
              terms,
            });
            const placeholderMismatch = findJobCustomPlaceholderMismatch({
              sourceText: sourceEntries[key]!,
              translatedText,
              patterns: placeholderPatterns,
              approvedText: approvedByLocale[targetLocale]?.[key],
              // `hl run` checks these itself in a document, but not in the JSON copy of one.
              officeMarkup: Boolean(altTextSettings),
            });
            const retried = (glossaryRetriedKeysByLocale[targetLocale] ??= new Set());
            const outcome = fileTranslationAnswerOutcome({
              glossaryFailureCount: failures.length,
              placeholderMismatch: Boolean(placeholderMismatch),
              glossaryRetried: retried.has(key),
              strictTerminology: pretranslation.strictTerminology,
              finalAnswer: engineKeys.has(key),
            });
            if (failures.length > 0) retried.add(key);
            if (outcome === "accept") {
              accepted[key] = translatedText;
            } else if (outcome === "review") {
              approvedKeysByLocale[targetLocale]?.delete(key);
              lockKeysByLocale[targetLocale]?.delete(key);
              (glossaryReviewKeysByLocale[targetLocale] ??= new Set()).add(key);
              accepted[key] = translatedText;
            } else if (outcome === "hold" || outcome === "reject") {
              if (outcome === "reject") rejectString(targetLocale, key);
              else holdString(targetLocale, key);
              heldDone[key] = sourceEntries[key]!;
              outputsOutdated = true;
            } else {
              invalidCount += 1;
              (failureCausesByLocale[targetLocale] ??= {})[key] = placeholderMismatch
                ? "validation_failed"
                : "answer_rejected";
              delete prefilledByLocale[targetLocale]?.[key];
              // The model translates it again, so it is no longer the memory's or project's text.
              memoryKeysByLocale[targetLocale]?.delete(key);
              reopenProjectString(targetLocale, key);
              approvedKeysByLocale[targetLocale]?.delete(key);
              lockKeysByLocale[targetLocale]?.delete(key);
              feedback.push(...failures.map(glossaryFailureFeedback));
              if (placeholderMismatch)
                feedback.push(customPlaceholderFeedback(placeholderMismatch));
            }
          }
          if (feedback.length > 0)
            retryFeedbackByLocale[targetLocale] = [...new Set(feedback)].join("\n");
          if (Object.keys(heldDone).length > 0) {
            // Done for this run, so the page does not wait on them; nothing is saved.
            confirmedByLocale[targetLocale] = { ...confirmedByLocale[targetLocale], ...heldDone };
            acceptedCount += Object.keys(heldDone).length;
          }
          if (Object.keys(accepted).length === 0) continue;
          const acceptedKeysIn = (keys: Set<string> | undefined) =>
            keys ? Object.keys(accepted).filter((key) => keys.has(key)) : [];
          const deltaSource = Object.fromEntries(
            Object.keys(accepted).map((key) => [key, sourceEntries[key]!]),
          );
          const unsavedKeys = new Set<string>();
          if (repositorySourcePath) {
            const persisted = await persistFileProjectTranslationsStep({
              organizationId,
              projectId: claim.job.projectId,
              jobId: claim.job.id,
              sourcePath: repositorySourcePath,
              sourceLocale: parsedInput.sourceLocale,
              targetLocale,
              sourceEntries: deltaSource,
              targetEntries: accepted,
              approvedKeys: acceptedKeysIn(approvedKeysByLocale[targetLocale]),
              lockKeys: acceptedKeysIn(lockKeysByLocale[targetLocale]),
              memoryKeys: acceptedKeysIn(memoryKeysByLocale[targetLocale]),
              ...(Object.keys(fileKeyByStoredKey).length > 0 ? { fileKeyByStoredKey } : {}),
            });
            if (persisted) {
              projectAcceptedCount += Object.keys(accepted).length;
              projectMatchedKeyCount += persisted.matchedKeyCount;
              for (const key of persisted.unsavedKeys) unsavedKeys.add(key);
            }
            // Strings the project file does not have (keys read differently from the
            // editor) stay out of translation memory.
            const reviewKeys = glossaryReviewKeysByLocale[targetLocale];
            const memoryEntries = Object.fromEntries(
              Object.entries(accepted).filter(([key]) => !reviewKeys?.has(key)),
            );
            if (
              (!persisted || persisted.matchedKeyCount > 0) &&
              Object.keys(memoryEntries).length > 0
            ) {
              await persistFileTranslationMemoryEntriesStep({
                projectId: claim.job.projectId,
                jobId: claim.job.id,
                sourceLocale: parsedInput.sourceLocale,
                targetLocale,
                sourcePath: repositorySourcePath,
                sourceFileHash: sourceFile.sha256,
                sourceEntries: Object.fromEntries(
                  Object.keys(memoryEntries).map((key) => [key, sourceEntries[key]!]),
                ),
                targetEntries: memoryEntries,
              });
            }
          }
          // Reports counts only what the job did: not the project's own translations, which were
          // counted when they were saved, and not an answer the project did not take because a
          // person had locked, approved or changed the string.
          const projectKeys = projectKeysByLocale[targetLocale];
          const capturedEntries = Object.fromEntries(
            Object.entries(accepted).filter(
              ([key]) => !projectKeys?.has(key) && !unsavedKeys.has(key),
            ),
          );
          if (Object.keys(capturedEntries).length > 0) {
            await captureFileCompletionsStep({
              organizationId,
              jobId: claim.job.id,
              targetLocale,
              sourceEntries: Object.fromEntries(
                Object.keys(capturedEntries).map((key) => [key, sourceEntries[key]!]),
              ),
              targetEntries: capturedEntries,
              memoryKeys: acceptedKeysIn(memoryKeysByLocale[targetLocale]).filter(
                (key) => key in capturedEntries,
              ),
            });
          }
          confirmedByLocale[targetLocale] = { ...confirmedByLocale[targetLocale], ...accepted };
          prefilledByLocale[targetLocale] = { ...prefilledByLocale[targetLocale], ...accepted };
          acceptedCount += Object.keys(accepted).length;
          for (const key of Object.keys(accepted)) {
            if (!result.laraEngineId || !engineKeys.has(key)) continue;
            laraCharacters = addLaraCharacters(
              laraCharacters,
              result.laraEngineId,
              targetLocale,
              sourceEntries[key]!,
            );
          }
        }
        for (const [targetLocale, keys] of Object.entries(reopenedKeysByLocale)) {
          delete reopenedKeysByLocale[targetLocale];
          await captureFileAnalysisStep({
            organizationId,
            projectId: claim.job.projectId,
            jobId: claim.job.id,
            sourceLocale: parsedInput.sourceLocale,
            targetLocale,
            sourceEntries: Object.fromEntries([...keys].map((key) => [key, sourceEntries[key]!])),
          });
        }
        const progressEvents: JobEventInput[] = [];
        for (const locale of locales) {
          const translatedCount = countTranslated(locale);
          const heldCount = localeHeldCount(locale);
          if (
            lastReportedProgressByLocale[locale] === translatedCount &&
            (lastReportedHeldByLocale[locale] ?? 0) === heldCount
          ) {
            continue;
          }
          lastReportedProgressByLocale[locale] = translatedCount;
          lastReportedHeldByLocale[locale] = heldCount;
          progressEvents.push({
            type: "locale_progress",
            locale,
            payload: {
              translatedCount,
              totalCount: sourceEntryCount,
              ...heldCountPayload(heldCount),
            },
          });
        }
        await recordEvents(progressEvents);
        console.info("file_translation.page.completed", {
          jobId: claim.job.id,
          workflowRunId: claim.job.workflowRunId,
          page,
          attempt,
          localeCount: locales.length,
          acceptedCount,
          invalidCount,
          failedCount: result.failed,
          deferredByLimit: result.deferredByLimit,
          inputTokens: result.tokenUsage?.inputTokens ?? 0,
          outputTokens: result.tokenUsage?.outputTokens ?? 0,
          durationMs: Date.now() - pageStarted,
        });
        const pendingCount = countPendingFileTranslations(
          sourceEntries,
          locales,
          confirmedByLocale,
        );
        if (result.keyRefusedBy && pendingCount > 0) {
          rejectedModels.add(modelGroupOf(locales[0]!));
          throw new FileTranslationWorkflowError(
            "provider_key_rejected",
            providerKeyRejectedMessage(choiceProviderLabel(result.keyRefusedBy)),
          );
        }
        if (
          result.laraEngineId &&
          pendingCount > 0 &&
          Object.values(result.failureCausesByLocale).some((causes) =>
            Object.values(causes).includes("model_auth_failed"),
          )
        ) {
          rejectedModels.add(modelGroupOf(locales[0]!));
          // Every Lara job fails until someone fixes our key, so this line is one to alert on.
          console.error("file_translation.lara_key_rejected", {
            jobId: claim.job.id,
            projectId: claim.job.projectId,
          });
          throw new FileTranslationWorkflowError(
            "locale_translation_failed",
            "the managed Lara key was rejected",
          );
        }
        const pageDecision = nextFileTranslationPageDecision({
          cliHardFailure: !result.ok,
          invalidCount,
          pendingCount,
          acceptedCount,
          deferredByLimit: result.deferredByLimit,
          failedCount: result.failed,
        });
        if (pageDecision === "done") return true;
        if (pageDecision === "continue") continue;
        if (!result.ok || invalidCount > 0) return false;
        throw new FileTranslationWorkflowError(
          "translation_pagination_failed",
          "translation pagination made no progress",
        );
      }
      throw new FileTranslationWorkflowError(
        "translation_pagination_failed",
        "translation pagination exhausted",
      );
    };

    let leftoverFailure: unknown = null;
    // An unsupported language still finishes when the memory and the project fill all of it.
    const failedLocales = unsupportedLocales.filter(
      (locale) => countPendingFileTranslations(sourceEntries, [locale], prefilledByLocale) > 0,
    );
    if (failedLocales.length > 0) {
      leftoverFailure = new FileTranslationWorkflowError(
        "locale_translation_failed",
        "target languages are not supported",
      );
    }
    for (const locale of failedLocales) {
      failureCausesByLocale[locale] = Object.fromEntries(
        translatableKeys.map((key) => [key, "model_language_unsupported" as const]),
      );
    }
    if (headersFootersSettings) {
      // `hl run` reports this for other workbooks, but here it does not write the workbook.
      const missingTargetColumnLocales = excelLocalesWithoutTargetColumn(
        headersFootersSettings.excel,
        parsedInput.sourceLocale,
        parsedInput.targetLocales,
      );
      if (missingTargetColumnLocales.length > 0) {
        leftoverFailure = new FileTranslationWorkflowError(
          "excel_target_column_missing",
          excelTargetColumnMissingMessage(missingTargetColumnLocales),
        );
        failedLocales.push(
          ...missingTargetColumnLocales.filter((locale) => !failedLocales.includes(locale)),
        );
      }
    }
    const runLocales = parsedInput.targetLocales.filter(
      (locale) => !failedLocales.includes(locale),
    );
    /** Languages whose model did not finish them together, tried again one by one. */
    const retryLocales: string[] = [];
    for (const locales of byModel(runLocales)) {
      try {
        if (await runPages(locales, 1)) continue;
      } catch (error) {
        leftoverFailure = holdFailure(error);
        console.warn(
          "[file-translation-workflow] batch translation interrupted; continuing per locale",
          {
            jobId: claim.job.id,
            projectId: claim.job.projectId,
            targetLocaleCount: locales.length,
            sandboxId,
            errorKind: fileTranslationWorkflowErrorKind(error),
          },
        );
      }
      retryLocales.push(...locales);
    }
    const batchSucceeded = retryLocales.length === 0;

    if (!batchSucceeded) {
      for (const targetLocale of retryLocales) {
        // A language with no string left for the model can still finish without the key.
        if (
          isModelRejected(targetLocale) &&
          countPendingFileTranslations(sourceEntries, [targetLocale], prefilledByLocale) > 0
        ) {
          failedLocales.push(targetLocale);
          continue;
        }
        await recordEvents([{ type: "locale_retrying", locale: targetLocale, payload: {} }]);
        try {
          // Even a readable output may contain pending source fallbacks. A retry
          // uses only validated prefills, including work saved before recreation.
          if (!(await runPages([targetLocale], 2))) {
            leftoverFailure ??= new FileTranslationWorkflowError(
              "locale_translation_failed",
              "translation failed for locales",
            );
            failedLocales.push(targetLocale);
          }
        } catch (error) {
          leftoverFailure = holdFailure(error);
          console.warn("[file-translation-workflow] locale translation interrupted", {
            jobId: claim.job.id,
            projectId: claim.job.projectId,
            targetLocale,
            sandboxId,
            errorKind: fileTranslationWorkflowErrorKind(error),
          });
          failedLocales.push(targetLocale);
        }
      }
    }

    // A language where every string was rejected has nothing to deliver.
    for (const targetLocale of parsedInput.targetLocales) {
      if (failedLocales.includes(targetLocale)) continue;
      if (!onlyRejectedStringsLeft(targetLocale) || countTranslated(targetLocale) > 0) continue;
      leftoverFailure ??= new FileTranslationWorkflowError(
        "locale_translation_failed",
        "machine translation answers were rejected",
      );
      failedLocales.push(targetLocale);
    }

    // A recreated sandbox may have lost outputs for locales completed earlier.
    // Reassemble them from validated prefills without asking AI to translate again.
    if (!batchSucceeded || outputsOutdated) {
      const successfulLocales = parsedInput.targetLocales.filter(
        (locale) => !failedLocales.includes(locale),
      );
      for (const modelLocales of byModel(successfulLocales)) {
        stage = "build_output";
        let assembledOk = false;
        try {
          const assembled = await runHlForLocales(modelLocales, 2, { force: true });
          cliTokenUsage = addModelTokenUsage(cliTokenUsage, assembled.tokenUsage);
          assembledOk = assembled.ok && assembled.deferredByLimit === 0;
        } catch (error) {
          leftoverFailure = holdFailure(error);
          console.warn("[file-translation-workflow] translation output assembly interrupted", {
            jobId: claim.job.id,
            projectId: claim.job.projectId,
            targetLocaleCount: modelLocales.length,
            sandboxId,
            errorKind: fileTranslationWorkflowErrorKind(error),
          });
        }
        if (!assembledOk) {
          leftoverFailure ??= new FileTranslationWorkflowError(
            "output_assembly_failed",
            "translation output assembly failed",
          );
          for (const targetLocale of modelLocales) {
            try {
              const assembled = await runHlForLocales([targetLocale], 2, { force: true });
              cliTokenUsage = addModelTokenUsage(cliTokenUsage, assembled.tokenUsage);
              if (!assembled.ok || assembled.deferredByLimit !== 0) {
                leftoverFailure ??= new FileTranslationWorkflowError(
                  "output_assembly_failed",
                  "translation output assembly failed",
                );
                failedLocales.push(targetLocale);
              }
            } catch (error) {
              leftoverFailure = holdFailure(error);
              console.warn("[file-translation-workflow] locale output assembly interrupted", {
                jobId: claim.job.id,
                projectId: claim.job.projectId,
                targetLocale,
                sandboxId,
                errorKind: fileTranslationWorkflowErrorKind(error),
              });
              failedLocales.push(targetLocale);
            }
          }
        }
      }
    }

    console.info("file_translation.run.finalized", {
      jobId: claim.job.id,
      workflowRunId: claim.job.workflowRunId,
      path: "sandbox",
      localeCount: parsedInput.targetLocales.length,
      failedLocaleCount: uniqueFileTranslationLocales(failedLocales).length,
      stringCount: sourceEntryCount,
      inputTokens: cliTokenUsage.reduce((total, usage) => total + usage.inputTokens, 0),
      outputTokens: cliTokenUsage.reduce((total, usage) => total + usage.outputTokens, 0),
      laraCharacters,
    });
    return await finishFileTranslation({
      failedLocales,
      leftoverFailure,
      hlOutputBaseFilename,
      projectAcceptedCount,
      projectMatchedKeyCount,
    });
  } catch (error) {
    if (outputFiles.length > 0) {
      const leftoverLocales = remainingFileTranslationLocales({
        targetLocales: parsedInput.targetLocales,
        completedLocales: outputFiles.map((file) => file.locale),
      });
      await recordEvents(
        localeOutcomeEvents(
          outputFiles,
          leftoverLocales,
          (locale) => localeFailureDetails(localeFailureCounts(locale), error),
          localeHeldCount,
        ),
      );
      await enqueueFollowUpForLocales(leftoverLocales);
      console.warn("[file-translation-workflow] completing after interrupt with stored locales", {
        jobId: claim.job.id,
        projectId: claim.job.projectId,
        failedLocales: leftoverLocales,
        followUpJobId,
        completedLocaleCount: outputFiles.length,
        errorKind: fileTranslationWorkflowErrorKind(error),
      });
      await completeFileTranslationJobStep({
        jobId: claim.job.id,
        projectId: claim.job.projectId,
        workflowRunId: claim.job.workflowRunId,
        outputFiles,
        tokenUsage: cliTokenUsage,
        laraCharacters: keptLaraCharacters(),
        failedLocales: leftoverLocales,
        followUpJobId,
        ...leftoverFileTranslationDetails(
          error,
          {
            fileFormat: parsedInput.fileFormat,
            sourceExtension: fileExtension(sourceFile.filename),
            sandboxInputExtension: fileExtension(inputFilename),
          },
          failureCountsOf(leftoverLocales),
        ),
      });
      return outputFiles;
    }

    const leftoverLocales = remainingFileTranslationLocales({
      targetLocales: parsedInput.targetLocales,
      completedLocales: outputFiles.map((file) => file.locale),
    });
    await enqueueFollowUpForLocales(leftoverLocales);

    const failure = jobFailureDetails(failureCountsOf(leftoverLocales), error);
    const reason =
      jobFailureCauseMessage(failure.cause) ??
      userFacingFailureReason(error, {
        fileFormat: parsedInput.fileFormat,
        sourceExtension: fileExtension(sourceFile.filename),
        sandboxInputExtension: fileExtension(inputFilename),
      });
    // Expected failures carry a code. Anything else is a crash, so say where it happened.
    const crashedStage = isFileTranslationWorkflowError(error)
      ? undefined
      : (heldFailureStages.get(error) ?? stage);
    console.error("[file-translation-workflow] file translation failed", {
      jobId: claim.job.id,
      projectId: claim.job.projectId,
      storedFileId: parsedInput.sourceFileId,
      fileFormat: parsedInput.fileFormat,
      sourceExtension: fileExtension(sourceFile.filename),
      sandboxInputExtension: fileExtension(inputFilename),
      byteLength: sourceContent.byteLength,
      hasRepositorySourcePath: Boolean(repositorySourcePath),
      targetLocales: parsedInput.targetLocales,
      failedLocales: leftoverLocales,
      followUpJobId,
      sandboxId,
      error: reason,
      errorKind: fileTranslationWorkflowErrorKind(error),
      ...failure,
      ...(crashedStage ? { crashedStage } : {}),
    });
    await failTranslationJobStep({
      jobId: claim.job.id,
      projectId: claim.job.projectId,
      workflowRunId: claim.job.workflowRunId,
      code:
        fileTranslationWorkflowErrorKind(error) === "provider_key_rejected" ||
        CREDIT_REFUSALS.has(fileTranslationWorkflowErrorKind(error))
          ? fileTranslationWorkflowErrorKind(error)
          : "file_translation_failed",
      message: reason,
      laraCharacters: keptLaraCharacters(),
      failedLocales: leftoverLocales,
      followUpJobId,
      ...failure,
      ...(crashedStage ? { stage: crashedStage } : {}),
    });
    throw error;
  } finally {
    try {
      if (sandboxId) await stopSandboxStep(sandboxId);
    } catch {
      console.warn("[file-translation-workflow] sandbox cleanup failed", { jobId: claim.job.id });
    }
    for (const holdId of creditHoldIds) await releaseLaraCreditStep({ organizationId, holdId });
  }
}
