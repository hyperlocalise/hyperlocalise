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
import { countRunes } from "@/lib/qa/count-runes";

/**
 * Translations one sandbox `hl run` asks for. Each page is a workflow step whose result the
 * workflow replays, so fewer, larger pages keep its history small; 200 at four workers still ends
 * well inside the sandbox command timeout.
 */
export const FILE_TRANSLATION_MAX_TRANSLATIONS_PER_SESSION = 200;
export const FILE_TRANSLATION_MIN_PAGES = 2;
export const FILE_TRANSLATION_TIME_PER_KEY_LOCALE_MS = 3_000;
export const FILE_TRANSLATION_SANDBOX_OVERHEAD_MS = 2 * 60 * 1_000;
export const FILE_TRANSLATION_MIN_SANDBOX_TIMEOUT_MS = 10 * 60 * 1_000;
export const FILE_TRANSLATION_MAX_SANDBOX_TIMEOUT_MS = 24 * 60 * 60 * 1_000;

/** Source characters of the strings each language still needs, counted once per language. */
export function countPendingFileCharacters(
  sourceEntries: Record<string, string>,
  targetLocales: string[],
  prefilledByLocale: Record<string, Record<string, string>>,
): number {
  let characters = 0;
  for (const [key, sourceText] of Object.entries(sourceEntries)) {
    if (!sourceText.trim()) continue;
    const pending = targetLocales.filter((locale) => !prefilledByLocale[locale]?.[key]?.trim());
    if (pending.length > 0) characters += pending.length * countRunes(sourceText);
  }
  return characters;
}

export function countPendingFileTranslations(
  sourceEntries: Record<string, string>,
  targetLocales: string[],
  prefilledByLocale: Record<string, Record<string, string>>,
): number {
  const sourceKeys = Object.keys(sourceEntries).filter((key) => sourceEntries[key]?.trim());
  return targetLocales.reduce((total, locale) => {
    const prefilled = prefilledByLocale[locale] ?? {};
    const pendingForLocale = sourceKeys.filter((key) => !prefilled[key]?.trim()).length;
    return total + pendingForLocale;
  }, 0);
}

export function calculateFileTranslationSandboxTimeoutMs(translationCount: number): number {
  const normalizedTranslationCount = Math.max(0, Math.floor(translationCount));
  const workloadTimeoutMs =
    normalizedTranslationCount * FILE_TRANSLATION_TIME_PER_KEY_LOCALE_MS +
    FILE_TRANSLATION_SANDBOX_OVERHEAD_MS;

  return Math.min(
    FILE_TRANSLATION_MAX_SANDBOX_TIMEOUT_MS,
    Math.max(FILE_TRANSLATION_MIN_SANDBOX_TIMEOUT_MS, workloadTimeoutMs),
  );
}

export function calculateFileTranslationMaxPages(pendingTranslationCount: number): number {
  const normalizedPendingCount = Math.max(0, Math.floor(pendingTranslationCount));
  return Math.max(
    FILE_TRANSLATION_MIN_PAGES,
    Math.ceil(normalizedPendingCount / FILE_TRANSLATION_MAX_TRANSLATIONS_PER_SESSION) + 1,
  );
}

export type FileTranslationPageDecision = "done" | "continue" | "abort";

/** Decide whether to keep paging after one `hl run` and the collected delta. */
export function nextFileTranslationPageDecision(input: {
  cliHardFailure: boolean;
  invalidCount: number;
  pendingCount: number;
  acceptedCount: number;
  deferredByLimit: number;
  failedCount: number;
}): FileTranslationPageDecision {
  if (input.cliHardFailure || input.invalidCount > 0) {
    return "abort";
  }
  if (input.pendingCount === 0) {
    return "done";
  }
  if (input.acceptedCount === 0 && input.deferredByLimit === 0 && input.failedCount === 0) {
    return "abort";
  }
  return "continue";
}

/** Parse `deferred_by_limit=N` from `hl run` stdout. Missing marker means 0. */
export function parseDeferredByLimit(output: string): number {
  const match = /\bdeferred_by_limit=(\d+)\b/.exec(output);
  if (!match) {
    return 0;
  }
  return Number.parseInt(match[1] ?? "0", 10) || 0;
}
