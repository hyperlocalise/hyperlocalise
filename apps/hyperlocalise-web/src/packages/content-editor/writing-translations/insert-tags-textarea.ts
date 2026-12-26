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
import type { KeyboardEvent } from "react";

import {
  insertablePieces,
  missingTags,
  nextInsertion,
  tagRanges,
  type InsertedPieces,
  type SourcePieceOptions,
} from "./inserting-tags/source-pieces";
import { tagCommandOf } from "./inserting-tags/tag-command-key";
import { replaceBoxText } from "./replace-box-text";

/** What the last presses inserted in each box. */
const insertedInBoxes = new WeakMap<HTMLTextAreaElement, InsertedPieces>();

/**
 * Inserts what the translation lacks from the source, or removes its tags, in a plain text box, for
 * its `onKeyDown`. Returns whether the key was one of these shortcuts.
 */
export function insertTagsOnKey(
  event: KeyboardEvent<HTMLTextAreaElement>,
  { sourceText, ...options }: SourcePieceOptions & { sourceText: string },
): boolean {
  const command = tagCommandOf(event.nativeEvent);
  if (!command) return false;
  // Also with nothing to insert: on a Mac, the key would type a character.
  event.preventDefault();
  const box = event.currentTarget;
  if (box.readOnly || box.disabled) return true;

  const { value, selectionStart, selectionEnd } = box;
  const source = insertablePieces(sourceText, options);
  const change = (start: number, end: number, text: string, cursor = start + text.length) => {
    replaceBoxText(box, start, end, text);
    box.setSelectionRange(cursor, cursor);
  };

  if (command === "insertAllTags") {
    const missing = missingTags(source, value, options).map((piece) => piece.text);
    if (missing.length > 0) change(selectionEnd, selectionEnd, missing.join(""));
    return true;
  }

  if (command === "removeAllTags") {
    const ranges = tagRanges(value, options);
    if (ranges.length === 0) return true;
    const keep = (from: number, to: number) =>
      Array.from({ length: to - from }, (_, index) => from + index)
        .filter((at) => !ranges.some(({ start, end }) => start <= at && at < end))
        .map((at) => value[at])
        .join("");
    change(0, value.length, keep(0, value.length), keep(0, selectionEnd).length);
    return true;
  }

  const next = nextInsertion({
    sourceText,
    source,
    targetText: value,
    hasSelection: selectionStart !== selectionEnd,
    options,
    previous: insertedInBoxes.get(box) ?? null,
  });
  if (!next) return true;
  insertedInBoxes.set(box, next.inserted);
  const { before, after } = next.insertion;
  const selected = after ? value.slice(selectionStart, selectionEnd) : "";
  change(selectionStart, selectionEnd, before + selected + after);
  return true;
}
