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
 * The character limit that all of the strings have, or null when they differ or have none. A merged
 * row whose copies have a limit of their own shares none.
 */
export function sharedMaxLength(
  strings: readonly { maxLength?: number | null; otherCopiesMaxLength?: number | null }[],
): number | null {
  const limit = strings[0]?.maxLength;
  if (!limit) return null;
  return strings.every(
    (string) => string.maxLength === limit && (string.otherCopiesMaxLength ?? limit) === limit,
  )
    ? limit
    : null;
}
