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

/** An inline tag's placeholder (`\x1eHL…PH_…\x1f`), which a file writer turns back into markup. */
// oxlint-disable-next-line no-control-regex
export const INLINE_TAG_PLACEHOLDER = /\x1eHL[A-Z]+PH_[A-Z0-9_]+_\d+\x1f/g;

function placeholderCounts(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const [token] of text.matchAll(INLINE_TAG_PLACEHOLDER)) {
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  return counts;
}

/**
 * Whether `target` carries exactly the inline-tag placeholders (`\x1eHL…PH_…\x1f`) of `source`,
 * each as often. File renderers fall back to the source text when they do not, so a translation
 * that fails this would never reach the downloaded file.
 */
export function inlineTagsMatch(source: string, target: string): boolean {
  const hasSource = source.includes("\x1eHL");
  const hasTarget = target.includes("\x1eHL");
  if (!hasSource && !hasTarget) {
    return true;
  }
  const expected = placeholderCounts(source);
  const actual = placeholderCounts(target);
  if (expected.size !== actual.size) {
    return false;
  }
  for (const [token, count] of expected) {
    if (actual.get(token) !== count) {
      return false;
    }
  }
  return true;
}
