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
/** A preview is a glance: more rows than this and people may as well open the page. */
export const PREVIEW_ROW_LIMIT = 6;

/** Moving back and forth over the icons doesn't load the same rows again. */
export const PREVIEW_STALE_TIME_MS = 30_000;
