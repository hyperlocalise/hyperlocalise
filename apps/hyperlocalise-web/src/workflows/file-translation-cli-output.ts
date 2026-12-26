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

import {
  ownKeyMachineTranslationEngines,
  type OwnKeyMachineTranslationProvider,
} from "@/lib/providers/shared/model-preferences";
import { sandboxByokProviders, type SandboxByokProvider } from "@/lib/translation/sandbox-llm";

/** A provider whose key a workspace can connect. */
export type OwnKeyProvider = SandboxByokProvider | OwnKeyMachineTranslationProvider;

const EXCEL_TARGET_COLUMN_MISSING_PATTERN =
  /has no column for "([^"]+)": map one in the import settings/g;

/** Target locales the CLI could not write a workbook for: no header row and no mapped column. */
export function excelTargetColumnMissingLocales(output: string): string[] {
  const locales = new Set<string>();
  for (const match of output.matchAll(EXCEL_TARGET_COLUMN_MISSING_PATTERN)) {
    locales.add(match[1]!);
  }
  return [...locales];
}

// `hl` names the managed gateway "ai_gateway", so these names mean the workspace's own key. The
// OpenAI, Anthropic, Groq and Mistral APIs answer 401; Gemini answers 400 with its own words.
const PROVIDER_KEY_REJECTED_PATTERN = new RegExp(
  `translate with provider "(${sandboxByokProviders.join("|")})":[^\\n]*?` +
    "(?:API error: 401\\b|API key not valid)",
);

// A machine translation profile is named after its provider (`mtProfileLines`). CLIs before
// `error.reason` only print the engine's error code, and give a key that Google refuses the code of
// any other bad request.
const ENGINE_KEY_REJECTED_PATTERN = new RegExp(
  `for profile "(${ownKeyMachineTranslationEngines.map((engine) => engine.provider).join("|")})"` +
    " \\([^)\\n]*\\): (?:mt_auth_failed\\b|[^\\n]*API key not valid)",
);

/** The provider that refused the workspace's own API key, or null when none did. */
export function rejectedKeyProvider(output: string): OwnKeyProvider | null {
  const match =
    PROVIDER_KEY_REJECTED_PATTERN.exec(output) ?? ENGINE_KEY_REJECTED_PATTERN.exec(output);
  return match ? (match[1] as OwnKeyProvider) : null;
}

const CLI_ERROR_LINE_PATTERN = /error|failed|xlsx:|refus/i;
const CLI_ERROR_TAIL_LINES = 5;
const CLI_ERROR_LINE_MAX_LENGTH = 200;

/**
 * The last error lines of CLI output, for logs. Quoted text (sheet names, keys, strings) is
 * redacted, so no file content is logged.
 */
export function redactedCliErrorTail(output: string): string[] {
  return output
    .split("\n")
    .filter((line) => CLI_ERROR_LINE_PATTERN.test(line))
    .slice(-CLI_ERROR_TAIL_LINES)
    .map((line) =>
      line
        .replace(/"(?:[^"\\]|\\.)*"/g, '"…"')
        .replace(/'(?:[^'\\]|\\.)*'/g, "'…'")
        .trim()
        .slice(0, CLI_ERROR_LINE_MAX_LENGTH),
    );
}
