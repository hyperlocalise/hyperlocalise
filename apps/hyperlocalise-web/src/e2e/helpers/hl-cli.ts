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
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { access, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { expect } from "vite-plus/test";

import { isReleaseVersionAtLeast } from "@/lib/translation/sandbox-cli-version";

import { e2eUrl } from "../constants";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { PUBLIC_API_URL } from "./public-api";

const execFileAsync = promisify(execFile);

const WEB_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const REPO_ROOT = resolve(WEB_DIR, "../..");
const CACHE_DIR = join(WEB_DIR, ".cache/hl-e2e");
const RELEASES_URL = "https://github.com/hyperlocalise/hyperlocalise/releases/download";
/** The first release that knows `public_api_base_url`. Earlier ones refuse a config that has it. */
const PUBLIC_API_BASE_URL_RELEASE = "1.16.0";
const CONFIG_PATH = "i18n.yml";
const CLI_TIMEOUT_MS = 60_000;

/** Stands for the CLI built from this checkout, where a released version such as "1.15.1" can go. */
export const CHECKOUT = "checkout";
export type HlVersion = typeof CHECKOUT | `${number}.${number}.${number}`;

/** The last release that uploads to the web app's older `/api/v1` routes, not to public-api. */
export const OLDER_API_RELEASE = "1.15.1";
/** The first release that writes a pulled file as the API sends it, in the source file's format. */
export const SOURCE_FORMAT_RELEASE = "1.18.0";

/** Where a source file is in the workspace, and where its translation goes. */
export type SyncedFile = { from: string; to: string };

/** Time for the first build or download of a CLI on a machine. Later ones use a cache. */
export const CLI_INSTALL_TIMEOUT_MS = 5 * 60_000;

/** Each version has its own folder, because the CLI prints the name it was started with. */
function cliPath(version: HlVersion) {
  return join(CACHE_DIR, version, "hl");
}

/** Builds `hl` from this checkout, or downloads a released version that is not there yet. */
export async function installHl(version: HlVersion) {
  if (version === CHECKOUT) {
    await execFileAsync("go", ["build", "-o", cliPath(version), "./apps/cli"], {
      cwd: REPO_ROOT,
      // As .goreleaser.yml builds the released CLI.
      env: { ...process.env, CGO_ENABLED: "0" },
    });
    return;
  }
  const isInstalled = await access(cliPath(version)).then(
    () => true,
    () => false,
  );
  if (!isInstalled) {
    await downloadRelease(version);
  }
}

async function fetchReleaseFile(version: string, name: string) {
  const url = `${RELEASES_URL}/v${version}/${name}`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`GET ${url} answered ${response.status}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

async function downloadRelease(version: Exclude<HlVersion, typeof CHECKOUT>) {
  const arch = process.arch === "x64" ? "amd64" : process.arch;
  const archive = `hyperlocalise_${version}_${process.platform}_${arch}.tar.gz`;
  const [content, checksums] = await Promise.all([
    fetchReleaseFile(version, archive),
    fetchReleaseFile(version, "checksums.txt"),
  ]);
  const checksum = createHash("sha256").update(content).digest("hex");
  if (!checksums.toString().split("\n").includes(`${checksum}  ${archive}`)) {
    throw new Error(`${archive} does not match the checksums.txt of its release`);
  }

  const directory = dirname(cliPath(version));
  await mkdir(directory, { recursive: true });
  const archivePath = join(directory, archive);
  await writeFile(archivePath, content);
  await execFileAsync("tar", ["-xzf", archivePath, "-C", directory, "hyperlocalise"]);
  await rm(archivePath);
  // Last, so an interrupted download does not count as installed.
  await rename(join(directory, "hyperlocalise"), cliPath(version));
}

export type HlResult = { exitCode: number; stdout: string; stderr: string };

export type HlWorkspace = {
  /** Runs `hl` in the workspace folder and returns its result, whether or not it succeeds. */
  run: (apiKey: string, args: string[]) => Promise<HlResult>;
  /** The bytes of a file in the workspace folder. */
  read: (path: string) => Promise<Buffer>;
  /** Writes a file in the workspace folder, or replaces it. */
  write: (path: string, content: string | Uint8Array) => Promise<void>;
  /** The text of every file in the workspace folder except `i18n.yml`, by path. */
  readAll: () => Promise<Record<string, string>>;
  remove: () => Promise<void>;
};

const DEFAULT_SYNCED_FILES: SyncedFile[] = [
  { from: "locales/en-US.json", to: "locales/{{target}}.json" },
];

/**
 * Makes a temporary folder with these files and an `i18n.yml` that syncs `locales/en-US.json`, or
 * the files in `syncedFiles`, with the project on the e2e stack, for this version of `hl`. It asks
 * for French, or for `targetLocales`. Call `installHl` first, and `remove` when done.
 */
export async function createHlWorkspace(
  version: HlVersion,
  project: NativeProjectFixture,
  files: Record<string, string>,
  syncedFiles: SyncedFile[] = DEFAULT_SYNCED_FILES,
  targetLocales: readonly string[] = ["fr-FR"],
): Promise<HlWorkspace> {
  const root = await mkdtemp(join(tmpdir(), "hl-cli-e2e-"));
  const hasPublicApiBaseUrl =
    version === CHECKOUT || isReleaseVersionAtLeast(version, PUBLIC_API_BASE_URL_RELEASE);
  const config = {
    locales: { source: "en-US", targets: targetLocales },
    buckets: { app: { files: syncedFiles } },
    // The CLI requires a profile. Sync commands do not call it.
    llm: { profiles: { default: { provider: "openai", model: "unused", prompt: "unused" } } },
    hyperlocalise: {
      project_id: project.projectId,
      api_base_url: e2eUrl("/api"),
      ...(hasPublicApiBaseUrl ? { public_api_base_url: PUBLIC_API_URL } : {}),
    },
  };
  // JSON is valid YAML.
  const contents = { [CONFIG_PATH]: JSON.stringify(config, null, 2), ...files };
  const write = async (path: string, content: string | Uint8Array) => {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  };
  for (const [path, content] of Object.entries(contents)) {
    await write(path, content);
  }

  return {
    run: (apiKey, args) =>
      new Promise((resolveResult, reject) => {
        execFile(
          cliPath(version),
          args,
          {
            cwd: root,
            // Nothing else from this machine, such as GITHUB_SHA, which `sync push` would send.
            env: {
              PATH: process.env.PATH,
              HOME: root,
              HYPERLOCALISE_API_KEY: apiKey,
              NODE_ENV: "production",
            },
            timeout: CLI_TIMEOUT_MS,
          },
          (error, stdout, stderr) => {
            // Without an exit code, the CLI did not start or was stopped by the timeout.
            if (error && typeof error.code !== "number") {
              reject(error);
              return;
            }
            resolveResult({ exitCode: Number(error?.code ?? 0), stdout, stderr });
          },
        );
      }),
    read: (path) => readFile(join(root, path)),
    write,
    readAll: async () => {
      const entries = await readdir(root, { recursive: true, withFileTypes: true });
      const paths = entries
        .filter((entry) => entry.isFile())
        .map((entry) => relative(root, join(entry.parentPath, entry.name)))
        .filter((path) => path !== CONFIG_PATH)
        .toSorted();
      return Object.fromEntries(
        await Promise.all(
          paths.map(async (path) => [path, await readFile(join(root, path), "utf8")] as const),
        ),
      );
    },
    remove: () => rm(root, { recursive: true, force: true }),
  };
}

/** Runs a command with `--output json` that must work, and returns its report. */
export async function runHlReport(workspace: HlWorkspace, apiKey: string, args: string[]) {
  const result = await workspace.run(apiKey, args);
  // Compared with stderr, so a failed run shows its reason.
  expect(result).toMatchObject({ exitCode: 0, stderr: "" });
  return JSON.parse(result.stdout) as Record<string, unknown>;
}
