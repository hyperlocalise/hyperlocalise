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
import { createContext, Fragment, useContext, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { drawSearchMatches } from "@/components/ui/search-match";
import { clipRanges, type SearchRange } from "@/components/ui/search-match-ranges";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";

import { hiddenCharacterMessages } from "./hidden-characters.messages";
import { hiddenCharacterRanges } from "./hidden-characters";

/** Whether ordinary spaces and line breaks are marked, too: the choice in the editor's View menu. */
const ShowSpacesContext = createContext(false);

export const ShowSpacesProvider = ShowSpacesContext.Provider;

export function useShowSpaces() {
  return useContext(ShowSpacesContext);
}

/**
 * A text with its hidden characters marked, such as non-breaking spaces. The marks are drawn over
 * the text by `globals.css`: they move nothing, and copying the text leaves them out.
 */
export function HiddenCharacterMarks({
  text,
  locale,
  matches,
}: {
  text: string;
  locale?: string;
  /** What a search found in the text. */
  matches?: readonly SearchRange[];
}) {
  const intl = useIntl();
  const showSpaces = useShowSpaces();
  const ranges = hiddenCharacterRanges(text, { showSpaces, locale });
  const hasMatches = matches !== undefined && matches.length > 0;
  if (ranges.length === 0 && !hasMatches) return text;

  const plain = (from: number, to: number) =>
    hasMatches ? (
      <Fragment key={`text-${from}`}>
        {drawSearchMatches(text.slice(from, to), clipRanges(matches, from, to), (piece) =>
          text.slice(from + piece.start, from + piece.end),
        )}
      </Fragment>
    ) : (
      text.slice(from, to)
    );
  const pieces: ReactNode[] = [];
  let cursor = 0;
  for (const { start, end, kind } of ranges) {
    if (cursor < start) pieces.push(plain(cursor, start));
    const char = plain(start, end);
    pieces.push(
      kind === "space" || kind === "lineBreak" ? (
        <Text tagName="span" size="inherit" tone="inherit" key={start} data-hidden-character={kind}>
          {char}
        </Text>
      ) : (
        <Tooltip key={start}>
          <TooltipTrigger
            render={
              <Text tagName="span" size="inherit" tone="inherit" data-hidden-character={kind} />
            }
          >
            {char}
          </TooltipTrigger>
          <TooltipContent>{intl.formatMessage(hiddenCharacterMessages[kind])}</TooltipContent>
        </Tooltip>
      ),
    );
    cursor = end;
  }
  if (cursor < text.length) pieces.push(plain(cursor, text.length));
  // Two spaces in a row would otherwise be drawn as one, with both marks on it.
  return showSpaces ? (
    <Text tagName="span" size="inherit" tone="inherit" preserveWhitespace>
      {pieces}
    </Text>
  ) : (
    pieces
  );
}
