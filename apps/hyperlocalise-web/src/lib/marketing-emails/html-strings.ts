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
 * Whether two emails have the same strings in the same places. String keys are positions, so with one
 * block more, the keys of all that follow mean other strings.
 */
export function hasSameStrings(
  left: Record<string, string>,
  right: Record<string, string>,
): boolean {
  return Object.keys(left).join("\n") === Object.keys(right).join("\n");
}

// oxlint-disable-next-line no-control-regex
const INLINE_TAG_PLACEHOLDER = /\x1eHLHTPH_[0-9A-F]{12}_(\d+)\x1f/g;

/** A copy's link often leads to another address. The string gets the source's tags, in its own order. */
export function withSourceTags(source: string, text: string): string {
  const tags = new Map(
    [...source.matchAll(INLINE_TAG_PLACEHOLDER)].map(([tag, index]) => [index, tag]),
  );
  return text.replace(INLINE_TAG_PLACEHOLDER, (tag, index: string) => tags.get(index) ?? tag);
}
