"use client";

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
import { useEffect, useMemo, useState } from "react";

import type { ContentEditorTranslationMemoryMatch } from "@/packages/strings/describing-strings/string-types";

import { memoryMatchesThatDiffer, type MemoryComparedTranslation } from "./memory-difference";

/** How long nobody has typed before a translation is compared: a half-typed one always differs. */
export const MEMORY_DIFFERENCE_DELAY_MS = 1_000;

/** The text once nobody has changed it for a while. The first text of a string counts at once. */
function useSettledText(text: string, scope: string) {
  const [settled, setSettled] = useState({ scope, text });
  if (settled.scope !== scope) setSettled({ scope, text });
  useEffect(() => {
    const timeout = setTimeout(
      () =>
        setSettled((current) =>
          current.scope === scope && current.text === text ? current : { scope, text },
        ),
      MEMORY_DIFFERENCE_DELAY_MS,
    );
    return () => clearTimeout(timeout);
  }, [scope, text]);
  return settled.scope === scope ? settled.text : text;
}

/**
 * The ids of the exact memory matches that say something else than the open string's translation.
 * They appear once the person stops typing, and go away as soon as the text agrees with a match.
 */
export function useMemoryDifference({
  matches,
  translation,
  scope,
}: {
  matches: readonly ContentEditorTranslationMemoryMatch[] | undefined;
  /** Left out where there is nothing to compare, such as an image. */
  translation: MemoryComparedTranslation | undefined;
  /** Names the string and its language. */
  scope: string;
}): ReadonlySet<string> {
  const {
    text = "",
    sourceText = "",
    targetLocale = "",
    messageFormat,
    isPluralForm,
  } = translation ?? {};
  const settledText = useSettledText(text, scope);
  return useMemo(() => {
    const compared = { sourceText, targetLocale, messageFormat, isPluralForm };
    const now = memoryMatchesThatDiffer(matches, { ...compared, text });
    const settled =
      now.length > 0 && settledText !== text
        ? memoryMatchesThatDiffer(matches, { ...compared, text: settledText })
        : now;
    return new Set(settled.length > 0 ? now.map((match) => match.id) : []);
  }, [isPluralForm, matches, messageFormat, settledText, sourceText, targetLocale, text]);
}
