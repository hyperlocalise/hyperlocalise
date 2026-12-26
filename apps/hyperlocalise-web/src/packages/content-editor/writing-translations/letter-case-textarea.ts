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
  nextLetterCase,
  offsetAfterEdits,
  type LetterCaseOptions,
  type LetterCaseRun,
} from "./changing-case/letter-case";
import { isLetterCaseKey } from "./changing-case/letter-case-key";

type LastPress = { value: string; from: number; to: number; run: LetterCaseRun };

/** Each box's last press. The next one goes on from it when nothing changed in between. */
const lastPresses = new WeakMap<HTMLTextAreaElement, LastPress>();

/** Puts `text` in place of a part of the box, so that Undo takes it back and React hears of it. */
function replaceText(box: HTMLTextAreaElement, start: number, end: number, text: string) {
  box.setSelectionRange(start, end);
  if (box.ownerDocument.execCommand?.("insertText", false, text)) return;
  // Without the browser's own command there is no undo, but the text still changes.
  // The prototype's setter: React keeps its own on the box, and would see no change.
  const value = box.value.slice(0, start) + text + box.value.slice(end);
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(box, value);
  box.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * Switches the letter case in a plain text box, for its `onKeyDown`. Returns whether the key was
 * the shortcut.
 */
export function switchLetterCaseOnKey(
  event: KeyboardEvent<HTMLTextAreaElement>,
  options: LetterCaseOptions,
): boolean {
  if (!isLetterCaseKey(event.nativeEvent)) return false;
  // Also without a letter to change: in a browser, Shift+F3 would open its search.
  event.preventDefault();
  const box = event.currentTarget;
  if (box.readOnly || box.disabled) return true;

  const { value, selectionStart: from, selectionEnd: to, selectionDirection } = box;
  const last = lastPresses.get(box);
  const goesOn = last && last.value === value && last.from === from && last.to === to;
  const next = nextLetterCase(value, from, to, options, goesOn ? last.run : null);
  if (!next) return true;

  const { edits, run } = next;
  const first = edits[0]!.start;
  const end = edits.at(-1)!.end;
  let text = "";
  let copied = first;
  for (const edit of edits) {
    text += value.slice(copied, edit.start) + edit.text;
    copied = edit.end;
  }
  replaceText(box, first, end, text);

  const after = {
    from: offsetAfterEdits(edits, from),
    to: offsetAfterEdits(edits, to),
  };
  box.setSelectionRange(after.from, after.to, selectionDirection);
  lastPresses.set(box, { value: box.value, ...after, run });
  return true;
}
