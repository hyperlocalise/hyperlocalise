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
import { useCallback, useRef } from "react";

import type { ContentEditorSegmentIntelligence } from "@/packages/strings/describing-strings/string-types";
import { hasInternalMarkup } from "@/packages/strings/showing-messages/internal-markup";
import type { ContentEditorMessageToken } from "@/packages/strings/showing-messages/message-format";

import {
  buildVocabulary,
  collectProjectWords,
  type ProjectWord,
} from "./completing-words/suggest-words";

/**
 * Where a text box gets the words it offers. Both are called while typing, and read only what the
 * editor has already loaded.
 */
export type WordCompletionSource = {
  targetLocale: string;
  /** The string's glossary terms, memory matches and AI suggestion. */
  getIntelligence: () => ContentEditorSegmentIntelligence | null;
  /** Saved translations of other strings into the same language. */
  getOtherTranslations: () => readonly string[];
};

/** The newest translations are plenty. Going through more could be felt while typing. */
export const MAX_WORD_TRANSLATIONS = 2_000;

/**
 * The words a text box can offer right now, for its editor to ask on every typed character. The
 * string's own matches can arrive while people type, so they are read each time. The words of the
 * other translations are many, and collected again only when there are more translations.
 */
export function useWordVocabulary(
  source: WordCompletionSource | undefined,
  sourceTokens: readonly ContentEditorMessageToken[],
) {
  const latest = useRef({ source, sourceTokens });
  latest.current = { source, sourceTokens };
  const collected = useRef<{ source: WordCompletionSource; count: number; words: ProjectWord[] }>(
    undefined,
  );

  return useCallback(() => {
    const { source: current, sourceTokens: tokens } = latest.current;
    if (!current) return null;
    const translations = current.getOtherTranslations();
    if (collected.current?.source !== current || collected.current.count !== translations.length) {
      collected.current = {
        source: current,
        count: translations.length,
        words: collectProjectWords(
          translations.slice(-MAX_WORD_TRANSLATIONS),
          current.targetLocale,
        ),
      };
    }
    return buildVocabulary({
      targetLocale: current.targetLocale,
      intelligence: current.getIntelligence(),
      // A plural message is a whole sentence, and an internal marker is nothing people type.
      placeholders: tokens
        .filter((token) => token.kind !== "icu" && !hasInternalMarkup(token.literal))
        .map((token) => token.literal),
      projectWords: collected.current.words,
    });
  }, []);
}
