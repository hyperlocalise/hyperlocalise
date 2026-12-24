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

import { aiDisabledMessage } from "@/lib/ai/ai-disabled";
import type { LaraCharacters } from "@/lib/billing/lara-characters";
import { failureCauseMessage, type FailureCause } from "@/lib/job-events/failure-cause";
import { providerKeyRejectedMessage } from "@/lib/projects/jobs/job-failure-details";
import { choiceProviderLabel } from "@/lib/providers/shared/model-preferences";
import type { SandboxMachineTranslation } from "@/lib/translation/sandbox-llm";
import { replySubject } from "@/lib/resend/reply-subject";
import {
  resolveSandboxTranslationEnv,
  sandboxTranslationConfigLines,
  type SandboxByokCredential,
} from "@/lib/translation/sandbox-llm";
import type { CliTokenUsage } from "@/lib/translation/cli-token-usage";
import {
  MACHINE_TRANSLATION_NOT_SUPPORTED,
  MACHINE_TRANSLATION_NOT_SUPPORTED_MESSAGE,
} from "@/lib/translation/translation-model-choice";
import type { EmailAgentTask, EmailAgentTaskAttachment } from "@/lib/workflow/types";
import { rejectedKeyProvider } from "./file-translation-cli-output";
import {
  markEmailTranslationJobFailed,
  markEmailTranslationJobRunning,
  markEmailTranslationJobSucceeded,
} from "./steps/translation-job";

const sandboxTimeoutMs = 10 * 60 * 1000;

async function createTranslationSandbox(): Promise<{ sandboxId: string }> {
  "use step";

  const { createConfiguredVercelSandbox } = await import("@/lib/vercel-sandbox-config");
  const sandbox = await createConfiguredVercelSandbox({
    timeout: sandboxTimeoutMs,
  });

  return { sandboxId: sandbox.name };
}

// Keeps its step name for workflows already running; it deletes the sandbox, which saves no
// snapshot, where stopping a persistent sandbox would save one nothing restores.
async function stopTranslationSandbox(sandboxId: string): Promise<void> {
  "use step";

  const { disposeVercelSandbox } = await import("@/lib/vercel-sandbox-config");
  await disposeVercelSandbox(sandboxId);
}

async function runSandboxCommand(
  sandboxId: string,
  command: string,
  args: string[],
  options?: { env?: Record<string, string> },
): Promise<{ exitCode: number; output: string }> {
  const { Sandbox } = await import("@vercel/sandbox");
  const sandbox = await Sandbox.get({ name: sandboxId });
  const result = await sandbox.runCommand({
    cmd: command,
    args,
    env: options?.env,
  });
  return {
    exitCode: result.exitCode,
    output: await result.output("both"),
  };
}

async function prepareSandbox(sandboxId: string): Promise<void> {
  "use step";

  const { prepareSandbox: prepareTranslationSandbox } = await import("@/lib/translation/sandbox");
  await prepareTranslationSandbox(sandboxId);
}

async function downloadAttachment(
  sandboxId: string,
  downloadUrl: string,
  filename: string,
): Promise<void> {
  "use step";

  const result = await runSandboxCommand(sandboxId, "curl", ["-fsSL", "-o", filename, downloadUrl]);
  if (result.exitCode !== 0) {
    throw new Error(`failed to download attachment: ${result.output}`);
  }
}

export function buildTempConfig(
  inputFile: string,
  outputFile: string,
  sourceLocale: string | null,
  targetLocale: string,
  instructions: string | null = null,
  byok?: SandboxByokCredential | null,
): string {
  const yamlString = (value: string) => JSON.stringify(value);
  const normalizedInstructions = instructions?.trim();
  const systemPrompt = [
    "You are a translation assistant. Translate the user-provided source text into the requested target language.",
    "Preserve meaning, placeholders, variables, formatting, HTML/Markdown structure, and ICU message syntax.",
    "Do not translate programmatic identifiers inside placeholders or ICU selectors.",
    normalizedInstructions ? `User style instructions: ${normalizedInstructions}` : null,
    "Return only the translated text with no explanations, labels, markdown fences, or quotes unless the translated content itself requires them.",
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
  const userPrompt = ["Translate from {{source}} to {{target}}.", "", "{{input}}"].join("\n");

  return [
    "locales:",
    `  source: ${yamlString(sourceLocale ?? "auto")}`,
    "  targets:",
    `    - ${yamlString(targetLocale)}`,
    "",
    "buckets:",
    "  email:",
    "    files:",
    `      - from: ${yamlString(inputFile)}`,
    `        to: ${yamlString(outputFile)}`,
    "",
    ...sandboxTranslationConfigLines(process.env, byok, {
      system: systemPrompt,
      user: userPrompt,
    }),
  ].join("\n");
}

async function writeTempConfig(
  sandboxId: string,
  configContent: string,
  configPath: string,
): Promise<void> {
  "use step";

  const { Sandbox } = await import("@vercel/sandbox");
  const sandbox = await Sandbox.get({ name: sandboxId });
  await sandbox.writeFiles([{ path: configPath, content: configContent }]);
}

async function runTranslationCommand(
  sandboxId: string,
  inputFile: string,
  outputFile: string,
  requestedSourceLocale: string | null,
  targetLocale: string,
  instructions: string | null,
  jobId: string,
): Promise<{
  exitCode: number;
  output: string;
  tokenUsage: CliTokenUsage | null;
  /** Source characters Lara translated, by language. */
  laraCharacters?: LaraCharacters;
  /** Why a machine translation engine did not translate the file. */
  engineFailure?: FailureCause;
}> {
  "use step";

  const { readSandboxCliTokenUsage, sandboxI18nConfigPath } =
    await import("@/lib/translation/sandbox");
  const { appendHlRunReportOutput } = await import("@/lib/translation/cli-token-usage");
  const { loadSandboxByokCredentialForJob } = await import("@/lib/translation/sandbox-byok");
  const { isSandboxMachineTranslation } = await import("@/lib/translation/sandbox-llm");
  const { assertAiSwitchedOnForJob } = await import("@/lib/ai/ai-policy");
  await assertAiSwitchedOnForJob(jobId);
  const byok = await loadSandboxByokCredentialForJob(jobId);
  const machineTranslation = isSandboxMachineTranslation(byok);
  let sourceLocale = requestedSourceLocale;
  if (!sourceLocale && isSandboxMachineTranslation(byok) && byok.provider !== "lara") {
    const { detectSourceLocale } = await import("@/lib/translation/detect-source-locale");
    const texts = await readSourceTexts(sandboxId, inputFile, null);
    // A file that can't be read goes on to `hl`, which says why.
    if (texts) {
      const detected = await detectSourceLocale(byok, Object.values(texts));
      if ("failure" in detected) {
        return { exitCode: 1, output: "", tokenUsage: null, engineFailure: detected.failure };
      }
      sourceLocale = detected.locale;
    }
  }
  if (isSandboxMachineTranslation(byok)) {
    const { unsupportedEngineLocales } = await import("@/lib/translation/lara-file-translation");
    if ((await unsupportedEngineLocales(byok, sourceLocale, [targetLocale])).length > 0) {
      return {
        exitCode: 1,
        output: "",
        tokenUsage: null,
        engineFailure: "model_language_unsupported",
      };
    }
  }
  const config = buildTempConfig(
    inputFile,
    outputFile,
    sourceLocale,
    targetLocale,
    instructions,
    byok,
  );
  await writeTempConfig(sandboxId, config, sandboxI18nConfigPath);

  const reportPath = `/tmp/hl-run-report-${crypto.randomUUID()}.json`;
  const entriesPath = `/tmp/hl-run-entries-${crypto.randomUUID()}.json`;
  const entriesFlag = machineTranslation ? ` --output-entries ${shellQuote(entriesPath)}` : "";
  const result = await runSandboxCommand(
    sandboxId,
    "bash",
    [
      "-lc",
      appendHlRunReportOutput(
        `hl run --config ${shellQuote(sandboxI18nConfigPath)} --locale ${shellQuote(targetLocale)} --force --progress off${entriesFlag}`,
        reportPath,
      ),
    ],
    {
      env: getSandboxTranslationEnv(byok),
    },
  );
  if (isSandboxMachineTranslation(byok)) {
    return {
      ...result,
      tokenUsage: null,
      ...(await readEngineResult({
        sandboxId,
        engine: byok,
        output: result.output,
        inputFile,
        sourceLocale,
        entriesPath,
        jobId,
      })),
    };
  }
  const tokenUsage = await readSandboxCliTokenUsage(sandboxId, reportPath);
  return { ...result, tokenUsage };
}

/** The source texts of an emailed file by key, or null when `hl` can't read it. */
async function readSourceTexts(
  sandboxId: string,
  inputFile: string,
  sourceLocale: string | null,
): Promise<Record<string, string> | null> {
  const { extractSandboxEntries } = await import("@/lib/translation/sandbox");
  const { sandboxEntriesLocaleOptions } = await import("@/lib/translation/sandbox-cli-release");
  const { hlEntriesPayloadToStringMap } = await import("@/lib/projects/files/hl-entries");
  const source = await extractSandboxEntries(
    sandboxId,
    inputFile,
    sandboxEntriesLocaleOptions(inputFile, sourceLocale),
  );
  return source.ok ? hlEntriesPayloadToStringMap(source.entries) : null;
}

/** Reads what an engine translated, or why it did not, from the CLI's per-string results. */
async function readEngineResult(input: {
  sandboxId: string;
  engine: SandboxMachineTranslation;
  output: string;
  inputFile: string;
  sourceLocale: string | null;
  entriesPath: string;
  jobId: string;
}): Promise<{ laraCharacters?: LaraCharacters; engineFailure?: FailureCause }> {
  const sandbox = await import("@/lib/translation/sandbox");
  const { readSandboxHlRunWrittenEntries } = await import("@/lib/translation/hl-run-entries");
  const { laraRunCharacters } = await import("@/lib/translation/lara-file-translation");
  const { mainFailureCause, sumFailureCounts, workspaceKeyFailureCause } =
    await import("@/lib/job-events/failure-cause");
  const result = await readSandboxHlRunWrittenEntries(
    input.sandboxId,
    input.entriesPath,
    sandbox.readTranslatedFile,
  );
  if (!result.ok) return {};
  const causes = Object.values(result.written.failureCausesByLocale).flatMap((locale) =>
    Object.values(locale),
  );
  if (causes.length > 0) {
    const cause = mainFailureCause(sumFailureCounts(causes.map((item) => ({ [item]: 1 }))));
    if (input.engine.provider !== "lara") {
      // CLIs before `error.reason` only print why.
      if (rejectedKeyProvider(input.output)) return { engineFailure: "provider_key_rejected" };
      return { engineFailure: cause && workspaceKeyFailureCause(cause) };
    }
    if (causes.includes("model_auth_failed")) {
      console.error("file_translation.lara_key_rejected", { jobId: input.jobId });
    }
    return { engineFailure: cause };
  }
  // Only Lara runs on our account, so only its characters are counted.
  if (input.engine.provider !== "lara") return {};
  const texts = await readSourceTexts(input.sandboxId, input.inputFile, input.sourceLocale);
  if (!texts) {
    console.error("[email-translation-workflow] Lara characters not counted", {
      jobId: input.jobId,
    });
    return {};
  }
  return {
    laraCharacters: laraRunCharacters(input.engine.engineId, result.written, texts),
  };
}

async function readTranslatedFile(sandboxId: string, outputFile: string): Promise<Buffer> {
  "use step";

  const { Sandbox } = await import("@vercel/sandbox");
  const sandbox = await Sandbox.get({ name: sandboxId });
  const content = await sandbox.readFileToBuffer({ path: outputFile });
  if (!content) {
    throw new Error(`failed to read translated file: ${outputFile}`);
  }
  return Buffer.from(content);
}

async function logTranslatedFileDiagnostics(
  task: EmailAgentTask,
  attachment: EmailAgentTaskAttachment,
  translatedContent: Buffer,
  outputFilename: string,
): Promise<void> {
  "use step";

  const { getTranslatedFileDiagnostics } = await import("@/lib/translation/diagnostics");
  const diagnostics = await getTranslatedFileDiagnostics(translatedContent, outputFilename);

  console.info("[email-translation-workflow] translated email attachment diagnostics", {
    requestId: task.requestId,
    attachmentId: attachment.id,
    sourceFilename: attachment.filename,
    targetLocale: task.parameters.translate.targetLocale,
    diagnostics,
  });
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

export function getSandboxTranslationEnv(
  byok?: SandboxByokCredential | null,
): Record<string, string> {
  // Read process.env directly so this workflow module never static-imports `@/lib/env`
  // (t3 env + Next helpers are unsafe in the Workflow DevKit sandbox).
  return resolveSandboxTranslationEnv(process.env, byok);
}

async function sendReplyEmail(
  task: EmailAgentTask,
  attachment: EmailAgentTaskAttachment,
  translatedContent: Buffer,
  outputFilename: string,
): Promise<void> {
  "use step";

  const { Resend } = await import("resend");
  const { env } = await import("@/lib/env");
  const { inferAttachmentContentType, toBase64AttachmentContent } =
    await import("@/lib/resend/attachments");

  if (!env.RESEND_API_KEY) {
    throw new Error("Resend is not configured");
  }

  const resend = new Resend(env.RESEND_API_KEY);
  const { sourceLocale, targetLocale, instructions } = task.parameters.translate;
  const result = await resend.emails.send({
    from: `${env.RESEND_FROM_NAME ?? "Hyperlocalise"} <${task.inboundEmailAddress}>`,
    to: task.senderEmail,
    replyTo: task.inboundEmailAddress,
    subject: replySubject(task.subject),
    text: [
      `Your translation is ready. I've converted ${attachment.filename} into ${targetLocale} and attached it as ${outputFilename}.`,
      "",
      sourceLocale
        ? `Source: ${sourceLocale} -> ${targetLocale}`
        : `Source: auto-detect -> ${targetLocale}`,
      instructions ? `Instructions applied: ${instructions}` : null,
      "",
      "Let me know if anything looks off or if you need another language.",
      "",
      "Hyperlocalise Agent",
      `Request ID: ${task.requestId}`,
    ]
      .filter((line): line is string => line !== null)
      .join("\n"),
    attachments: [
      {
        filename: outputFilename,
        content: toBase64AttachmentContent(translatedContent),
        contentType: inferAttachmentContentType(outputFilename),
      },
    ],
    headers: {
      "In-Reply-To": task.originalMessageId,
      References: task.originalMessageId,
    },
  });

  if (result.error) {
    throw new Error(`failed to send reply email: ${result.error.message}`);
  }
}

async function sendFailureReplyEmail(
  task: EmailAgentTask,
  attachment: EmailAgentTaskAttachment,
  reason: string,
): Promise<void> {
  "use step";

  const { Resend } = await import("resend");
  const { env } = await import("@/lib/env");

  if (!env.RESEND_API_KEY) {
    throw new Error("Resend is not configured");
  }

  const resend = new Resend(env.RESEND_API_KEY);
  const result = await resend.emails.send({
    from: `${env.RESEND_FROM_NAME ?? "Hyperlocalise"} <${task.inboundEmailAddress}>`,
    to: task.senderEmail,
    replyTo: task.inboundEmailAddress,
    subject: replySubject(task.subject),
    text: [
      `Sorry, I hit a snag while processing ${attachment.filename} and couldn't finish the task.`,
      "",
      `What happened: ${reason}`,
      "Could you double-check the file and send it again? If it fails a second time, just reply and I'll flag it for the team.",
      "",
      "Hyperlocalise Agent",
      `Request ID: ${task.requestId}`,
    ].join("\n"),
    headers: {
      "In-Reply-To": task.originalMessageId,
      References: task.originalMessageId,
    },
  });

  if (result.error) {
    throw new Error(`failed to send failure reply email: ${result.error.message}`);
  }
}

/** An engine could not translate the file, for a reason with its own text. */
class EngineTranslationError extends Error {
  constructor(readonly reason: string) {
    super(`translation failed: ${reason}`);
    this.name = "EngineTranslationError";
  }
}

export function userFacingFailureReason(error: unknown): string {
  const message = error instanceof Error ? error.message : "Unknown translation failure";

  if (error instanceof EngineTranslationError) return error.reason;

  // The step's error reaches the workflow as its message only, without its class.
  if (message.includes(aiDisabledMessage("workspace"))) {
    return aiDisabledMessage("workspace");
  }

  if (message.includes(MACHINE_TRANSLATION_NOT_SUPPORTED)) {
    return MACHINE_TRANSLATION_NOT_SUPPORTED_MESSAGE;
  }

  if (
    message.includes("hyperlocalise CLI installation failed") ||
    message.includes("sandbox tool installation failed")
  ) {
    return "something went wrong while setting up the translation environment on our end.";
  }

  if (message.includes("failed to download attachment")) {
    return "the attachment couldn't be retrieved from the email. It may have been too large or the link expired.";
  }

  const refusedBy = rejectedKeyProvider(message);
  if (refusedBy) {
    return providerKeyRejectedMessage(choiceProviderLabel(refusedBy));
  }

  if (message.includes("translation failed")) {
    return "the file format may not be supported, or the content didn't match what the translator expected (for example, nested JSON keys that don't match a standard i18n structure).";
  }

  if (message.includes("failed to read translated file")) {
    return "the translation finished, but the output file couldn't be read back. This is usually temporary.";
  }

  return "the translation failed before it could finish. This is usually temporary.";
}

function getOutputFilename(inputFilename: string, targetLocale: string): string {
  const lastDot = inputFilename.lastIndexOf(".");
  if (lastDot === -1) {
    return `${inputFilename}-${targetLocale}`;
  }
  const name = inputFilename.slice(0, lastDot);
  const ext = inputFilename.slice(lastDot);
  return `${name}-${targetLocale}${ext}`;
}

function sanitizeFilename(email: string): string {
  return email.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export function getSandboxInputFilename(attachmentFilename: string): string {
  return sanitizeFilename(attachmentFilename);
}

export function getSandboxOutputFilename(attachmentFilename: string, targetLocale: string): string {
  return getOutputFilename(sanitizeFilename(attachmentFilename), targetLocale);
}

function firstTaskAttachment(task: EmailAgentTask): EmailAgentTaskAttachment {
  const attachment = task.inputs.attachments[0];
  if (!attachment) {
    throw new Error("email agent task has no attachments");
  }
  return attachment;
}

export async function emailTranslationWorkflow(task: EmailAgentTask) {
  "use workflow";

  const { workflowRunId } = getWorkflowMetadata();
  const attachment = firstTaskAttachment(task);
  const { sourceLocale, targetLocale, instructions } = task.parameters.translate;
  const inputFile = getSandboxInputFilename(attachment.filename);
  const outputFile = getSandboxOutputFilename(attachment.filename, targetLocale);
  let sandboxId = "";

  try {
    ({ sandboxId } = await createTranslationSandbox());
    await markEmailTranslationJobRunning({ jobId: task.jobId, workflowRunId });
    await prepareSandbox(sandboxId);
    await downloadAttachment(sandboxId, attachment.downloadUrl, inputFile);

    const translation = await runTranslationCommand(
      sandboxId,
      inputFile,
      outputFile,
      sourceLocale,
      targetLocale,
      instructions,
      task.jobId,
    );

    const engineReason = failureCauseMessage(translation.engineFailure);
    if (engineReason) throw new EngineTranslationError(engineReason);
    if (translation.exitCode !== 0) {
      throw new Error(`translation failed: ${translation.output}`);
    }

    const translatedContent = await readTranslatedFile(sandboxId, outputFile);
    await logTranslatedFileDiagnostics(task, attachment, translatedContent, outputFile);
    await sendReplyEmail(task, attachment, translatedContent, outputFile);
    await markEmailTranslationJobSucceeded({
      jobId: task.jobId,
      workflowRunId,
      sourceFilename: attachment.filename,
      outputFilename: outputFile,
      targetLocale,
      tokenUsage: translation.tokenUsage,
      laraCharacters: translation.laraCharacters,
    });
  } catch (error) {
    const reason = userFacingFailureReason(error);
    try {
      await sendFailureReplyEmail(task, attachment, reason);
    } catch {
      // Best-effort notification; keep the original workflow error.
    }
    await markEmailTranslationJobFailed({ jobId: task.jobId, workflowRunId, reason });
    throw error;
  } finally {
    if (sandboxId) {
      await stopTranslationSandbox(sandboxId);
    }
  }
}
