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
/** A project's staging pages for live previews, as go-svc accepts them (`live-preview.go`). */

export const MAX_LIVE_PREVIEW_SITES = 10;
const MAX_SITE_LENGTH = 2_048;
/** Where the target language goes in an address. */
const LOCALE_PLACEHOLDER = "{locale}";
/** A host as `URL` gives it, so an internationalised one is already punycode. */
const ALLOWED_HOST = /^([a-z0-9]([a-z0-9.-]*[a-z0-9])?|\[[0-9a-f:]+\])$/;

export function livePreviewNamesLocale(site: string) {
  return site.includes(LOCALE_PLACEHOLDER);
}

/** The page to open for a language, or `null` when the address is not one a browser can open. */
export function livePreviewUrl(site: string, locale: string): URL | null {
  try {
    const url = new URL(site.replaceAll(LOCALE_PLACEHOLDER, encodeURIComponent(locale)));
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

function isAllowedSite(site: string) {
  const url = livePreviewUrl(site, "en");
  if (!url || site.length > MAX_SITE_LENGTH || url.username || url.password) return false;
  if (!ALLOWED_HOST.test(url.hostname)) return false;
  // The language may not choose the website, only a page on it.
  if (url.origin !== livePreviewUrl(site, "fr")?.origin) return false;
  return url.protocol === "https:" || /^(localhost|127(\.\d+){3}|\[::1\])$/.test(url.hostname);
}

/** Reads a text with one address per line. */
export function readLivePreviewSites(text: string) {
  const sites: string[] = [];
  const invalidLines: number[] = [];
  for (const [index, line] of text.split("\n").entries()) {
    const site = line.trim();
    if (!site || sites.includes(site)) continue;
    if (!isAllowedSite(site)) invalidLines.push(index + 1);
    sites.push(site);
  }
  return { sites, invalidLines, tooMany: sites.length > MAX_LIVE_PREVIEW_SITES };
}
