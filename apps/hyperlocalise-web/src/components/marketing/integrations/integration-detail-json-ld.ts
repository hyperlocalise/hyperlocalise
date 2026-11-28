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
  BreadcrumbList,
  CollectionPage,
  FAQPage,
  SoftwareApplication,
  WebPage,
  WithContext,
} from "schema-dts";

import type { MarketingIntegration } from "@/components/marketing/integrations/integrations-page-content";
import {
  getIntegrationDetailCopy,
  getIntegrationsIndexCopy,
} from "@/components/marketing/integrations/integrations-page-content";
import { ORGANIZATION_JSON_LD_ID } from "@/components/seo/organization-json-ld";
import type { AppLocale } from "@/lib/app-i18n/locales";
import { buildBreadcrumbJsonLd, stripBrandTitleSuffix } from "@/lib/seo/breadcrumb-json-ld";
import { jsonLdInLanguage } from "@/lib/seo/json-ld-in-language";
import { getLocalizedAbsoluteUrl } from "@/lib/seo/localized-alternates";

function normalizeSchemaText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function getIntegrationUrl(locale: AppLocale, slug: string): string {
  return getLocalizedAbsoluteUrl(locale, `/integrations/${slug}`);
}

/** The partner product the page is about, linked to its own site so crawlers can resolve it. */
function buildPartnerApplication(integration: MarketingIntegration): SoftwareApplication {
  return {
    "@type": "SoftwareApplication",
    name: integration.name,
    ...(integration.websiteUrl
      ? { url: integration.websiteUrl, sameAs: integration.websiteUrl }
      : {}),
  };
}

export function buildIntegrationFaqJsonLd(
  locale: AppLocale,
  integration: MarketingIntegration,
): WithContext<FAQPage> | null {
  if (integration.faqs.length === 0) {
    return null;
  }

  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    inLanguage: jsonLdInLanguage(locale),
    mainEntity: integration.faqs.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };
}

export function buildIntegrationBreadcrumbJsonLd(
  locale: AppLocale,
  integration: MarketingIntegration,
): WithContext<BreadcrumbList> {
  const copy = getIntegrationDetailCopy(locale);

  return buildBreadcrumbJsonLd(locale, [
    { name: copy.backToIntegrations, path: "/integrations" },
    { name: integration.name, path: `/integrations/${integration.slug}` },
  ]);
}

/**
 * WebPage about the partner product, whose main entity is Hyperlocalise with the
 * capabilities this integration adds. Ties "Hyperlocalise" to "<partner> localisation".
 */
export function buildIntegrationWebPageJsonLd(
  locale: AppLocale,
  integration: MarketingIntegration,
): WithContext<WebPage> {
  const url = getIntegrationUrl(locale, integration.slug);
  const featureList = integration.capabilities.map((capability) =>
    normalizeSchemaText(`${capability.title}: ${capability.description}`),
  );

  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": `${url}#webpage`,
    url,
    name: normalizeSchemaText(integration.headline),
    description: normalizeSchemaText(integration.metadata.description),
    inLanguage: jsonLdInLanguage(locale),
    publisher: { "@id": ORGANIZATION_JSON_LD_ID },
    about: buildPartnerApplication(integration),
    mainEntity: {
      "@type": "SoftwareApplication",
      name: "Hyperlocalise",
      url: getLocalizedAbsoluteUrl(locale, "/"),
      applicationCategory: "BusinessApplication",
      operatingSystem: "Cloud",
      provider: { "@id": ORGANIZATION_JSON_LD_ID },
      ...(featureList.length > 0 ? { featureList } : {}),
    },
  };
}

/** CollectionPage listing every marketed integration, in page order. */
export function buildIntegrationsIndexJsonLd(
  locale: AppLocale,
  integrations: readonly MarketingIntegration[],
): WithContext<CollectionPage> {
  const copy = getIntegrationsIndexCopy(locale);
  const url = getLocalizedAbsoluteUrl(locale, "/integrations");

  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${url}#webpage`,
    url,
    name: stripBrandTitleSuffix(copy.metadata.title),
    description: normalizeSchemaText(copy.metadata.description),
    inLanguage: jsonLdInLanguage(locale),
    publisher: { "@id": ORGANIZATION_JSON_LD_ID },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: integrations.length,
      itemListElement: integrations.map((integration, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: integration.name,
        description: normalizeSchemaText(integration.tagline),
        url: getIntegrationUrl(locale, integration.slug),
      })),
    },
  };
}

export function buildIntegrationsIndexBreadcrumbJsonLd(
  locale: AppLocale,
): WithContext<BreadcrumbList> {
  const copy = getIntegrationDetailCopy(locale);

  return buildBreadcrumbJsonLd(locale, [{ name: copy.backToIntegrations, path: "/integrations" }]);
}
