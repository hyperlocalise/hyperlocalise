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
/** On the text box while the list is open: `open`, or `picked` once an arrow key moved in it. */
export const OPEN_ATTRIBUTE = "data-word-completion";

/**
 * Whether the open list of words handles this key. For a wrapper that catches keys before the text
 * box does, such as a table cell that Tab, Enter and Escape leave.
 */
export function wordCompletionTakesKey(event: {
  key: string;
  shiftKey: boolean;
  target: EventTarget | null;
}) {
  const box = (event.target as Element | null)?.closest?.(`[${OPEN_ATTRIBUTE}]`);
  if (!box) return false;
  if (event.key === "Escape") return true;
  if (event.shiftKey) return false;
  return (
    event.key === "Tab" || (event.key === "Enter" && box.getAttribute(OPEN_ATTRIBUTE) === "picked")
  );
}
