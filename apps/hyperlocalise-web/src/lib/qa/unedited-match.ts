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
  foldTranslationSourceText,
  normalizeTranslationMemorySourceText,
} from "@/lib/translation/normalizeTranslationMemorySourceText";
import type { ContentEditorTranslationMemoryMatch } from "@/packages/strings/describing-strings/string-types";
import { formatInternalMarkupForDisplay } from "@/packages/strings/showing-messages/internal-markup";

/** The id of the check's row, live and from a scan. */
export const UNEDITED_MATCH_CHECK_ID = "qa-unedited-match";

const MAX_SHOWN_SOURCE_LENGTH = 80;

/** Text that looks the same is the same: line ends, outer spaces and how accents are stored. */
const comparable = (text: string) => text.replace(/\r\n?/g, "\n").trim().normalize("NFC");

/** The translation that memory matches are compared with. */
export type UneditedMatchTranslation = {
  text: string;
  /** AI wrote the text from this source, so it is not a match that was left as it was. */
  isMachineText?: boolean;
  /**
   * The string is one form of a plural that is stored as a key per form. Other forms often have
   * the same translation, as they should.
   */
  isPluralForm?: boolean;
};

export function canBeUneditedMatch(translation: UneditedMatchTranslation) {
  return !translation.isMachineText && !translation.isPluralForm && /\p{L}/u.test(translation.text);
}

/** Sources that differ only in case or spacing can share a translation. */
export function hasOtherSource(sourceText: string, entrySourceText: string) {
  return foldTranslationSourceText(sourceText) !== foldTranslationSourceText(entrySourceText);
}

/**
 * The best close match whose translation the string has word for word, though its source says
 * something else. None when an exact match has the same translation: then the text is right.
 *
 * It compares the entry's own translation. A match with the string's numbers or tags swapped in is
 * already changed, so it is not found, but one with the old numbers left in is.
 */
export function findUneditedMatch<T extends ContentEditorTranslationMemoryMatch>(
  matches: readonly T[] | undefined,
  sourceText: string,
  translation: UneditedMatchTranslation,
): T | null {
  if (!matches?.length || !canBeUneditedMatch(translation)) return null;
  const text = comparable(translation.text);
  const same = matches.filter(
    (match) =>
      !match.needsReview &&
      match.matchLocale === undefined &&
      comparable(match.originalTargetText ?? match.targetText) === text,
  );
  if (same.some((match) => !hasOtherSource(sourceText, match.sourceText))) return null;
  return same.reduce<T | null>(
    (best, match) => (best && best.matchPercent >= match.matchPercent ? best : match),
    null,
  );
}

/** Says which match it is. A scan and the editor word it alike, so a finding stays the same one. */
export function uneditedMatchMessage(match: { sourceText: string; matchPercent: number }) {
  const source = Array.from(
    normalizeTranslationMemorySourceText(formatInternalMarkupForDisplay(match.sourceText)),
  );
  const shown =
    source.length > MAX_SHOWN_SOURCE_LENGTH
      ? `${source
          .slice(0, MAX_SHOWN_SOURCE_LENGTH - 1)
          .join("")
          .trimEnd()}…`
      : source.join("");
  return `Same as the translation of a close memory match, “${shown}” (${match.matchPercent}%). Check whether it needs a change.`;
}
