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
const PAGE_ID = /([0-9a-f]{8})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{12})$/i;

/** An id as Notion writes it, with dashes and in lower case. Null for anything else. */
export function normalizeNotionId(value: string): string | null {
  const parts = PAGE_ID.exec(value.trim());
  return parts ? parts.slice(1).join("-").toLowerCase() : null;
}

/** The id at the end of the address of a page: `https://www.notion.so/Title-<32 digits>?pvs=4`. */
export function notionPageIdFromUrl(address: string): string | null {
  if (!URL.canParse(address)) return null;
  const url = new URL(address);
  if (!/(?:^|\.)notion\.(?:so|site|com)$/.test(url.hostname)) return null;
  return normalizeNotionId(url.pathname.replace(/\/+$/, ""));
}
