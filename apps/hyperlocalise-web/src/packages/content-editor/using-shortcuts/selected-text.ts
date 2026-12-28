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
/** Text the translator has selected on the page or inside a text field. */
export function readSelectedText(): string {
  const active = document.activeElement;
  if (
    (active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement) &&
    active.selectionStart !== null &&
    active.selectionEnd !== null
  ) {
    return active.value.slice(active.selectionStart, active.selectionEnd).trim();
  }
  return window.getSelection()?.toString().trim() ?? "";
}
