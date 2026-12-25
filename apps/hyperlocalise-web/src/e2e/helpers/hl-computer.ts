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
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, expect } from "vite-plus/test";

import {
  CHECKOUT,
  CLI_INSTALL_TIMEOUT_MS,
  createHlFolder,
  type HlFolder,
  type HlResult,
  installHl,
} from "./hl-cli";

/** The HTTPS proxy of docker/mock-gateway-e2e, which leads to the mocks and nowhere else. */
const PROXY_URL = process.env.E2E_MOCK_GATEWAY_PROXY_URL ?? "http://localhost:4071";
/** The test controls of the two mocks that have a CA certificate of their own. */
const CA_URLS = [
  process.env.E2E_MOCK_GATEWAY_URL ?? "http://localhost:4070",
  process.env.E2E_AI_MOCK_URL ?? "http://localhost:4060",
];
/** The AI mock's gateway. It answers as any service with OpenAI's API, also a model on a computer. */
const AI_MOCK_GATEWAY_URL = process.env.E2E_AI_MOCK_GATEWAY_URL ?? "http://localhost:4010";

/** The API of a model on the person's own computer, such as Ollama's. */
export const LOCAL_MODEL_URL = `${AI_MOCK_GATEWAY_URL}/v1`;
export const CONFIG = "i18n.yml";

/**
 * Builds `hl` from this checkout before the tests of a file, and gives a way to run a test in a
 * folder on "a person's computer". The `hl` there has no Hyperlocalise project or key. It calls the
 * fixed addresses of AI providers and translation tools, and reaches our mocks of them.
 */
export function useHlOnComputer() {
  let directory = "";
  let caFile = "";

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), "hl-ca-e2e-"));
    caFile = join(directory, "ca.pem");
    const certificates = await Promise.all(
      CA_URLS.map(async (url) => {
        const response = await fetch(new URL("/ca.pem", url));
        expect(response.status).toBe(200);
        return response.text();
      }),
    );
    await writeFile(caFile, certificates.join("\n"));
    await installHl(CHECKOUT);
  }, CLI_INSTALL_TIMEOUT_MS);

  afterAll(() => rm(directory, { recursive: true, force: true }));

  /** Runs `test` in a folder with these files, and removes the folder. */
  return async function inFolder(
    files: Record<string, string>,
    env: Record<string, string>,
    test: (folder: HlFolder) => Promise<void>,
  ) {
    const folder = await createHlFolder(CHECKOUT, files, {
      HTTPS_PROXY: PROXY_URL,
      SSL_CERT_FILE: caFile,
      ...env,
    });
    try {
      await test(folder);
    } finally {
      await folder.remove();
    }
  };
}

type ConfigOptions = {
  targets: string[];
  files: { from: string; to: string }[];
  profile?: { provider: string; model: string };
  [section: string]: unknown;
};

/** An `i18n.yml`. JSON is valid YAML. */
export function hlConfig({
  targets,
  files,
  profile = { provider: "openai", model: "gpt-5.2" },
  ...sections
}: ConfigOptions) {
  return json({
    locales: { source: "en-US", targets },
    buckets: { app: { files } },
    llm: { profiles: { default: profile } },
    ...sections,
  });
}

/** JSON as `hl` writes it. */
export const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

export async function readJson<T = Record<string, string>>(folder: HlFolder, path: string) {
  return JSON.parse((await folder.read(path)).toString("utf8")) as T;
}

/** Runs a command that must work, and returns what it printed. */
export async function runHl(folder: HlFolder, args: string[]) {
  const result = await folder.run(args);
  // Compared with stderr, so a failed run shows its reason.
  expect(result, result.stdout).toMatchObject({ exitCode: 0, stderr: "" });
  return result.stdout;
}

/** Runs a command that must fail with this error, and returns its result. */
export async function runHlRefused(
  folder: HlFolder,
  args: string[],
  error: string,
): Promise<HlResult> {
  const result = await folder.run(args);
  expect(result.exitCode, result.stdout).toBe(1);
  expect(result.stderr).toContain(error);
  return result;
}
