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
import type { ContentEditorTranslationMemoryMatch } from "@/packages/strings/describing-strings/string-types";
import { mergePluralSuggestion } from "@/packages/strings/showing-messages/plural-forms";

/** The translation that memory matches are compared with. */
export type MemoryComparedTranslation = {
  text: string;
  sourceText: string;
  targetLocale: string;
  messageFormat?: string | null;
  /** The string is one form of a plural that is stored as a key per form. */
  isPluralForm?: boolean;
};

/** Text that looks the same is the same: line ends, outer spaces and how accents are stored. */
const comparable = (text: string) => text.replace(/\r\n?/g, "\n").trim().normalize("NFC");

/** An approved entry for exactly this source, in this language, from a memory without a penalty. */
function isTrustedExactMatch(match: ContentEditorTranslationMemoryMatch) {
  return (
    match.matchPercent >= 100 &&
    match.matchKind !== "fuzzy" &&
    !match.needsReview &&
    !match.matchPenalty &&
    match.matchLocale === undefined
  );
}

/**
 * The exact memory matches that say something else than the translation. None when the translation
 * is empty, or when it is what one of them says: a source can have several good translations.
 */
export function memoryMatchesThatDiffer<T extends ContentEditorTranslationMemoryMatch>(
  matches: readonly T[] | undefined,
  translation: MemoryComparedTranslation,
): T[] {
  if (!matches || !translation.text.trim()) return [];
  const { text, sourceText, messageFormat, targetLocale } = translation;
  // Forms such as `few` and `many` often share a source text, so only an entry for the same key says
  // anything about this one.
  const exact = matches.filter(
    (match) =>
      isTrustedExactMatch(match) && (!translation.isPluralForm || match.matchKind === "context"),
  );
  // What the translation would become with the suggestion used. An ICU plural keeps the forms that
  // the suggestion lacks, so using a match never leaves it marked as different.
  const afterUsing = (suggestion: string) =>
    comparable(mergePluralSuggestion(sourceText, messageFormat, text, suggestion, targetLocale));
  const current = exact.length > 0 ? afterUsing(text) : "";
  const differs = (match: T) => afterUsing(match.targetText) !== current;
  return exact.every(differs) ? exact : [];
}
