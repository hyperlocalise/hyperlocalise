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
import { readTranslatedFile, writeFileToSandbox } from "@/lib/translation/sandbox";
import {
  applySandboxJobStatePatch,
  isEmptySandboxJobStatePatch,
  type LocaleEntries,
  type SandboxJobState,
  type SandboxJobStatePatch,
} from "@/workflows/file-translation-sandbox-state";

/** Where a file job keeps its state in the sandbox. See `file-translation-sandbox-state.ts`. */
export const SANDBOX_JOB_STATE_PATHS = {
  source: "/tmp/hl-job-state-source.json",
  prefilled: "/tmp/hl-job-state-prefilled.json",
  confirmed: "/tmp/hl-job-state-confirmed.json",
} as const;

async function writeJson(sandboxId: string, path: string, value: unknown) {
  await writeFileToSandbox(sandboxId, path, Buffer.from(JSON.stringify(value), "utf8"));
}

async function readJson<T>(sandboxId: string, path: string): Promise<T> {
  return JSON.parse((await readTranslatedFile(sandboxId, path)).toString("utf8")) as T;
}

/** Writes a job's whole state, as after preparation or into a recreated sandbox. */
export async function seedSandboxJobState(
  sandboxId: string,
  state: { sourceEntries: Record<string, string> } & SandboxJobState,
) {
  await writeJson(sandboxId, SANDBOX_JOB_STATE_PATHS.source, state.sourceEntries);
  await writeJson(sandboxId, SANDBOX_JOB_STATE_PATHS.prefilled, state.prefilled);
  await writeJson(sandboxId, SANDBOX_JOB_STATE_PATHS.confirmed, state.confirmed);
}

export async function readSandboxSourceEntries(sandboxId: string) {
  return readJson<Record<string, string>>(sandboxId, SANDBOX_JOB_STATE_PATHS.source);
}

export async function readSandboxConfirmed(sandboxId: string) {
  return readJson<LocaleEntries>(sandboxId, SANDBOX_JOB_STATE_PATHS.confirmed);
}

/** Applies the workflow's changes since the last page and returns the reused translations. */
export async function patchSandboxJobState(
  sandboxId: string,
  patch: SandboxJobStatePatch,
): Promise<LocaleEntries> {
  const prefilled = await readJson<LocaleEntries>(sandboxId, SANDBOX_JOB_STATE_PATHS.prefilled);
  if (isEmptySandboxJobStatePatch(patch)) return prefilled;
  const confirmed = await readSandboxConfirmed(sandboxId);
  const next = applySandboxJobStatePatch({ prefilled, confirmed }, patch);
  await writeJson(sandboxId, SANDBOX_JOB_STATE_PATHS.prefilled, next.prefilled);
  await writeJson(sandboxId, SANDBOX_JOB_STATE_PATHS.confirmed, next.confirmed);
  return next.prefilled;
}
