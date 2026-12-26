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
const SUBDOMAIN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const ZENDESK_HOST = /^([^./]+)\.zendesk\.com$/;

/**
 * Reads a subdomain as people type it: `acme`, `acme.zendesk.com` or a whole help center address.
 * Returns null for anything that does not name one label under zendesk.com, since requests carry
 * the connection's credentials to that host.
 */
export function parseZendeskSubdomain(input: string): string | null {
  const host = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/[/?#].*$/, "");
  const subdomain = ZENDESK_HOST.exec(host)?.[1] ?? host;
  return SUBDOMAIN.test(subdomain) ? subdomain : null;
}

export function zendeskBaseUrl(subdomain: string): string {
  if (!SUBDOMAIN.test(subdomain)) {
    throw new Error("zendesk_invalid_subdomain");
  }
  return `https://${subdomain}.zendesk.com`;
}
