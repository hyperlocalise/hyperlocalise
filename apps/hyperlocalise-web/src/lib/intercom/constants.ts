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

/** WorkOS Pipes provider slug for Intercom. */
export const INTERCOM_PIPES_SLUG = "intercom" as const;

/** Allowlisted Intercom regional REST endpoint keys. */
export const INTERCOM_REST_ENDPOINTS = ["us", "eu", "au"] as const;

export type IntercomRestEndpoint = (typeof INTERCOM_REST_ENDPOINTS)[number];

/**
 * REST API version required for Article `body_markdown`.
 * intercom-client 7.0.3 defaults to 2.14 and has no typed 2.16 option.
 * @see https://developers.intercom.com/docs/references/rest-api/api.intercom.io/articles/article
 */
export const INTERCOM_API_VERSION = "2.16";

/**
 * The only API version that can keep a draft next to a published article. In the numbered versions, a
 * draft takes the place of the published text.
 * @see https://developers.intercom.com/docs/references/preview/rest-api/api.intercom.io/articles/stagearticledraft
 */
export const INTERCOM_DRAFTS_API_VERSION = "Preview";

const INTERCOM_REST_ENDPOINT_BASE_URLS: Record<IntercomRestEndpoint, string> = {
  us: "https://api.intercom.io",
  eu: "https://api.eu.intercom.io",
  au: "https://api.au.intercom.io",
};

export function isIntercomRestEndpoint(value: string): value is IntercomRestEndpoint {
  return (INTERCOM_REST_ENDPOINTS as readonly string[]).includes(value);
}

export function resolveIntercomRestBaseUrl(restEndpoint: IntercomRestEndpoint): string {
  return INTERCOM_REST_ENDPOINT_BASE_URLS[restEndpoint];
}

export function intercomRestEndpointLabel(restEndpoint: IntercomRestEndpoint): string {
  switch (restEndpoint) {
    case "us":
      return "US";
    case "eu":
      return "Europe";
    case "au":
      return "Australia";
  }
}
