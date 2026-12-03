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

/** The languages a native job works on, from its input payload. Safe for client code. */
export function readJobTargetLocales(inputPayload: unknown): string[] {
  if (!inputPayload || typeof inputPayload !== "object" || Array.isArray(inputPayload)) return [];
  const locales = (inputPayload as Record<string, unknown>).targetLocales;
  return Array.isArray(locales)
    ? locales.filter((locale): locale is string => typeof locale === "string")
    : [];
}
