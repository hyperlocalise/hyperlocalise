"use client";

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
/** The path of a file kept in a project of this app, or null for a file from anywhere else. */
export function projectAssetPath(src: string | null, origin: string): string | null {
  if (!src || !URL.canParse(src, origin)) return null;
  const url = new URL(src, origin);
  return url.origin === origin &&
    /^\/api\/orgs\/[^/]+\/projects\/[^/]+\/assets\/[^/]+$/.test(url.pathname)
    ? url.pathname
    : null;
}
