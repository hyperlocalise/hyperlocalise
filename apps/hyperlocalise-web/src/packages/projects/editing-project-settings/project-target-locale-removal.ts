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
 * Target locales that the next value drops from the saved value, in their saved order. Removing a
 * locale hides its progress, but its translations are kept and return if the locale is added back.
 */
export function removedTargetLocales(saved: readonly string[], next: readonly string[]): string[] {
  const kept = new Set(next);
  return saved.filter((locale) => !kept.has(locale));
}
