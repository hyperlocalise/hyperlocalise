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
 * The website that people typed, with or without `https://`, or null when it isn't one. Only the
 * shape is checked here. The server decides which addresses it may open.
 */
export function parseSiteUrl(text: string): string | null {
  const typed = text.trim();
  if (!typed || /\s/.test(typed)) return null;
  const withProtocol = /^[a-z][a-z\d+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`;
  if (!URL.canParse(withProtocol)) return null;
  const url = new URL(withProtocol);
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  const lastPart = url.hostname.split(".").at(-1) ?? "";
  // A public name has a dot and doesn't end in a number, as an IP address does.
  if (!url.hostname.includes(".") || !/^[a-z]/i.test(lastPart)) return null;
  return url.href;
}

/** The path of a page, which is enough where the site is named already. */
export function pagePath(url: string) {
  if (!URL.canParse(url)) return url;
  const { pathname, search } = new URL(url);
  try {
    return decodeURI(pathname) + search;
  } catch {
    return pathname + search;
  }
}
