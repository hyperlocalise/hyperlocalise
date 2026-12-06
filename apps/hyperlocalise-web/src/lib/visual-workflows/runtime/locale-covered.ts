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
 * Whether a locale is one of the listed ones. A language alone ("fr") also covers its regions
 * ("fr-CA"); a region never covers another region or the bare language.
 */
export function localeCovered(locale: string, listed: readonly string[]): boolean {
  const wanted = locale.toLowerCase();
  return listed.some((entry) => {
    const listedLocale = entry.trim().toLowerCase();
    return (
      listedLocale.length > 0 && (wanted === listedLocale || wanted.startsWith(`${listedLocale}-`))
    );
  });
}
