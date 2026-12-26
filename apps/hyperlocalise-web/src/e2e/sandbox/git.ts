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
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { CommandHandlerContext, CommandResponse } from "@vercel/sandbox-mock";

import {
  copyFromSandbox,
  copyToSandbox,
  execOrThrow,
  runInContainer,
  type SandboxExec,
} from "./hyperlocalise-cli";

/** The sandbox's working folder, where Vercel puts the repository. */
const REPOSITORY_DIRECTORY = "/vercel/sandbox";
const CREDENTIALS_FILE = ".git-credentials";

/** The `source` of a sandbox that starts with a repository. */
export type GitSource = {
  url: string;
  revision?: string;
  depth?: number;
  username?: string;
  password?: string;
};

/** What `git` runs with. Only `home` holds its settings, and it never asks for a password. */
function gitEnv(home: string): NodeJS.ProcessEnv {
  return {
    NODE_ENV: "production",
    PATH: process.env.PATH,
    HOME: home,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
    // The certificate of the mock gateway, which answers for the Git hosts.
    ...(process.env.GIT_SSL_CAINFO ? { GIT_SSL_CAINFO: process.env.GIT_SSL_CAINFO } : {}),
  };
}

/**
 * Clones a repository with the real `git`, as Vercel does when it creates a sandbox, and returns
 * its files, `.git` included. The credentials are used once and not kept in the clone.
 */
export async function cloneRepository(
  source: GitSource,
): Promise<{ path: string; content: Buffer }[]> {
  const root = await mkdtemp(join(tmpdir(), "git-e2e-"));
  try {
    const repository = join(root, "repository");
    await mkdir(repository);
    const credentials = Buffer.from(`${source.username ?? ""}:${source.password ?? ""}`);
    const env: NodeJS.ProcessEnv = {
      ...gitEnv(root),
      ...(source.password
        ? {
            GIT_CONFIG_COUNT: "1",
            GIT_CONFIG_KEY_0: "http.extraHeader",
            GIT_CONFIG_VALUE_0: `Authorization: Basic ${credentials.toString("base64")}`,
          }
        : {}),
    };
    for (const args of [
      ["init", "--quiet", "--template="],
      // The mock's file system does not keep who may run a file.
      ["config", "core.fileMode", "false"],
      ["remote", "add", "origin", source.url],
      [
        "fetch",
        "--quiet",
        ...(source.depth ? ["--depth", String(source.depth)] : []),
        "origin",
        source.revision ?? "HEAD",
      ],
      ["checkout", "--quiet", "--detach", "FETCH_HEAD"],
    ]) {
      const { exitCode, stderr } = await runInContainer("git", args, { cwd: repository, env });
      if (exitCode !== 0) {
        throw new Error(`sandbox mock could not clone ${source.url}: git ${args[0]}: ${stderr}`);
      }
    }
    const entries = await readdir(repository, { recursive: true, withFileTypes: true });
    return await Promise.all(
      entries
        .filter((entry) => entry.isFile())
        .map(async (entry) => {
          const localPath = join(entry.parentPath, entry.name);
          return {
            path: `${REPOSITORY_DIRECTORY}${localPath.slice(repository.length)}`,
            content: await readFile(localPath),
          };
        }),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

/** The settings a command got for `git` alone, such as the credentials of a clone. */
async function readGitConfig(exec: SandboxExec): Promise<Record<string, string>> {
  const lines = (await execOrThrow(exec, "env")).split("\n");
  return Object.fromEntries(
    lines
      .filter((line) => /^GIT_CONFIG_(COUNT|KEY_\d+|VALUE_\d+)=/.test(line))
      .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
  );
}

async function readCredentials(exec: SandboxExec): Promise<string> {
  const result = await exec(`cat ~/${CREDENTIALS_FILE}`);
  return result.exitCode === 0 ? result.stdout : "";
}

/**
 * Runs the real `git` for a mock sandbox, on a copy of its repository, and copies what changed back.
 */
export async function runGit(
  args: string[],
  { exec }: CommandHandlerContext,
): Promise<CommandResponse> {
  if (!exec) {
    throw new Error("the sandbox mock did not provide exec");
  }
  const root = await mkdtemp(join(tmpdir(), "git-e2e-"));
  try {
    const cwd = (await execOrThrow(exec, "pwd")).trim();
    const before = await copyFromSandbox(exec, root, [REPOSITORY_DIRECTORY]);
    const gitDirectory = join(REPOSITORY_DIRECTORY, ".git");
    if ([...before.keys()].some((path) => path.startsWith(`${gitDirectory}/`))) {
      // `git` wants these two even when they are empty, and only files are copied.
      for (const directory of ["objects", "refs"]) {
        await mkdir(join(root, gitDirectory, directory), { recursive: true });
      }
    }
    await writeFile(join(root, CREDENTIALS_FILE), await readCredentials(exec), { mode: 0o600 });
    const { stdout, stderr, exitCode } = await runInContainer("git", args, {
      cwd: join(root, cwd),
      env: { ...gitEnv(root), ...(await readGitConfig(exec)) },
    });
    await copyToSandbox(exec, root, before, [REPOSITORY_DIRECTORY]);
    return {
      stdout: stdout?.replaceAll(root, ""),
      stderr: stderr?.replaceAll(root, ""),
      exitCode,
    };
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
