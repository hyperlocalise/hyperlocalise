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
import { canonicalizeLocale, COMMON_LOCALES } from "@/lib/i18n/locales";

/** The locales to pick from for an entry: the common ones and those the memory already has. */
export function memoryLocaleOptions(
  locales: readonly (string | null | undefined)[] = [],
): string[] {
  const merged = new Set<string>(COMMON_LOCALES);
  for (const locale of locales) {
    const trimmed = locale?.trim();
    if (trimmed) merged.add(canonicalizeLocale(trimmed) ?? trimmed);
  }
  return [...merged].toSorted((left, right) =>
    left.localeCompare(right, undefined, { sensitivity: "base" }),
  );
}
