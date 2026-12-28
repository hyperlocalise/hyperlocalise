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
import { getLocaleFlagEmoji } from "./locales";

/** The country of a language's flag, such as "de": the name of its picture. Null without a flag. */
export function flagRegion(locale: string): string | null {
  const flag = getLocaleFlagEmoji(locale);
  if (!flag) return null;
  // A flag emoji is two letters, each moved to a place of its own in Unicode.
  return Array.from(flag)
    .map((letter) => String.fromCharCode(letter.codePointAt(0)! - 0x1f1e6 + 97))
    .join("");
}
