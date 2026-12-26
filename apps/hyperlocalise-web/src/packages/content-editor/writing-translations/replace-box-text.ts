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
/** Puts `text` in place of a part of the box, so that Undo takes it back and React hears of it. */
export function replaceBoxText(box: HTMLTextAreaElement, start: number, end: number, text: string) {
  box.setSelectionRange(start, end);
  const command = text ? "insertText" : "delete";
  if (box.ownerDocument.execCommand?.(command, false, text)) return;
  // Without the browser's own command there is no undo, but the text still changes.
  // The prototype's setter: React keeps its own on the box, and would see no change.
  const value = box.value.slice(0, start) + text + box.value.slice(end);
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(box, value);
  box.dispatchEvent(new Event("input", { bubbles: true }));
}
