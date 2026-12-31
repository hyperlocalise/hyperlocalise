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
import { useState } from "react";
import { FormattedMessage } from "react-intl";

import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Box } from "@/components/ui/layout/box";
import { ScrollArea } from "@/components/ui/scroll-area";
import { SearchMatch, useSearchMatches } from "@/components/ui/search-match";
import { searchExcerpt } from "@/components/ui/search-match-ranges";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { cutsText } from "@/lib/primitives/cuts-text";

import { rowContextNoteMessages as messages } from "./row-context-note.messages";

/**
 * A string's context note, under its source text in the grid. A long note is cut, and resting on it
 * shows the whole one. While a search finds words in it, the row shows it from there on. The Key details panel has it too, for touch screens and the keyboard.
 */
export function RowContextNote({ note, lineClamp }: { note: string; lineClamp: number }) {
  const [peeking, setPeeking] = useState(false);
  const matches = useSearchMatches(note);
  return (
    <HoverCard
      openDelay={400}
      open={peeking}
      onOpenChange={(open, { event }) =>
        setPeeking(open && event?.target instanceof Element && cutsText(event.target))
      }
    >
      <HoverCardTrigger
        render={
          <Text
            data-slot="context-note"
            size="xsmall"
            tone="subtle"
            dir="auto"
            lang=""
            breakBehavior="anywhere"
            lineClamp={lineClamp}
          />
        }
      >
        <VisuallyHidden>
          <FormattedMessage {...messages.label} />{" "}
        </VisuallyHidden>
        <SearchMatch text={matches.length > 0 ? searchExcerpt(note, matches) : note} />
      </HoverCardTrigger>
      <HoverCardContent width="lg" padding="0" align="start">
        <ScrollArea maxHeight="medium">
          <Box padding="2u">
            <Text size="small" dir="auto" lang="" breakBehavior="anywhere" preserveWhitespace>
              <SearchMatch text={note} ranges={matches} />
            </Text>
          </Box>
        </ScrollArea>
      </HoverCardContent>
    </HoverCard>
  );
}
