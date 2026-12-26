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
import { createContext, useContext, type ReactNode } from "react";
import { useIntl } from "react-intl";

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
export function HiddenCharacterMarks({ text, locale }: { text: string; locale?: string }) {
  const intl = useIntl();
  const showSpaces = useShowSpaces();
  const ranges = hiddenCharacterRanges(text, { showSpaces, locale });
  if (ranges.length === 0) return text;

  const pieces: ReactNode[] = [];
  let cursor = 0;
  for (const { start, end, kind } of ranges) {
    if (cursor < start) pieces.push(text.slice(cursor, start));
    const char = text.slice(start, end);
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
  if (cursor < text.length) pieces.push(text.slice(cursor));
  // Two spaces in a row would otherwise be drawn as one, with both marks on it.
  return showSpaces ? (
    <Text tagName="span" size="inherit" tone="inherit" preserveWhitespace>
      {pieces}
    </Text>
  ) : (
    pieces
  );
}
