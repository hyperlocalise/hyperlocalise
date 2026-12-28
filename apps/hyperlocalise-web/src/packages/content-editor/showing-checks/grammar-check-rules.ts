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
import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";

/** How long typing rests before AI reads the grammar. */
export const EDITOR_GRAMMAR_CHECK_DEBOUNCE_MS = 1_500;
export const GRAMMAR_FORMAT_CHECK_PREFIX = "qa-grammar:";
/** A wrong character in Chinese or Japanese. A string can have several, so the message follows. */
export const AI_SPELLING_FORMAT_CHECK_PREFIX = "spelling-ai:";
export const GRAMMAR_LIMIT_CHECK_ID = "grammar-limit";

/** Rows that the AI grammar check writes, while someone types or in a scan. */
export function isGrammarFormatCheck(check: ContentEditorFormatCheck) {
  return (
    check.id.startsWith(GRAMMAR_FORMAT_CHECK_PREFIX) ||
    check.id.startsWith(AI_SPELLING_FORMAT_CHECK_PREFIX) ||
    check.id === GRAMMAR_LIMIT_CHECK_ID
  );
}

/** Replaces the grammar rows, such as those of an older scan, with the live answer. */
export function mergeGrammarFormatChecks(
  checks: readonly ContentEditorFormatCheck[],
  grammarChecks: readonly ContentEditorFormatCheck[],
): ContentEditorFormatCheck[] {
  return [...checks.filter((check) => !isGrammarFormatCheck(check)), ...grammarChecks];
}
