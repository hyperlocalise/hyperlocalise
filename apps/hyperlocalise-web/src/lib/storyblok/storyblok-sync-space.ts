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
 * Push must use the connection's current space for both language mapping and
 * Management API writes. Rows left from a previous space keep that space's
 * story ids; applying this space's `lang_code` values there overwrites the
 * wrong language fields.
 */
export function isCurrentStoryblokPushSpace(
  syncStateSpaceId: string,
  connectionSpaceId: string,
): boolean {
  return syncStateSpaceId === connectionSpaceId;
}
