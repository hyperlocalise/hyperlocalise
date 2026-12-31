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

import type { IntegrationCategory } from "@/lib/integrations/integration-catalog.types";

/** WorkOS Pipes slugs Hyperlocalise exposes through the org pipes API. */
export const PIPES_PROVIDER_SLUGS = [
  "ahrefs",
  "atlassian",
  "bitbucket",
  "braze",
  "customer-io",
  "gitlab",
  "google-drive",
  "google-search-console",
  "hubspot",
  "intercom",
  "iterable",
  "jira",
  "linear",
  "lokalise",
  "loops",
  "mailchimp",
  "notion",
  "phrase",
  "phrase-us",
  "resend",
  "sanity",
  "sendgrid",
  "similarweb",
  "smartling",
  "storyblok",
  "webflow",
] as const;

export type PipesProviderSlug = (typeof PIPES_PROVIDER_SLUGS)[number];

export const PIPES_PROVIDER_CATEGORIES = {
  ahrefs: "seo-tools",
  "google-search-console": "seo-tools",
  similarweb: "seo-tools",
  gitlab: "source-control",
  bitbucket: "source-control",
  braze: "customer-engagement",
  "customer-io": "customer-engagement",
  intercom: "customer-engagement",
  iterable: "customer-engagement",
  hubspot: "customer-engagement",
  loops: "customer-engagement",
  mailchimp: "customer-engagement",
  sendgrid: "customer-engagement",
  resend: "customer-engagement",
  webflow: "cms",
  storyblok: "cms",
  sanity: "cms",
  "google-drive": "guidelines",
  notion: "guidelines",
  atlassian: "collaboration",
  jira: "collaboration",
  linear: "collaboration",
  lokalise: "tms",
  phrase: "tms",
  "phrase-us": "tms",
  smartling: "tms",
} as const satisfies Record<PipesProviderSlug, IntegrationCategory>;

export function isPipesProviderSlug(value: string): value is PipesProviderSlug {
  return (PIPES_PROVIDER_SLUGS as readonly string[]).includes(value);
}

export function pipesProvidersForCategory(category: IntegrationCategory): PipesProviderSlug[] {
  return PIPES_PROVIDER_SLUGS.filter((slug) => PIPES_PROVIDER_CATEGORIES[slug] === category);
}
