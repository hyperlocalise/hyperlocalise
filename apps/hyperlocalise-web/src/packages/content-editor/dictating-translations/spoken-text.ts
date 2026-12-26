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
import type { ContentEditorGlossaryTerm } from "@/packages/strings/describing-strings/string-types";

const SENTENCE_END = /[.!?…。！？।؟][\s"'”’»)\]]*$/u;
/** A full stop at the end that is no ellipsis. */
const FULL_STOP = /(?<![.。।])[.。।]$/u;
const SENTENCE_BREAK = /[.!?…。！？।؟]/u;

/** Written without spaces between words. */
const UNSPACED_LANGUAGES = new Set(["ja", "zh", "yue", "th", "lo", "km", "my"]);

/** Nothing goes between these, or an opening tag, and the word after them. */
const OPENS = /(?:[\s([«“‘„¿¡/\-–—'’]|<[a-z][^<>/]*>)$/iu;
const CLOSES = /^(?:[\s.,;:!?…)\]»”’%،؛؟]|<\/)/u;

/**
 * What to put into a translation for what was heard. Speech models end every answer like a
 * sentence, and don't know the text around it.
 */
export function fitSpokenText({
  spoken,
  before,
  after,
  sourceText,
  locale,
}: {
  spoken: string;
  /** The translation's text on both sides of where it goes. */
  before: string;
  after: string;
  sourceText: string;
  locale: string;
}): string {
  let text = spoken.replace(/\s+/gu, " ").trim();
  const withoutFullStop = text.replace(FULL_STOP, "");
  if (
    !SENTENCE_BREAK.test(withoutFullStop) &&
    (after.trim() !== "" || !SENTENCE_END.test(sourceText.trim()))
  ) {
    text = withoutFullStop;
  }
  if (!text || UNSPACED_LANGUAGES.has(locale.toLowerCase().split(/[-_]/u)[0] ?? "")) return text;

  const start = before === "" || OPENS.test(before) || CLOSES.test(text) ? "" : " ";
  const end = after === "" || CLOSES.test(after) ? "" : " ";
  return `${start}${text}${end}`;
}

/** The server takes no more than this, and drops a longer phrase. */
const MAX_PHRASES = 100;

/** The string's glossary translations, which a speech model otherwise spells its own way. */
export function dictationPhrases(terms: readonly ContentEditorGlossaryTerm[]): string[] {
  const phrases = terms
    .filter((term) => !term.forbidden)
    .map((term) => term.target.trim())
    .filter(Boolean);
  return [...new Set(phrases)].slice(0, MAX_PHRASES);
}
