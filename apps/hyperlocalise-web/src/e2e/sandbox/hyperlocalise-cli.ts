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
import { execFile, type ExecFileOptions } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import type { CommandHandlerContext, CommandResponse } from "@vercel/sandbox-mock";

/** Sandbox folders the app keeps its files in. */
const SHARED_DIRECTORIES = ["/vercel/sandbox", "/tmp"];
const CLI_PATH = process.env.E2E_HL_PATH ?? "/usr/local/bin/hl";
const COMMAND_TIMEOUT_MS = 10 * 60 * 1000;
const COMMAND_MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

export type SandboxExec = NonNullable<CommandHandlerContext["exec"]>;

export function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

/** Runs a real command in the web container, outside the mock. `input` is what it reads from stdin. */
export function runInContainer(
  file: string,
  args: string[],
  options: ExecFileOptions = {},
  input = "",
): Promise<CommandResponse> {
  return new Promise((resolve) => {
    const child = execFile(
      file,
      args,
      {
        ...options,
        encoding: "utf8",
        maxBuffer: COMMAND_MAX_OUTPUT_BYTES,
        timeout: COMMAND_TIMEOUT_MS,
      },
      (error, stdout, stderr) => {
        const exitCode = typeof error?.code === "number" ? error.code : error ? 1 : 0;
        // A command that could not start has no stderr of its own.
        resolve({ stdout, stderr: stderr || error?.message || "", exitCode });
      },
    );
    // A command that ends before it reads its input is no failure of its own.
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(input);
  });
}

export async function execOrThrow(exec: SandboxExec, script: string): Promise<string> {
  const result = await exec(script);
  if (result.exitCode !== 0) {
    throw new Error(`sandbox mock command failed: ${result.stderr}`);
  }
  return result.stdout;
}

/** Copies the sandbox's files under `root` and returns their contents by sandbox path. */
export async function copyFromSandbox(
  exec: SandboxExec,
  root: string,
  directories = SHARED_DIRECTORIES,
): Promise<Map<string, Buffer>> {
  const files = new Map<string, Buffer>();
  for (const directory of directories) {
    await mkdir(join(root, directory), { recursive: true });
    const listing = await exec(`find ${directory} -type f`);
    for (const path of listing.stdout.split("\n").filter(Boolean)) {
      const encoded = await execOrThrow(exec, `base64 ${shellQuote(path)}`);
      const content = Buffer.from(encoded, "base64");
      await mkdir(dirname(join(root, path)), { recursive: true });
      await writeFile(join(root, path), content);
      files.set(path, content);
    }
  }
  return files;
}

/** Writes the files a command added or changed back to the sandbox, and removes the ones it deleted. */
export async function copyToSandbox(
  exec: SandboxExec,
  root: string,
  before: Map<string, Buffer>,
  directories = SHARED_DIRECTORIES,
) {
  const deleted = new Set(before.keys());
  for (const directory of directories) {
    const entries = await readdir(join(root, directory), { recursive: true, withFileTypes: true });
    for (const entry of entries.filter((candidate) => candidate.isFile())) {
      const localPath = join(entry.parentPath, entry.name);
      const path = localPath.slice(root.length);
      const content = await readFile(localPath);
      deleted.delete(path);
      if (before.get(path)?.equals(content)) {
        continue;
      }
      await execOrThrow(
        exec,
        `mkdir -p ${shellQuote(dirname(path))} && ` +
          `printf %s '${content.toString("base64")}' | base64 -d > ${shellQuote(path)}`,
      );
    }
  }
  for (const path of deleted) {
    await execOrThrow(exec, `rm -f ${shellQuote(path)}`);
  }
}

/**
 * Runs the real `hl` for a mock sandbox: copies the sandbox's files to a temporary folder, runs
 * the CLI there with the sandbox's environment and the stack's certificates, and copies its output
 * files back.
 */
export async function runHyperlocaliseCli(
  args: string[],
  { exec, stdin }: CommandHandlerContext,
): Promise<CommandResponse> {
  if (!exec) {
    throw new Error("the sandbox mock did not provide exec");
  }
  const root = await mkdtemp(join(tmpdir(), "hl-e2e-"));
  try {
    const before = await copyFromSandbox(exec, root);
    const cwd = (await execOrThrow(exec, "pwd")).trim();
    const sandboxEnv = Object.fromEntries(
      (await execOrThrow(exec, "env"))
        .split("\n")
        .filter((line) => line.includes("="))
        .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
    );
    const toLocalPath = (arg: string) =>
      SHARED_DIRECTORIES.some((directory) => arg.startsWith(`${directory}/`))
        ? join(root, arg)
        : arg;

    const { stdout, stderr, exitCode } = await runInContainer(
      CLI_PATH,
      args.map(toLocalPath),
      {
        cwd: join(root, cwd),
        env: {
          ...sandboxEnv,
          HOME: root,
          PATH: process.env.PATH,
          NODE_ENV: "production",
          // The certificate of the AI mock, which answers for the AI providers.
          ...(process.env.SSL_CERT_DIR ? { SSL_CERT_DIR: process.env.SSL_CERT_DIR } : {}),
        },
      },
      stdin,
    );
    await copyToSandbox(exec, root, before);
    return {
      stdout: stdout?.replaceAll(root, ""),
      stderr: stderr?.replaceAll(root, ""),
      exitCode,
    };
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
