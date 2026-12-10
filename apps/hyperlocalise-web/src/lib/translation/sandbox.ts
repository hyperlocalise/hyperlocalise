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
import { randomUUID } from "node:crypto";

import { Sandbox, StreamError, type Command } from "@vercel/sandbox";

import { env } from "@/lib/env";
import {
  resolveSandboxLlmProfile,
  resolveSandboxTranslationEnv,
  type SandboxByokCredential,
} from "@/lib/translation/sandbox-llm";
import { createConfiguredVercelSandbox, disposeVercelSandbox } from "@/lib/vercel-sandbox-config";
import {
  inferSupportedFileTranslationFileFormat,
  isSupportedFileTranslationFileFormat,
  type SupportedTranslationFileFormat,
} from "@/lib/translation/file-formats";
import { translationPromptPolicy } from "@/lib/translation/generation";
import {
  appendHlRunReportOutput,
  parseCliTokenUsage,
  type CliTokenUsage,
} from "@/lib/translation/cli-token-usage";
import type { SandboxTranslationContext } from "@/lib/translation/domain";
import {
  hlEntriesPayloadToStringMap,
  parseHlEntriesJson,
  type HlEntriesPayload,
} from "@/lib/projects/files/hl-entries";

export const sandboxTimeoutMs = 10 * 60 * 1000;
export const sandboxTranslationCommandTimeoutMs = 4 * 60 * 1000 + 30 * 1000;
export const crowdinSandboxConfigPath = "/tmp/crowdin.yml";
/** Colocated with sandbox source/output files so CLI pathguard root matches.
 *  Reserved name so a user source named i18n.yml is not overwritten. */
export const sandboxI18nConfigPath = ".hl-sandbox-i18n.yml";
export const sandboxFileBucketName = "file";
export const sandboxCliReportPath = "/tmp/hl-run-report.json";

export type { SandboxTranslationContext };

export class SandboxCommandTimeoutError extends Error {
  readonly code = "sandbox_timeout";

  constructor(command: string, timeoutMs: number) {
    super(`sandbox_timeout: ${command} exceeded ${timeoutMs}ms`);
    this.name = "SandboxCommandTimeoutError";
  }
}

export function isSandboxTimeoutError(error: unknown): boolean {
  if (error instanceof SandboxCommandTimeoutError) {
    return true;
  }
  if (!error || typeof error !== "object") {
    return false;
  }
  const err = error as { name?: unknown; code?: unknown };
  return err.name === "SandboxCommandTimeoutError" || err.code === "sandbox_timeout";
}

export type ExtractSandboxEntriesResult =
  | { ok: true; entries: HlEntriesPayload }
  | { ok: false; exitCode: number; output: string };

export type ExtractSandboxEntriesOptions = {
  /** Source column for files that keep locales in columns, such as `.xlsx`. */
  sourceLocale?: string;
  locale?: string;
  sourcePath?: string;
  srx?: string;
  /** Sandbox path of the file's import filters (`hl entries --import-settings`). */
  importSettingsPath?: string;
};

/** One `hl run` file mapping; `importSettings` is the sandbox path of its import filters. */
export type SandboxRunFileMapping = { from: string; to: string; importSettings?: string | null };

export { hlEntriesPayloadToStringMap };

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "string") {
    return error;
  }
  return "";
}

function errorCauseMessage(error: unknown): string {
  if (!error || typeof error !== "object" || !("cause" in error)) {
    return "";
  }
  return errorMessage((error as { cause?: unknown }).cause);
}

/**
 * True when the sandbox command stream itself died (session no longer accepts commands).
 * The SDK's withResume only recovers HTTP 410/422 stopped states — not StreamError —
 * so callers must stop+resume (or recreate) before retrying commands.
 */
export function isSandboxStreamClosedError(error: unknown): boolean {
  if (error instanceof StreamError) {
    return error.code === "sandbox_stream_closed" || error.code === "stream_ended_early";
  }

  if (!error || typeof error !== "object") {
    return false;
  }

  const err = error as { name?: unknown; code?: unknown; message?: unknown };
  const code = typeof err.code === "string" ? err.code : null;
  if (code === "sandbox_stream_closed" || code === "stream_ended_early") {
    return true;
  }

  const message = errorMessage(error);
  return (
    message.includes("Sandbox stream was closed and is not accepting commands") ||
    message.includes("sandbox_stream_closed") ||
    message.includes("stream_ended_early")
  );
}

/**
 * Transient transport failures while talking to a still-running sandbox.
 * Commonly undici `TypeError: terminated` when the NDJSON/wait connection drops.
 */
export function isSandboxTransientNetworkError(error: unknown): boolean {
  if (isSandboxStreamClosedError(error)) {
    return false;
  }

  const message = errorMessage(error);
  const cause = errorCauseMessage(error);
  const combined = `${message}\n${cause}`;

  if (error instanceof TypeError && message === "terminated") {
    return true;
  }

  return (
    message === "terminated" ||
    combined.includes("fetch failed") ||
    combined.includes("ECONNRESET") ||
    combined.includes("ECONNREFUSED") ||
    combined.includes("ETIMEDOUT") ||
    combined.includes("socket hang up") ||
    combined.includes("other side closed") ||
    combined.includes("UND_ERR_")
  );
}

/** Any disconnect that should trigger sandbox recovery or workflow recreate. */
export function isSandboxDisconnectError(error: unknown): boolean {
  return isSandboxStreamClosedError(error) || isSandboxTransientNetworkError(error);
}

export class SandboxErrorMapper {
  userFacingFailureReason(
    error: unknown,
    detection?: {
      fileFormat?: string | null;
      sourceExtension?: string | null;
    },
  ): string {
    const message = error instanceof Error ? error.message : "Unknown translation failure";

    if (message.startsWith("glossary validation failed")) {
      return message;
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

    if (message.includes("crowdin source download failed")) {
      return "the source file couldn't be downloaded from Crowdin. This is usually temporary.";
    }

    if (message.includes("translation failed") || message.includes("failed to extract entries")) {
      const fileFormat = detection?.fileFormat?.trim() || null;
      const extension = detection?.sourceExtension?.trim() || null;
      const inferredFromExtension = extension
        ? inferSupportedFileTranslationFileFormat(
            `file${extension.startsWith(".") ? extension : `.${extension}`}`,
          )
        : null;
      const supportedFormat =
        (fileFormat &&
        isSupportedFileTranslationFileFormat(fileFormat as SupportedTranslationFileFormat)
          ? (fileFormat as SupportedTranslationFileFormat)
          : null) || inferredFromExtension;
      const detected = fileFormat || supportedFormat || extension?.replace(/^\./, "") || null;
      const kindMatch = /kind=([a-z0-9_]+)/i.exec(message);
      const kind = kindMatch?.[1] ?? null;

      if (kind === "markdown_ast_parity_mismatch" || kind === "markdown_parity_retry_exhausted") {
        return "markdown translation finished but the output structure no longer matched the source. Try again, or simplify complex markdown in the source file.";
      }
      if (kind === "placeholder_parity_mismatch") {
        return "the translation changed placeholders or markup that must stay identical to the source.";
      }
      if (kind === "parser_failed" || kind === "missing_file_extension") {
        if (detected && !supportedFormat) {
          return `the detected file format (${detected}) is not supported for file translation.`;
        }
        return detected
          ? `the ${detected} file couldn't be parsed for translation.`
          : "the file couldn't be parsed for translation.";
      }
      if (supportedFormat && detected) {
        return `translating the ${detected} file failed. This is usually temporary — try again.`;
      }
      if (detected) {
        return `the detected file format (${detected}) may not be supported, or the content didn't match what the translator expected.`;
      }
      return "the file format may not be supported, or the content didn't match what the translator expected.";
    }

    if (message.includes("failed to read translated file")) {
      return "the translation finished, but the output file couldn't be read back. This is usually temporary.";
    }

    if (isSandboxDisconnectError(error)) {
      return "the translation environment disconnected mid-run. This is usually temporary — try again.";
    }

    if (isSandboxTimeoutError(error)) {
      return "the translation took too long to finish. Try the job again.";
    }

    return "the translation failed before it could finish. This is usually temporary.";
  }
}

export class SandboxLifecycle {
  async create(timeoutMs = sandboxTimeoutMs): Promise<{ sandboxId: string }> {
    const sandbox = await createConfiguredVercelSandbox({ timeout: timeoutMs });
    return { sandboxId: sandbox.name };
  }

  async updateTimeout(sandboxId: string, timeoutMs: number): Promise<void> {
    const sandbox = await Sandbox.get({ name: sandboxId });
    await sandbox.update({ timeout: timeoutMs });
  }

  /**
   * Ends a translation sandbox for good once its job is done. Deleting rather than stopping keeps
   * the persistent sandbox from saving a snapshot that nothing will restore.
   */
  async dispose(sandboxId: string): Promise<void> {
    await disposeVercelSandbox(sandboxId);
  }

  /**
   * Force a new session after the command stream dies.
   * Persistent sandboxes restore filesystem from the last snapshot on resume.
   */
  async recoverSession(sandboxId: string): Promise<void> {
    try {
      const sandbox = await Sandbox.get({ name: sandboxId, resume: false });
      await sandbox.stop();
    } catch (error) {
      // Already stopped / gone — still try resume below.
      if (!isSandboxDisconnectError(error)) {
        console.warn("[sandbox] stop before resume failed", {
          sandboxId,
          error: error instanceof Error ? error.message : "unknown",
        });
      }
    }

    await Sandbox.get({ name: sandboxId, resume: true });
  }

  private async withDisconnectRecovery<T>(sandboxId: string, fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (error) {
      if (!isSandboxDisconnectError(error)) {
        throw error;
      }

      console.warn("[sandbox] disconnect during sandbox IO; recovering session", {
        sandboxId,
        streamClosed: isSandboxStreamClosedError(error),
        transientNetwork: isSandboxTransientNetworkError(error),
        error: error instanceof Error ? error.message : "unknown",
      });
      try {
        await this.recoverSession(sandboxId);
      } catch (recoverError) {
        console.warn("[sandbox] session recovery failed", {
          sandboxId,
          error: recoverError instanceof Error ? recoverError.message : "unknown",
        });
        throw error;
      }
      return fn();
    }
  }

  async runCommand(
    sandboxId: string,
    command: string,
    args: string[],
    options?: {
      env?: Record<string, string>;
      output?: "stdout" | "stderr" | "both";
      timeoutMs?: number;
    },
  ): Promise<{ exitCode: number; output: string }> {
    const outputMode = options?.output ?? "both";
    const timeoutController = new AbortController();
    const timeout = options?.timeoutMs
      ? setTimeout(() => timeoutController.abort(), options.timeoutMs)
      : null;

    const throwTimeout = () => {
      throw new SandboxCommandTimeoutError(command, options?.timeoutMs ?? 0);
    };

    const throwIfTimedOut = () => {
      if (timeoutController.signal.aborted) {
        throwTimeout();
      }
    };

    const waitForCommand = (sandboxCommand: Command) =>
      options?.timeoutMs
        ? sandboxCommand.wait({ signal: timeoutController.signal })
        : sandboxCommand.wait();

    const startDetachedCommand = async () => {
      const sandbox = await Sandbox.get({ name: sandboxId });
      // Detached start + wait avoids the long-lived NDJSON wait:true stream that
      // undici often aborts with TypeError: terminated on long hl runs.
      return sandbox.runCommand({
        cmd: command,
        args,
        env: options?.env,
        detached: true,
        ...(options?.timeoutMs
          ? { signal: timeoutController.signal, timeoutMs: options.timeoutMs }
          : {}),
      });
    };

    const waitForDetachedCommand = async (
      started: Awaited<ReturnType<typeof startDetachedCommand>>,
    ) => {
      try {
        return await waitForCommand(started);
      } catch (error) {
        throwIfTimedOut();
        if (!isSandboxDisconnectError(error)) {
          throw error;
        }

        // The detached command may still be running — never submit a second copy.
        console.warn("[sandbox] disconnect while waiting for detached command; retrying wait", {
          sandboxId,
          cmdId: started.cmdId,
          streamClosed: isSandboxStreamClosedError(error),
          transientNetwork: isSandboxTransientNetworkError(error),
          error: error instanceof Error ? error.message : "unknown",
        });

        if (isSandboxStreamClosedError(error)) {
          // Reconnect to the existing detached command first. Stop+resume rolls
          // persistent sandboxes back to the last snapshot and can discard output
          // files from a just-finished run.
          try {
            const sandbox = await Sandbox.get({ name: sandboxId });
            const command = options?.timeoutMs
              ? await sandbox.getCommand(started.cmdId, { signal: timeoutController.signal })
              : await sandbox.getCommand(started.cmdId);
            return await waitForCommand(command);
          } catch (reconnectError) {
            console.warn("[sandbox] reconnect wait failed; recovering session", {
              sandboxId,
              cmdId: started.cmdId,
              error: reconnectError instanceof Error ? reconnectError.message : "unknown",
            });
          }

          try {
            await this.recoverSession(sandboxId);
          } catch (recoverError) {
            console.warn("[sandbox] session recovery failed", {
              sandboxId,
              error: recoverError instanceof Error ? recoverError.message : "unknown",
            });
            throw error;
          }

          const sandbox = await Sandbox.get({ name: sandboxId });
          const command = options?.timeoutMs
            ? await sandbox.getCommand(started.cmdId, { signal: timeoutController.signal })
            : await sandbox.getCommand(started.cmdId);
          return waitForCommand(command);
        }

        return waitForCommand(started);
      }
    };

    try {
      let started;
      try {
        started = await startDetachedCommand();
      } catch (error) {
        throwIfTimedOut();
        if (!isSandboxDisconnectError(error)) {
          throw error;
        }

        console.warn("[sandbox] disconnect during sandbox IO; recovering session", {
          sandboxId,
          streamClosed: isSandboxStreamClosedError(error),
          transientNetwork: isSandboxTransientNetworkError(error),
          error: error instanceof Error ? error.message : "unknown",
        });
        try {
          await this.recoverSession(sandboxId);
        } catch (recoverError) {
          console.warn("[sandbox] session recovery failed", {
            sandboxId,
            error: recoverError instanceof Error ? recoverError.message : "unknown",
          });
          throw error;
        }
        started = await startDetachedCommand();
      }

      const finished = await waitForDetachedCommand(started);
      if (options?.timeoutMs && finished.exitCode === 137) {
        throwTimeout();
      }
      return {
        exitCode: finished.exitCode,
        output: await finished.output(outputMode),
      };
    } finally {
      if (timeout) {
        clearTimeout(timeout);
      }
    }
  }

  async writeFiles(
    sandboxId: string,
    files: Array<{ path: string; content: string | Buffer }>,
  ): Promise<void> {
    return this.withDisconnectRecovery(sandboxId, async () => {
      const sandbox = await Sandbox.get({ name: sandboxId });
      await sandbox.writeFiles(
        files.map((file) => ({
          path: file.path,
          content: file.content,
        })),
      );
    });
  }

  async readFile(sandboxId: string, outputFile: string): Promise<Buffer> {
    const readOnce = async () => {
      const sandbox = await Sandbox.get({ name: sandboxId });
      const content = await sandbox.readFileToBuffer({ path: outputFile });
      if (!content) {
        throw new Error(`failed to read translated file: ${outputFile}`);
      }
      return Buffer.from(content);
    };

    try {
      return await readOnce();
    } catch (error) {
      if (!isSandboxDisconnectError(error)) {
        throw error;
      }

      // Reconnect and retry the read only. Stop+resume rolls persistent sandboxes
      // back to the last snapshot and can discard output files from a just-finished run.
      console.warn("[sandbox] disconnect during sandbox read; retrying read", {
        sandboxId,
        outputFile,
        streamClosed: isSandboxStreamClosedError(error),
        transientNetwork: isSandboxTransientNetworkError(error),
        error: error instanceof Error ? error.message : "unknown",
      });
      return readOnce();
    }
  }
}

export class HyperlocaliseCliConfigBuilder {
  build(
    inputFile: string,
    outputFile: string,
    sourceLocale: string | null,
    targetLocale: string,
    instructions: string | null = null,
    context: SandboxTranslationContext | null = null,
    byok?: SandboxByokCredential | null,
  ): string {
    return this.buildMultiLocale(
      inputFile,
      outputFile,
      sourceLocale,
      [targetLocale],
      instructions,
      context,
      byok,
    );
  }

  buildMultiLocale(
    inputFile: string,
    outputPattern: string,
    sourceLocale: string | null,
    targetLocales: string[],
    instructions: string | null = null,
    context: SandboxTranslationContext | null = null,
    byok?: SandboxByokCredential | null,
    importSettings?: string | null,
  ): string {
    return this.buildMultiFileMultiLocale(
      [{ from: inputFile, to: outputPattern, importSettings }],
      sourceLocale,
      targetLocales,
      instructions,
      context,
      byok,
    );
  }

  /** One i18n.yml bucket with many source files for a single `hl run`. */
  buildMultiFileMultiLocale(
    files: SandboxRunFileMapping[],
    sourceLocale: string | null,
    targetLocales: string[],
    instructions: string | null = null,
    context: SandboxTranslationContext | null = null,
    byok?: SandboxByokCredential | null,
  ): string {
    if (files.length === 0) {
      throw new Error("buildMultiFileMultiLocale requires at least one file mapping");
    }

    const yamlString = (value: string) => JSON.stringify(value);
    const systemPrompt = translationPromptPolicy.buildSandboxConfigPrompt(context, instructions);
    const userPrompt = ["Translate from {{source}} to {{target}}.", "", "{{input}}"].join("\n");
    const targets = targetLocales.map((locale) => `    - ${yamlString(locale)}`);
    const fileLines = files.flatMap((file) => [
      `      - from: ${yamlString(file.from)}`,
      `        to: ${yamlString(file.to)}`,
      ...(file.importSettings?.trim()
        ? [`        import_settings: ${yamlString(file.importSettings.trim())}`]
        : []),
    ]);
    const llmProfile = resolveSandboxLlmProfile(env, byok);

    return [
      "locales:",
      `  source: ${yamlString(sourceLocale ?? "auto")}`,
      "  targets:",
      ...targets,
      "",
      "buckets:",
      `  ${sandboxFileBucketName}:`,
      "    files:",
      ...fileLines,
      "",
      "llm:",
      "  profiles:",
      "    default:",
      `      provider: ${llmProfile.provider}`,
      `      model: ${llmProfile.model}`,
      `      system_prompt: ${yamlString(systemPrompt)}`,
      `      user_prompt: ${yamlString(userPrompt)}`,
    ].join("\n");
  }
}

export class CrowdinSandboxOperations {
  constructor(private readonly lifecycle = new SandboxLifecycle()) {}

  buildTranslationPath(sourceFilename: string): string {
    const lastDot = sourceFilename.lastIndexOf(".");
    if (lastDot === -1) {
      return `${sourceFilename}-%locale%`;
    }

    return `${sourceFilename.slice(0, lastDot)}-%locale%${sourceFilename.slice(lastDot)}`;
  }

  buildFileConfig(input: { sourceFilename: string; includeBaseUrl: boolean }): string {
    return this.buildMultiFileConfig({
      sourceFilenames: [input.sourceFilename],
      includeBaseUrl: input.includeBaseUrl,
    });
  }

  buildMultiFileConfig(input: { sourceFilenames: string[]; includeBaseUrl: boolean }): string {
    if (input.sourceFilenames.length === 0) {
      throw new Error("buildMultiFileConfig requires at least one source filename");
    }

    const lines = ["project_id_env: CROWDIN_PROJECT_ID", "api_token_env: CROWDIN_PERSONAL_TOKEN"];
    if (input.includeBaseUrl) {
      lines.push("base_url_env: CROWDIN_BASE_URL");
    }

    lines.push("base_path: .", "files:");
    for (const sourceFilename of input.sourceFilenames) {
      lines.push(
        `  - source: ${sourceFilename}`,
        `    translation: ${this.buildTranslationPath(sourceFilename)}`,
      );
    }

    return lines.join("\n");
  }

  getEnv(input: {
    externalProjectId: string;
    secretMaterial: string;
    baseUrl?: string | null;
  }): Record<string, string> {
    const crowdinEnv: Record<string, string> = {
      CROWDIN_PROJECT_ID: input.externalProjectId,
      CROWDIN_PERSONAL_TOKEN: input.secretMaterial,
    };
    if (input.baseUrl?.trim()) {
      crowdinEnv.CROWDIN_BASE_URL = input.baseUrl.trim();
    }
    return crowdinEnv;
  }

  async writeFileConfig(input: {
    sandboxId: string;
    sourceFilename: string;
    baseUrl?: string | null;
  }): Promise<void> {
    const config = this.buildFileConfig({
      sourceFilename: input.sourceFilename,
      includeBaseUrl: Boolean(input.baseUrl?.trim()),
    });
    await this.lifecycle.writeFiles(input.sandboxId, [
      { path: crowdinSandboxConfigPath, content: config },
    ]);
  }

  async downloadSource(input: {
    sandboxId: string;
    externalFileId: string;
    sourceFilename: string;
    externalProjectId: string;
    secretMaterial: string;
    baseUrl?: string | null;
  }): Promise<void> {
    await this.writeFileConfig({
      sandboxId: input.sandboxId,
      sourceFilename: input.sourceFilename,
      baseUrl: input.baseUrl,
    });

    const fileId = Number(input.externalFileId);
    if (Number.isNaN(fileId)) {
      throw new Error("Provider file identifiers are invalid");
    }

    const result = await this.lifecycle.runCommand(
      input.sandboxId,
      "bash",
      [
        "-lc",
        `hl crowdin download sources --config ${shellQuote(crowdinSandboxConfigPath)} --file-id ${fileId} --output ${shellQuote(input.sourceFilename)} --force`,
      ],
      { env: this.getEnv(input) },
    );

    if (result.exitCode !== 0) {
      throw new Error(`crowdin source download failed: ${result.output}`);
    }
  }

  async downloadTranslations(input: {
    sandboxId: string;
    targetLocale: string;
    externalProjectId: string;
    secretMaterial: string;
    baseUrl?: string | null;
    mergeApproved?: boolean;
  }): Promise<{ ok: true } | { ok: false; output: string }> {
    const mergeFlag = input.mergeApproved ? " --merge-approved" : "";
    const result = await this.lifecycle.runCommand(
      input.sandboxId,
      "bash",
      [
        "-lc",
        `hl crowdin download translations --config ${shellQuote(crowdinSandboxConfigPath)} --language ${shellQuote(input.targetLocale)}${mergeFlag}`,
      ],
      { env: this.getEnv(input) },
    );

    if (result.exitCode !== 0) {
      return { ok: false, output: result.output };
    }

    return { ok: true };
  }
}

export class HyperlocaliseCliRunner {
  constructor(
    private readonly lifecycle = new SandboxLifecycle(),
    private readonly configBuilder = new HyperlocaliseCliConfigBuilder(),
    private readonly crowdinOps?: CrowdinSandboxOperations,
    private readonly errorMapper = new SandboxErrorMapper(),
  ) {
    this.crowdinOps ??= new CrowdinSandboxOperations(this.lifecycle);
  }

  get crowdin() {
    return this.crowdinOps!;
  }

  get errors() {
    return this.errorMapper;
  }

  async prepare(_sandboxId: string): Promise<void> {
    // hyperlocalise CLI is installed during sandbox creation in vercel-sandbox-config.
  }

  async downloadAttachment(
    sandboxId: string,
    downloadUrl: string,
    filename: string,
  ): Promise<void> {
    const result = await this.lifecycle.runCommand(sandboxId, "curl", [
      "-fsSL",
      "-o",
      filename,
      downloadUrl,
    ]);
    if (result.exitCode !== 0) {
      throw new Error(`failed to download attachment: ${result.output}`);
    }
  }

  async writeFile(sandboxId: string, filename: string, content: Buffer): Promise<void> {
    await this.lifecycle.writeFiles(sandboxId, [{ path: filename, content }]);
  }

  async writeFiles(
    sandboxId: string,
    files: Array<{ path: string; content: string | Buffer }>,
  ): Promise<void> {
    await this.lifecycle.writeFiles(sandboxId, files);
  }

  buildConfig(
    inputFile: string,
    outputFile: string,
    sourceLocale: string | null,
    targetLocale: string,
    instructions: string | null = null,
    context: SandboxTranslationContext | null = null,
    byok?: SandboxByokCredential | null,
  ): string {
    return this.configBuilder.build(
      inputFile,
      outputFile,
      sourceLocale,
      targetLocale,
      instructions,
      context,
      byok,
    );
  }

  buildMultiLocaleConfig(
    inputFile: string,
    outputPattern: string,
    sourceLocale: string | null,
    targetLocales: string[],
    instructions: string | null = null,
    context: SandboxTranslationContext | null = null,
    byok?: SandboxByokCredential | null,
    importSettings?: string | null,
  ): string {
    return this.configBuilder.buildMultiLocale(
      inputFile,
      outputPattern,
      sourceLocale,
      targetLocales,
      instructions,
      context,
      byok,
      importSettings,
    );
  }

  buildMultiFileMultiLocaleConfig(
    files: SandboxRunFileMapping[],
    sourceLocale: string | null,
    targetLocales: string[],
    instructions: string | null = null,
    context: SandboxTranslationContext | null = null,
    byok?: SandboxByokCredential | null,
  ): string {
    return this.configBuilder.buildMultiFileMultiLocale(
      files,
      sourceLocale,
      targetLocales,
      instructions,
      context,
      byok,
    );
  }

  async writeTempConfig(
    sandboxId: string,
    configContent: string,
    configPath: string,
  ): Promise<void> {
    await this.lifecycle.writeFiles(sandboxId, [{ path: configPath, content: configContent }]);
  }

  async runTranslation(
    sandboxId: string,
    inputFile: string,
    outputFile: string,
    sourceLocale: string | null,
    targetLocale: string,
    instructions: string | null,
  ): Promise<{ exitCode: number; output: string; tokenUsage: CliTokenUsage | null }> {
    const config = this.configBuilder.build(
      inputFile,
      outputFile,
      sourceLocale,
      targetLocale,
      instructions,
    );
    await this.writeTempConfig(sandboxId, config, sandboxI18nConfigPath);

    const result = await this.lifecycle.runCommand(
      sandboxId,
      "bash",
      [
        "-lc",
        appendHlRunReportOutput(
          `hl run --config ${shellQuote(sandboxI18nConfigPath)} --locale ${shellQuote(targetLocale)} --force --progress off`,
          sandboxCliReportPath,
        ),
      ],
      { env: getSandboxTranslationEnv() },
    );
    const tokenUsage = await this.readCliTokenUsage(sandboxId, sandboxCliReportPath);
    return { ...result, tokenUsage };
  }

  async readCliTokenUsage(sandboxId: string, reportPath: string): Promise<CliTokenUsage | null> {
    try {
      const content = await this.lifecycle.readFile(sandboxId, reportPath);
      return parseCliTokenUsage(JSON.parse(content.toString("utf8")));
    } catch {
      return null;
    }
  }

  async readTranslatedFile(sandboxId: string, outputFile: string): Promise<Buffer> {
    return this.lifecycle.readFile(sandboxId, outputFile);
  }

  async extractEntries(
    sandboxId: string,
    path: string,
    options?: ExtractSandboxEntriesOptions,
  ): Promise<ExtractSandboxEntriesResult> {
    const sourceLocale = options?.sourceLocale?.trim();
    const sourceLocaleFlag = sourceLocale ? ` --source-locale ${shellQuote(sourceLocale)}` : "";
    const locale = options?.locale?.trim();
    const localeFlag = locale ? ` --locale ${shellQuote(locale)}` : "";
    const sourcePath = options?.sourcePath?.trim();
    const sourceFlag = sourcePath ? ` --source ${shellQuote(sourcePath)}` : "";
    const srx = options?.srx?.trim();
    const srxFlag = srx ? ` --srx ${shellQuote(srx)}` : "";
    const importSettingsPath = options?.importSettingsPath?.trim();
    const importSettingsFlag = importSettingsPath
      ? ` --import-settings ${shellQuote(importSettingsPath)}`
      : "";
    // Sandbox command.output() concatenates NDJSON log chunks as JS strings. When a
    // UTF-8 multi-byte character (e.g. Vietnamese ề = E1 BB 81) is split across
    // chunks, each orphaned byte becomes U+FFFD (�). Write entries to a file and
    // read bytes instead so CAT / pull persist valid Unicode.
    const outputPath = `/tmp/hl-entries-${randomUUID()}.json`;
    try {
      const result = await this.lifecycle.runCommand(sandboxId, "bash", [
        "-lc",
        `hl entries ${shellQuote(path)}${sourceLocaleFlag}${localeFlag}${sourceFlag}${srxFlag}${importSettingsFlag} > ${shellQuote(outputPath)}`,
      ]);
      if (result.exitCode !== 0) {
        return { ok: false, exitCode: result.exitCode, output: result.output };
      }

      try {
        const content = await this.lifecycle.readFile(sandboxId, outputPath);
        return {
          ok: true,
          entries: parseHlEntriesJson(JSON.parse(content.toString("utf8"))),
        };
      } catch (error) {
        return {
          ok: false,
          exitCode: 0,
          output: error instanceof Error ? error.message : "failed to read or parse entries JSON",
        };
      }
    } finally {
      try {
        await this.lifecycle.runCommand(sandboxId, "rm", ["-f", outputPath]);
      } catch {
        // Best-effort cleanup; sandboxes are ephemeral.
      }
    }
  }
}

const defaultLifecycle = new SandboxLifecycle();
const defaultRunner = new HyperlocaliseCliRunner(defaultLifecycle);

export function getSandboxTranslationEnv(
  byok?: SandboxByokCredential | null,
): Record<string, string> {
  return resolveSandboxTranslationEnv(env, byok);
}

export function getOutputFilename(inputFilename: string, targetLocale: string): string {
  const lastDot = inputFilename.lastIndexOf(".");
  if (lastDot === -1) {
    return `${inputFilename}-${targetLocale}`;
  }
  const name = inputFilename.slice(0, lastDot);
  const ext = inputFilename.slice(lastDot);
  return `${name}-${targetLocale}${ext}`;
}

/** Output path pattern for multi-locale `hl run` configs (`{{target}}` resolved by the CLI). */
export function getOutputFilenamePattern(inputFilename: string): string {
  const lastDot = inputFilename.lastIndexOf(".");
  if (lastDot === -1) {
    return `${inputFilename}-{{target}}`;
  }
  const name = inputFilename.slice(0, lastDot);
  const ext = inputFilename.slice(lastDot);
  return `${name}-{{target}}${ext}`;
}

export function sanitizeFilename(email: string): string {
  return email.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export function getSandboxInputFilename(attachmentFilename: string): string {
  return sanitizeFilename(attachmentFilename);
}

export function getSandboxOutputFilename(attachmentFilename: string, targetLocale: string): string {
  return getOutputFilename(sanitizeFilename(attachmentFilename), targetLocale);
}

export async function createTranslationSandbox(timeoutMs?: number) {
  return defaultLifecycle.create(timeoutMs);
}

export async function updateTranslationSandboxTimeout(sandboxId: string, timeoutMs: number) {
  return defaultLifecycle.updateTimeout(sandboxId, timeoutMs);
}

export async function disposeTranslationSandbox(sandboxId: string) {
  return defaultLifecycle.dispose(sandboxId);
}

export async function recoverTranslationSandboxSession(sandboxId: string) {
  return defaultLifecycle.recoverSession(sandboxId);
}

export async function runSandboxCommand(
  sandboxId: string,
  command: string,
  args: string[],
  options?: {
    env?: Record<string, string>;
    output?: "stdout" | "stderr" | "both";
    timeoutMs?: number;
  },
) {
  return defaultLifecycle.runCommand(sandboxId, command, args, options);
}

export async function prepareSandbox(sandboxId: string) {
  return defaultRunner.prepare(sandboxId);
}

export async function downloadAttachment(sandboxId: string, downloadUrl: string, filename: string) {
  return defaultRunner.downloadAttachment(sandboxId, downloadUrl, filename);
}

export async function writeFileToSandbox(sandboxId: string, filename: string, content: Buffer) {
  return defaultRunner.writeFile(sandboxId, filename, content);
}

export async function writeFilesToSandbox(
  sandboxId: string,
  files: Array<{ path: string; content: string | Buffer }>,
) {
  return defaultRunner.writeFiles(sandboxId, files);
}

export function buildTempConfig(
  inputFile: string,
  outputFile: string,
  sourceLocale: string | null,
  targetLocale: string,
  instructions: string | null = null,
  context: SandboxTranslationContext | null = null,
  byok?: SandboxByokCredential | null,
) {
  return defaultRunner.buildConfig(
    inputFile,
    outputFile,
    sourceLocale,
    targetLocale,
    instructions,
    context,
    byok,
  );
}

export function buildMultiLocaleTempConfig(
  inputFile: string,
  outputPattern: string,
  sourceLocale: string | null,
  targetLocales: string[],
  instructions: string | null = null,
  context: SandboxTranslationContext | null = null,
  byok?: SandboxByokCredential | null,
  importSettings?: string | null,
) {
  return defaultRunner.buildMultiLocaleConfig(
    inputFile,
    outputPattern,
    sourceLocale,
    targetLocales,
    instructions,
    context,
    byok,
    importSettings,
  );
}

export function buildMultiFileMultiLocaleTempConfig(
  files: SandboxRunFileMapping[],
  sourceLocale: string | null,
  targetLocales: string[],
  instructions: string | null = null,
  context: SandboxTranslationContext | null = null,
  byok?: SandboxByokCredential | null,
) {
  return defaultRunner.buildMultiFileMultiLocaleConfig(
    files,
    sourceLocale,
    targetLocales,
    instructions,
    context,
    byok,
  );
}

export async function writeTempConfig(
  sandboxId: string,
  configContent: string,
  configPath: string,
) {
  return defaultRunner.writeTempConfig(sandboxId, configContent, configPath);
}

export async function runTranslationCommand(
  sandboxId: string,
  inputFile: string,
  outputFile: string,
  sourceLocale: string | null,
  targetLocale: string,
  instructions: string | null,
) {
  return defaultRunner.runTranslation(
    sandboxId,
    inputFile,
    outputFile,
    sourceLocale,
    targetLocale,
    instructions,
  );
}

export async function readSandboxCliTokenUsage(sandboxId: string, reportPath: string) {
  return defaultRunner.readCliTokenUsage(sandboxId, reportPath);
}

export async function readTranslatedFile(sandboxId: string, outputFile: string) {
  return defaultRunner.readTranslatedFile(sandboxId, outputFile);
}

export function buildCrowdinTranslationPath(sourceFilename: string) {
  return defaultRunner.crowdin.buildTranslationPath(sourceFilename);
}

export function buildCrowdinFileSandboxConfig(input: {
  sourceFilename: string;
  includeBaseUrl: boolean;
}) {
  return defaultRunner.crowdin.buildFileConfig(input);
}

export function buildCrowdinMultiFileSandboxConfig(input: {
  sourceFilenames: string[];
  includeBaseUrl: boolean;
}) {
  return defaultRunner.crowdin.buildMultiFileConfig(input);
}

export function getCrowdinSandboxEnv(input: {
  externalProjectId: string;
  secretMaterial: string;
  baseUrl?: string | null;
}) {
  return defaultRunner.crowdin.getEnv(input);
}

export async function writeCrowdinFileSandboxConfig(input: {
  sandboxId: string;
  sourceFilename: string;
  baseUrl?: string | null;
}) {
  return defaultRunner.crowdin.writeFileConfig(input);
}

export async function extractSandboxEntries(
  sandboxId: string,
  path: string,
  options?: ExtractSandboxEntriesOptions,
): Promise<ExtractSandboxEntriesResult> {
  return defaultRunner.extractEntries(sandboxId, path, options);
}

export async function downloadCrowdinSourceInSandbox(
  input: Parameters<CrowdinSandboxOperations["downloadSource"]>[0],
) {
  return defaultRunner.crowdin.downloadSource(input);
}

export async function downloadCrowdinTranslationsInSandbox(
  input: Parameters<CrowdinSandboxOperations["downloadTranslations"]>[0],
) {
  return defaultRunner.crowdin.downloadTranslations(input);
}

export function userFacingFailureReason(
  error: unknown,
  detection?: {
    fileFormat?: string | null;
    sourceExtension?: string | null;
  },
) {
  return defaultRunner.errors.userFacingFailureReason(error, detection);
}
