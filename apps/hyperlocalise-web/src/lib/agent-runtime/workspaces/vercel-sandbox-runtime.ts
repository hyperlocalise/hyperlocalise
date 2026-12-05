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
import { Sandbox } from "@vercel/sandbox";

import {
  createConfiguredVercelSandbox,
  disposeVercelSandbox,
  getOrCreateEphemeralVercelSandbox,
  type VercelSandboxImageScope,
} from "@/lib/vercel-sandbox-config";

import type {
  GitWorkspaceSource,
  WorkspaceCommandResult,
  WorkspaceRunCommandOptions,
  WorkspaceRuntime,
  WorkspaceSearchInput,
  WorkspaceSearchMatch,
  WorkspaceSnapshotRef,
} from "./types";

const defaultSandboxTimeoutMs = 10 * 60 * 1000;

/**
 * Upper bound for a single sandbox command. Without it a hung process blocks the
 * caller until the Vercel function hits its 800s limit and the whole run is lost.
 */
export const DEFAULT_SANDBOX_COMMAND_TIMEOUT_MS = 5 * 60 * 1000;

/** Extra time for the client-side abort after the server-side SIGKILL deadline. */
const SANDBOX_COMMAND_ABORT_GRACE_MS = 15 * 1000;

export class VercelSandboxCommandError extends Error {
  readonly command: string;
  readonly argCount: number;
  readonly argFlags: string[];
  readonly sandboxId: string;
  readonly responseStatus?: number;
  readonly responseStatusText?: string;
  readonly responseUrl?: string;
  readonly providerErrorCode?: string;
  readonly providerErrorMessage?: string;
  readonly providerRequestId?: string;

  constructor(input: { sandboxId: string; command: string; args: string[]; cause: unknown }) {
    const details = extractVercelSandboxErrorDetails(input.cause);
    const argFlags = extractSafeArgFlags(input.args);
    super(
      `Vercel sandbox command failed: ${input.command} ` +
        `(sandboxId=${input.sandboxId}, args=${input.args.length}` +
        `${details.responseStatus ? `, status=${details.responseStatus}` : ""}` +
        `${details.providerErrorCode ? `, providerErrorCode=${details.providerErrorCode}` : ""})`,
      { cause: input.cause },
    );
    this.name = "VercelSandboxCommandError";
    this.command = input.command;
    this.argCount = input.args.length;
    this.argFlags = argFlags;
    this.sandboxId = input.sandboxId;
    this.responseStatus = details.responseStatus;
    this.responseStatusText = details.responseStatusText;
    this.responseUrl = details.responseUrl;
    this.providerErrorCode = details.providerErrorCode;
    this.providerErrorMessage = details.providerErrorMessage;
    this.providerRequestId = details.providerRequestId;
  }
}

const maxLoggedArgFlags = 24;

function extractSafeArgFlags(args: string[]): string[] {
  const flags: string[] = [];
  const seen = new Set<string>();

  for (const arg of args) {
    if (!/^-{1,2}[A-Za-z]/.test(arg)) {
      continue;
    }

    const flag = arg.includes("=") ? arg.slice(0, arg.indexOf("=")) : arg;
    if (seen.has(flag)) {
      continue;
    }

    flags.push(flag);
    seen.add(flag);
    if (flags.length >= maxLoggedArgFlags) {
      break;
    }
  }

  return flags;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function stringField(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}

function numberField(record: Record<string, unknown>, key: string): number | undefined {
  const value = record[key];
  return typeof value === "number" ? value : undefined;
}

function extractVercelSandboxErrorDetails(error: unknown) {
  if (!isRecord(error)) {
    return {};
  }

  const response = isRecord(error.response) ? error.response : undefined;
  const json = isRecord(error.json) ? error.json : undefined;
  const providerError = json && isRecord(json.error) ? json.error : undefined;

  return {
    responseStatus:
      numberField(error, "responseStatus") ??
      (response ? numberField(response, "status") : undefined),
    responseStatusText:
      stringField(error, "responseStatusText") ??
      (response ? stringField(response, "statusText") : undefined),
    responseUrl:
      stringField(error, "responseUrl") ?? (response ? stringField(response, "url") : undefined),
    providerErrorCode:
      (providerError ? stringField(providerError, "code") : undefined) ??
      stringField(error, "code"),
    providerErrorMessage:
      (providerError ? stringField(providerError, "message") : undefined) ??
      stringField(error, "message"),
    providerRequestId:
      (providerError ? stringField(providerError, "requestId") : undefined) ??
      (providerError ? stringField(providerError, "request_id") : undefined) ??
      stringField(error, "requestId") ??
      stringField(error, "request_id"),
  };
}

export const SANDBOX_WRITE_SYMLINK_DENIED = 42;
export const SANDBOX_WRITE_PATH_INVALID = 43;
export const SANDBOX_WRITE_OUTSIDE_WORKSPACE = 44;
export const SANDBOX_WRITE_ROOT_UNAVAILABLE = 45;
export const SANDBOX_WRITE_GIT_METADATA_DENIED = 46;

function shellQuote(value: string) {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

/** Emulates GNU `realpath -m` when the host realpath is BSD. */
function sandboxRealpathMissingJs(): string {
  return [
    'const fs=require("fs");',
    'const path=require("path");',
    'const dest=path.resolve(process.argv[1]||"");',
    "const parts=dest.split(path.sep).filter(Boolean);",
    'let current=dest.startsWith(path.sep)?path.sep:"";',
    "for (let i=0;i<parts.length;i++) {",
    "  const next=path.join(current,parts[i]);",
    "  try { current=fs.realpathSync(next); }",
    "  catch { current=path.join(next,...parts.slice(i+1)); break; }",
    "}",
    "process.stdout.write(current);",
  ].join("");
}

/**
 * Validate the destination and create its parent directory.
 * Rejects leaf or parent-path symlinks so planted or applyPatch-created
 * links cannot escape the workspace. File bytes are written separately
 * through the sandbox file API so they are not stuffed into command args.
 */
export function buildSandboxWritePathGuardScript(path: string): string {
  return [
    "set -euo pipefail",
    `target=${shellQuote(path)}`,
    "root=$(pwd -P)",
    `if [ -z "$root" ]; then exit ${SANDBOX_WRITE_ROOT_UNAVAILABLE}; fi`,
    `if [ -z "$target" ]; then exit ${SANDBOX_WRITE_PATH_INVALID}; fi`,
    `if [ -L "$target" ]; then exit ${SANDBOX_WRITE_SYMLINK_DENIED}; fi`,
    'case "$target" in',
    "  /*) dest=$target ;;",
    "  *) dest=$root/$target ;;",
    "esac",
    `if command -v realpath >/dev/null 2>&1 && resolved=$(realpath -m -- "$dest" 2>/dev/null) && [ -n "$resolved" ]; then`,
    "  :",
    "else",
    `  if ! command -v node >/dev/null 2>&1; then exit ${SANDBOX_WRITE_ROOT_UNAVAILABLE}; fi`,
    `  resolved=$(node -e ${shellQuote(sandboxRealpathMissingJs())} -- "$dest")`,
    `  if [ -z "$resolved" ]; then exit ${SANDBOX_WRITE_ROOT_UNAVAILABLE}; fi`,
    "fi",
    'case "$resolved" in',
    `  "$root"|"$root"/*) ;;`,
    `  *) exit ${SANDBOX_WRITE_OUTSIDE_WORKSPACE} ;;`,
    "esac",
    // Deny `.git/config` and other git metadata. `*/.git/*` does not match `.gitignore`.
    'case "/$resolved/" in',
    `  */.git/*) exit ${SANDBOX_WRITE_GIT_METADATA_DENIED} ;;`,
    "esac",
    "remaining=$target",
    "current=.",
    // Relative paths only: walk each component and refuse any symlink.
    'if [ "${target#/}" = "$target" ]; then',
    '  while [ -n "$remaining" ]; do',
    '    case "$remaining" in',
    "      */*)",
    "        component=${remaining%%/*}",
    "        remaining=${remaining#*/}",
    "        ;;",
    "      *)",
    "        component=$remaining",
    "        remaining=",
    "        ;;",
    "    esac",
    '    [ -n "$component" ] || continue',
    '    [ "$component" = "." ] && continue',
    `    if [ "$component" = ".." ]; then exit ${SANDBOX_WRITE_OUTSIDE_WORKSPACE}; fi`,
    '    if [ "$current" = "." ]; then',
    "      current=$component",
    "    else",
    "      current=$current/$component",
    "    fi",
    `    if [ -L "$current" ]; then exit ${SANDBOX_WRITE_SYMLINK_DENIED}; fi`,
    "  done",
    "fi",
    'mkdir -p -- "$(dirname -- "$resolved")"',
  ].join("\n");
}

export class VercelSandboxRuntime implements WorkspaceRuntime {
  constructor(readonly id: string) {}

  async runCommand(
    command: string,
    args: string[],
    options: WorkspaceRunCommandOptions = {},
  ): Promise<WorkspaceCommandResult> {
    const timeoutMs = options.timeoutMs ?? DEFAULT_SANDBOX_COMMAND_TIMEOUT_MS;
    // Server-side timeout kills the process; the client-side abort is a backstop
    // in case the log stream stalls after the kill.
    const deadline = AbortSignal.timeout(timeoutMs + SANDBOX_COMMAND_ABORT_GRACE_MS);
    const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
    const sandbox = await Sandbox.get({ name: this.id });
    let result;
    try {
      result = await sandbox.runCommand(command, args, { timeoutMs, signal });
    } catch (error) {
      throw new VercelSandboxCommandError({
        sandboxId: this.id,
        command,
        args,
        cause: error,
      });
    }
    return {
      exitCode: result.exitCode,
      output: await result.output(options.output ?? "both"),
    };
  }

  async readFile(path: string): Promise<string> {
    const guard = await this.runCommand(
      "bash",
      [
        "-lc",
        `set -euo pipefail; target=${shellQuote(path)}; if [ -L "$target" ]; then exit 42; fi; resolved=$(readlink -f "$target" 2>/dev/null || true); if [ -z "$resolved" ] || [ ! -f "$resolved" ]; then exit 43; fi; case "$resolved" in /etc/*|/proc/*|/sys/*|/var/*|/root/*|/home/*/.ssh/*) exit 44;; esac; printf '%s' "$resolved"`,
      ],
      { output: "stdout" },
    );

    if (guard.exitCode === 42) {
      throw new Error("Symlink reads are not allowed.");
    }
    if (guard.exitCode === 43) {
      throw new Error(`Failed to read ${path}`);
    }
    if (guard.exitCode === 44) {
      throw new Error("Path resolves outside the workspace.");
    }
    if (guard.exitCode !== 0) {
      throw new Error(guard.output || `Failed to read ${path}`);
    }

    const resolvedPath = guard.output.trim();
    if (!resolvedPath) {
      throw new Error(`Failed to read ${path}`);
    }

    // Binary read avoids sandbox stdout UTF-8 corruption (multi-byte → �).
    // Use the guard-resolved absolute path so the bytes match what was validated.
    const sandbox = await Sandbox.get({ name: this.id });
    const content = await sandbox.readFileToBuffer({ path: resolvedPath });
    if (!content) {
      throw new Error(`Failed to read ${path}`);
    }
    return Buffer.from(content).toString("utf8");
  }

  async writeFile(path: string, content: string | Buffer): Promise<void> {
    const result = await this.runCommand("bash", ["-lc", buildSandboxWritePathGuardScript(path)]);
    if (result.exitCode === SANDBOX_WRITE_SYMLINK_DENIED) {
      throw new Error("Symlink writes are not allowed.");
    }
    if (result.exitCode === SANDBOX_WRITE_GIT_METADATA_DENIED) {
      throw new Error("Writes under .git/ are not allowed.");
    }
    if (result.exitCode === SANDBOX_WRITE_OUTSIDE_WORKSPACE) {
      throw new Error("Path resolves outside the workspace.");
    }
    if (result.exitCode !== 0) {
      throw new Error(result.output || `Failed to write ${path}`);
    }

    const sandbox = await Sandbox.get({ name: this.id });
    const bytes = Buffer.isBuffer(content) ? content : Buffer.from(content);
    try {
      await sandbox.writeFiles([{ path, content: bytes }]);
    } catch (error) {
      throw new VercelSandboxCommandError({
        sandboxId: this.id,
        command: "writeFiles",
        args: [path],
        cause: error,
      });
    }
  }

  async search(input: WorkspaceSearchInput): Promise<WorkspaceSearchMatch[]> {
    const result = await this.runCommand("grep", [
      "-r",
      "-n",
      "-F",
      "--exclude-dir=node_modules",
      "--exclude-dir=.git",
      input.pattern,
      input.path ?? ".",
    ]);
    if (result.exitCode >= 2) {
      throw new Error(result.output || "Search command failed");
    }

    return result.output
      .split("\n")
      .filter(Boolean)
      .slice(0, input.maxResults ?? 100)
      .flatMap((line) => {
        const first = line.indexOf(":");
        const second = line.indexOf(":", first + 1);
        if (first === -1 || second === -1) {
          return [];
        }
        return [
          {
            path: line.slice(0, first),
            lineNum: Number(line.slice(first + 1, second)),
            line: line.slice(second + 1),
          },
        ];
      });
  }

  async snapshot(): Promise<WorkspaceSnapshotRef> {
    throw new Error("Vercel sandbox snapshot support is not wired into WorkspaceRuntime yet.");
  }

  async restore(_snapshot: WorkspaceSnapshotRef): Promise<void> {
    throw new Error("Vercel sandbox restore support is not wired into WorkspaceRuntime yet.");
  }

  async stop(): Promise<void> {
    const sandbox = await Sandbox.get({ name: this.id });
    try {
      await sandbox.stop();
    } catch (error) {
      throw new VercelSandboxCommandError({
        sandboxId: this.id,
        command: "stop",
        args: [],
        cause: error,
      });
    }
  }
}

export async function createVercelSandboxWorkspace(input: {
  source?: GitWorkspaceSource;
  timeoutMs?: number;
  imageScope?: VercelSandboxImageScope;
}): Promise<WorkspaceRuntime> {
  const sandbox = await createConfiguredVercelSandbox({
    ...(input.source ? { source: input.source } : {}),
    timeout: input.timeoutMs ?? defaultSandboxTimeoutMs,
    imageScope: input.imageScope,
  });

  return new VercelSandboxRuntime(sandbox.name);
}

/**
 * The running workspace with this name, started when there is none. Steps of one job share it
 * instead of creating a sandbox each. It keeps no filesystem between sessions and saves no
 * snapshots; end it with {@link disposeWorkspace}.
 */
export async function getOrCreateEphemeralVercelSandboxWorkspace(input: {
  name: string;
  timeoutMs?: number;
  imageScope?: VercelSandboxImageScope;
}): Promise<WorkspaceRuntime> {
  const { sandbox } = await getOrCreateEphemeralVercelSandbox({
    name: input.name,
    timeout: input.timeoutMs ?? defaultSandboxTimeoutMs,
    imageScope: input.imageScope,
  });
  return new VercelSandboxRuntime(sandbox.name);
}

/** Deletes a workspace's sandbox and its snapshots. */
export async function disposeWorkspace(workspaceId: string): Promise<void> {
  await disposeVercelSandbox(workspaceId);
}

export function getVercelSandboxWorkspace(sandboxId: string): WorkspaceRuntime {
  return new VercelSandboxRuntime(sandboxId);
}

export async function stopWorkspace(workspaceId: string): Promise<void> {
  await getVercelSandboxWorkspace(workspaceId).stop();
}
