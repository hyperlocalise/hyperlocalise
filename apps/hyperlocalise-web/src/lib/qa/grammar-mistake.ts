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
/**
 * What the AI grammar check finds, without the model call, so that the editor can read it too.
 */

export type GrammarMistake = {
  /** "spelling" is a wrong character in Chinese or Japanese. Without it, a grammar mistake. */
  kind?: "spelling";
  /** The wrong words, as they are in the translation. */
  text: string;
  spanStart: number;
  spanEnd: number;
  /** What the wrong words should be. */
  suggestion: string;
  /** One English sentence that names the rule. */
  explanation: string;
};

/**
 * The languages whose spelling the grammar check reads, in the same call. Hunspell has no dictionary
 * for them, because they have no spaces to find the words by.
 */
const AI_SPELLING_LANGUAGES = new Set(["zh", "yue", "ja"]);

export function aiChecksSpelling(locale: string) {
  return AI_SPELLING_LANGUAGES.has(locale.toLowerCase().split(/[-_]/u)[0]!);
}

/** What the finding says. The editor and the QA page read the fix from the end. */
export function grammarMistakeMessage(mistake: GrammarMistake) {
  return `${mistake.explanation} Suggestion: ${mistake.suggestion}`;
}
