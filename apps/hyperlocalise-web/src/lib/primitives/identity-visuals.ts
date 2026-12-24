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

const IDENTITY_TINTS = [
  "bg-category-1-muted text-category-1",
  "bg-category-2-muted text-category-2",
  "bg-category-3-muted text-category-3",
  "bg-category-4-muted text-category-4",
  "bg-category-5-muted text-category-5",
  "bg-category-6-muted text-category-6",
  "bg-category-7-muted text-category-7",
  "bg-category-8-muted text-category-8",
] as const;

/** Stable for a given ID so a person or team keeps the same tint across views. */
export function identityTintClass(identity: string) {
  let hash = 2166136261;
  for (const character of identity.trim().toLowerCase()) {
    hash = Math.imul(hash ^ (character.codePointAt(0) ?? 0), 16777619) >>> 0;
  }

  return IDENTITY_TINTS[hash % IDENTITY_TINTS.length];
}

const NAME_SUFFIX = /^(?:jr|sr|ii|iii|iv|phd|md)$/i;

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** The first letter or digit as people see it, with its accents. An emoji is neither. */
function initialOf(word: string) {
  for (const { segment } of graphemes.segment(word)) {
    if (/^[\p{L}\p{N}]/u.test(segment)) return segment.toLocaleUpperCase();
  }
  return "";
}

/** The initials of the first and last word of a name or email address: "MC" for Mina Chen. */
export function identityInitials(value: string) {
  const label = value.trim().split("@")[0] ?? "";
  const words = label.split(/[\s._]+/).filter((word) => initialOf(word));
  // A double surname is one word, but "mina-chen" in an email address is two.
  const parts = words.length === 1 ? words[0]!.split("-").filter((word) => initialOf(word)) : words;
  const names = parts.filter(
    (word, index) => index === 0 || !NAME_SUFFIX.test(word.replace(/\W/g, "")),
  );
  const [first, last] = [names[0], names.length > 1 ? names.at(-1) : undefined];
  return first ? initialOf(first) + (last ? initialOf(last) : "") : "?";
}
