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

/**
 * Matches a string key wherever it shows. A key is split into two elements so that it can be cut
 * in the middle, and a plain text query only sees one of them.
 */
export function segmentKeyText(segmentKey: string) {
  return (_content: string, element: Element | null) =>
    element?.textContent === segmentKey &&
    Array.from(element.children).every((child) => child.textContent !== segmentKey);
}
