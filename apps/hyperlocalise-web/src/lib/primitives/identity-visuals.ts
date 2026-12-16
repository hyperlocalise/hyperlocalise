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

/** Up to two initials for names and email addresses. */
export function identityInitials(value: string) {
  const label = value.trim().split("@")[0] ?? "";
  const parts = label.split(/[\s._-]+/).filter(Boolean);

  if (parts.length === 0) {
    return "?";
  }

  return parts
    .slice(0, 2)
    .map((part) => Array.from(part)[0]?.toLocaleUpperCase() ?? "")
    .join("");
}
