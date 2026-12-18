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
 * A save or approval the server refused because someone changed the translation after the
 * editor loaded it. The editor shows the newer text instead of keeping the stale one.
 */
export class ContentEditorStaleTranslationError extends Error {
  override readonly name = "ContentEditorStaleTranslationError";
}
