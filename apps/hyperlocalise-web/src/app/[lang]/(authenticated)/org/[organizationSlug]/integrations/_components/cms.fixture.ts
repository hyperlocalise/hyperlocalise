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

import type {
  SanityDatasetSummary,
  SanityDocumentTypeSummary,
  SanityLocaleCatalogEntry,
  SanityManageProject,
} from "@/lib/sanity/types";
import type { StoryblokConnectionSummary, StoryblokDiscoveryResult } from "@/lib/storyblok/types";
import type { WebflowConnectionSummary, WebflowDiscoveryResult } from "@/lib/webflow/types";
import type { ZendeskConnectionSummary, ZendeskHelpCenterDiscovery } from "@/lib/zendesk/types";

const VALIDATED_AT = "2026-06-01T09:00:00.000Z";

export const webflowConnectionFixture: WebflowConnectionSummary = {
  id: "5b0f1a52-6c1e-4c3c-9a53-0d8a3a0f1c01",
  organizationId: "5b0f1a52-6c1e-4c3c-9a53-0d8a3a0f1c00",
  displayName: "Acme marketing site",
  siteId: "site_acme",
  collectionIds: ["collection_blog"],
  pipesWorkosUserId: "user_acme",
  enabled: true,
  validationStatus: "valid",
  validationMessage: null,
  lastValidatedAt: VALIDATED_AT,
  maskedTokenSuffix: "…wxyz",
};

const webflowLocalesFixture = {
  primary: { id: "locale_en", cmsLocaleId: "cms_en", tag: "en", enabled: true },
  secondary: [{ id: "locale_fr", cmsLocaleId: "cms_fr", tag: "fr-FR", enabled: true }],
};

export const webflowDiscoveryFixture: WebflowDiscoveryResult = {
  sites: [
    { id: "site_acme", displayName: "Acme" },
    { id: "site_docs", displayName: "Acme Docs" },
  ],
  site: { id: "site_acme", displayName: "Acme", locales: webflowLocalesFixture },
  collections: [
    { id: "collection_blog", displayName: "Blog posts", slug: "blog" },
    { id: "collection_help", displayName: "Help articles", slug: "help" },
  ],
  locales: webflowLocalesFixture,
  scopes: { sitesRead: true, cmsRead: true, cmsWrite: true, componentsRead: true },
};

export const storyblokConnectionFixture: StoryblokConnectionSummary = {
  id: "5b0f1a52-6c1e-4c3c-9a53-0d8a3a0f1c02",
  organizationId: "5b0f1a52-6c1e-4c3c-9a53-0d8a3a0f1c00",
  displayName: "Acme space",
  spaceId: "101",
  region: "eu",
  folderSlugs: ["blog"],
  pipesWorkosUserId: "user_acme",
  enabled: true,
  validationStatus: "valid",
  validationMessage: null,
  lastValidatedAt: VALIDATED_AT,
  maskedTokenSuffix: "…wxyz",
};

export const storyblokDiscoveryFixture: StoryblokDiscoveryResult = {
  spaces: [
    { id: "101", name: "Acme space", region: "eu" },
    { id: "102", name: "Acme sandbox", region: "eu" },
  ],
  space: {
    id: "101",
    name: "Acme space",
    region: "eu",
    languages: [
      { code: "fr", name: "French" },
      { code: "de", name: "German" },
    ],
  },
  folders: [
    {
      id: "1",
      name: "Blog",
      slug: "blog",
      fullSlug: "blog",
      isFolder: true,
      updatedAt: VALIDATED_AT,
    },
    {
      id: "2",
      name: "News",
      slug: "news",
      fullSlug: "news",
      isFolder: true,
      updatedAt: VALIDATED_AT,
    },
  ],
  translationExportAvailable: true,
};

export const sanityProjectsFixture: SanityManageProject[] = [
  { id: "abc123", displayName: "Acme Studio" },
  { id: "def456", displayName: "Acme Docs" },
];

export const sanityDatasetsFixture: SanityDatasetSummary[] = [
  { name: "production" },
  { name: "staging" },
];

export const sanityTypeNamesFixture = ["locale", "page", "post"];

export const sanityDocumentTypesFixture: SanityDocumentTypeSummary[] = [
  { name: "page", title: "Page", i18nMode: "field", languages: ["en", "fr"] },
  { name: "post", title: "Post", i18nMode: "document", languages: ["en", "fr"] },
];

export const sanityLocalesFixture: SanityLocaleCatalogEntry[] = [
  { tag: "en", title: "English" },
  { tag: "fr", title: "French" },
];

export const zendeskConnectionFixture: ZendeskConnectionSummary = {
  id: "5b0f1a52-6c1e-4c3c-9a53-0d8a3a0f1c03",
  displayName: "Acme Help",
  subdomain: "acme",
  helpCenterSubdomain: "acme",
  clientId: "hyperlocalise",
  maskedSecretSuffix: "…wxyz",
  lastValidatedAt: VALIDATED_AT,
  createdAt: VALIDATED_AT,
  updatedAt: VALIDATED_AT,
};

export const zendeskBrandConnectionFixture: ZendeskConnectionSummary = {
  ...zendeskConnectionFixture,
  id: "5b0f1a52-6c1e-4c3c-9a53-0d8a3a0f1c04",
  displayName: "Acme Shop Help",
  helpCenterSubdomain: "acme-shop",
};

export const zendeskHelpCenterFixture: ZendeskHelpCenterDiscovery = {
  locales: ["en-us", "fr", "pt-br"],
  defaultLocale: "en-us",
  sections: [
    { id: "11", name: "Orders", categoryName: "Shopping" },
    { id: "12", name: "Refunds", categoryName: "Shopping" },
    { id: "21", name: "Sign-in", categoryName: "Account" },
  ],
};
