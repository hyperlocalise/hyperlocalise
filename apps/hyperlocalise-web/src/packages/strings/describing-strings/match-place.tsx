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
import { FormattedMessage } from "react-intl";

import { SearchMatch, useSearchMatcher } from "@/components/ui/search-match";
import { searchExcerpt } from "@/components/ui/search-match-ranges";
import { Text } from "@/components/ui/typography";

import { matchPlaceMessages as messages } from "./match-place.messages";

/** Texts of a string, or of a query about one, that the search reads too but the row doesn't show. */
export type HiddenStringTexts = {
  translation?: string;
  context?: string;
  description?: string;
  path?: string;
};

const PLACES = ["translation", "context", "description", "path"] as const;

/**
 * Where a search found a row, when none of the texts that the row shows has the words: "In
 * context", and that text from shortly before them. Undefined when a shown text has them, so it can
 * take the place of something else.
 */
export function useMatchPlace(
  shown: readonly string[],
  /** Called only while something is searched. */
  readHidden: () => HiddenStringTexts,
): { place: keyof HiddenStringTexts; excerpt: string } | undefined {
  const matcher = useSearchMatcher();
  if (!matcher || shown.some((text) => matcher(text).length > 0)) return undefined;
  const hidden = readHidden();
  for (const place of PLACES) {
    const text = hidden[place]?.trim().replace(/\s+/g, " ");
    const matches = text ? matcher(text) : [];
    if (text && matches.length > 0) return { place, excerpt: searchExcerpt(text, matches) };
  }
  return undefined;
}

export function MatchPlace({ place, excerpt }: NonNullable<ReturnType<typeof useMatchPlace>>) {
  return (
    <Text
      size="xsmall"
      font="sans"
      tone="subtle"
      lineClamp={1}
      dir="auto"
      lang=""
      data-slot="match-place"
    >
      <FormattedMessage {...messages[place]} />{" "}
      <Text tagName="span" size="inherit" tone="content">
        <SearchMatch text={excerpt} />
      </Text>
    </Text>
  );
}

/** `MatchPlace` for a list that draws its rows without a component of their own. */
export function StringMatchPlace({
  shown,
  hidden,
}: {
  shown: readonly string[];
  hidden: HiddenStringTexts;
}) {
  const found = useMatchPlace(shown, () => hidden);
  return found ? <MatchPlace {...found} /> : null;
}
