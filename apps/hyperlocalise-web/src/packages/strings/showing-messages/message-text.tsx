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
import { Fragment, useMemo, type ReactNode } from "react";

import { MessageChip } from "@/components/ui/message-chip";
import { SearchMatch, useSearchMatcher } from "@/components/ui/search-match";
import { clipRanges, type SearchRange } from "@/components/ui/search-match-ranges";
import { Text } from "@/components/ui/typography";

import {
  messageChips,
  splitMessage,
  unmatchedChips,
  type MessageTextChip,
  type MessageChipOptions,
  type MessageChips,
} from "./message-chips";

export interface MessageTextProps extends MessageChipOptions {
  text: string;
  /**
   * The source this text translates. A tag or placeholder the source doesn't have turns red. Pass
   * it only for a whole text, not for a part of one.
   */
  source?: string;
  /**
   * The translations of this text. A tag or placeholder that every one of them lacks turns red.
   * Leave them out while there is no translation yet.
   */
  translations?: readonly string[];
  /**
   * For a chip that needs another look: `hidden` leaves it out, `text` draws it as text, to mark
   * words in it, and `problem` turns it red, such as a tag that a check names.
   */
  drawChip?: (chip: MessageTextChip) => "hidden" | "text" | "problem" | undefined;
  /**
   * Draws the text between the chips, to mark words in it. `matches` is what the search around this
   * found in that piece, for `HiddenCharacterMarks`.
   */
  renderText?: (text: string, key: string, matches: readonly SearchRange[]) => ReactNode;
}

/**
 * A source text or a translation, with its placeholders and tags as chips. Use it wherever such
 * text is shown, so people recognise what they must not translate.
 */
export function MessageText({
  text,
  source,
  translations,
  drawChip,
  renderText,
  messageFormat,
  placeholderPatterns,
}: MessageTextProps) {
  const options = useMemo(
    () => ({ messageFormat, placeholderPatterns }),
    [messageFormat, placeholderPatterns],
  );
  const message = useMemo(() => messageChips(text, options), [text, options]);
  const unmatched = useMemo(
    () => unmatchedIn(message, source === undefined ? translations : [source], options),
    [message, source, translations, options],
  );
  // Found in the whole text, because a match can start before a placeholder and end after it.
  const matcher = useSearchMatcher();
  const found = matcher?.(message.text) ?? [];
  const plain = (piece: string, key: string, matches: readonly SearchRange[]) => (
    <Fragment key={key}>
      {renderText ? renderText(piece, key, matches) : <SearchMatch text={piece} ranges={matches} />}
    </Fragment>
  );
  let position = 0;
  const pieces = splitMessage(message.text, message.chips).map(({ key, text: piece, chip }) => {
    const start = position;
    // A chip can have a shorter label than the text it stands for.
    position = chip ? chip.end : start + piece.length;
    const matches = clipRanges(found, start, position);
    if (!chip) {
      return plain(piece, key, matches);
    }
    const look = drawChip?.(chip);
    if (look === "hidden") {
      return null;
    }
    if (look === "text") {
      return plain(piece, key, matcher?.(piece) ?? []);
    }
    return (
      <MessageChip
        key={key}
        kind={chip.kind}
        hint={chip.markup ? chip.literal : undefined}
        isSearchMatch={matches.length > 0}
        problem={
          unmatched.has(chip)
            ? source === undefined
              ? "missingFromTranslation"
              : "notInSource"
            : look === "problem"
              ? "named"
              : undefined
        }
      >
        {chip.label}
      </MessageChip>
    );
  });
  if (message.chips.length === 0) {
    return pieces;
  }
  // One element, so a button or another flex parent doesn't pull the text and its chips apart.
  return (
    <Text tagName="span" size="inherit" tone="inherit">
      {pieces}
    </Text>
  );
}

/** The chips that none of the other texts have. An empty text says nothing about them. */
function unmatchedIn(
  message: MessageChips,
  others: readonly string[] | undefined,
  options: MessageChipOptions,
): Set<MessageTextChip> {
  const written = message.chips.length > 0 ? (others ?? []).filter((other) => other.trim()) : [];
  if (written.length === 0 || written.length < (others ?? []).length) {
    return new Set();
  }
  const perText = written.map((other) => unmatchedChips(message, messageChips(other, options)));
  return new Set(message.chips.filter((chip) => perText.every((chips) => chips.has(chip))));
}
