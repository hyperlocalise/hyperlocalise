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
 * The languages a dialog offers: the project's targets, then any saved language that is no
 * longer one, so it can still be unchecked instead of being sent back on every save.
 */
export function languageChoices(targetLocales: string[], savedLocales: string[]): string[] {
  return [...new Set([...targetLocales, ...savedLocales])];
}
