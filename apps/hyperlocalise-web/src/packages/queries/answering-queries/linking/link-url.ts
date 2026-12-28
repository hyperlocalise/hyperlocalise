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
export function isHttpOrHttpsUrl(url: string) {
  try {
    const protocol = new URL(url).protocol;
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

export function isExternalHttpUrl(url: string) {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    const parsed = new URL(url);
    return isHttpOrHttpsUrl(url) && parsed.origin !== window.location.origin;
  } catch {
    return false;
  }
}
