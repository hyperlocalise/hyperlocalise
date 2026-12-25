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
import { canonicalizeLocale } from "@/lib/i18n/locales";

/** The locale that people typed as a code, or null when it is not a code or is in `known`. */
export function typedLocale(query: string, known: readonly string[]): string | null {
  // Any word up to eight letters is a well-formed code, so "french" would be one too.
  const locale = /^[a-z]{2,3}(-|$)/i.test(query) ? canonicalizeLocale(query) : null;
  return locale && !known.some((code) => canonicalizeLocale(code) === locale) ? locale : null;
}
