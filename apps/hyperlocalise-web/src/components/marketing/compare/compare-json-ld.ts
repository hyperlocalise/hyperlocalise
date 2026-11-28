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
import type { BreadcrumbList, CollectionPage, FAQPage, WebPage, WithContext } from "schema-dts";

import {
  COMPARE_REVIEWED_ON,
  getCompareDetailCopy,
  getCompareIndexCopy,
  type ComparePage,
} from "@/components/marketing/compare/compare-page-content";
import { ORGANIZATION_JSON_LD_ID } from "@/components/seo/organization-json-ld";
import type { AppLocale } from "@/lib/app-i18n/locales";
import { buildBreadcrumbJsonLd, stripBrandTitleSuffix } from "@/lib/seo/breadcrumb-json-ld";
import { jsonLdInLanguage } from "@/lib/seo/json-ld-in-language";
import { getLocalizedAbsoluteUrl } from "@/lib/seo/localized-alternates";

function normalizeSchemaText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function getCompareUrl(locale: AppLocale, slug: string): string {
  return getLocalizedAbsoluteUrl(locale, `/compare/${slug}`);
}

/**
 * WebPage about both products. Hyperlocalise is the main entity, with the language,
 * culture and regulation rows as its feature list; the other product is linked to its
 * own site so crawlers can resolve it.
 */
export function buildCompareWebPageJsonLd(
  locale: AppLocale,
  page: ComparePage,
): WithContext<WebPage> {
  const url = getCompareUrl(locale, page.slug);
  const featureList = page.pillars.flatMap((pillar) =>
    pillar.rows.map((row) => normalizeSchemaText(`${pillar.title}: ${row.hyperlocalise}`)),
  );

  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": `${url}#webpage`,
    url,
    name: normalizeSchemaText(page.headline),
    description: normalizeSchemaText(page.metadata.description),
    inLanguage: jsonLdInLanguage(locale),
    dateModified: COMPARE_REVIEWED_ON,
    publisher: { "@id": ORGANIZATION_JSON_LD_ID },
    about: [
      {
        "@type": "SoftwareApplication",
        name: page.competitorName,
        url: page.websiteUrl,
        sameAs: page.websiteUrl,
      },
    ],
    mainEntity: {
      "@type": "SoftwareApplication",
      name: "Hyperlocalise",
      url: getLocalizedAbsoluteUrl(locale, "/"),
      applicationCategory: "BusinessApplication",
      operatingSystem: "Cloud",
      provider: { "@id": ORGANIZATION_JSON_LD_ID },
      featureList,
    },
  };
}

export function buildCompareFaqJsonLd(
  locale: AppLocale,
  page: ComparePage,
): WithContext<FAQPage> | null {
  if (page.faqs.length === 0) {
    return null;
  }

  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    inLanguage: jsonLdInLanguage(locale),
    mainEntity: page.faqs.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };
}

export function buildCompareBreadcrumbJsonLd(
  locale: AppLocale,
  page: ComparePage,
): WithContext<BreadcrumbList> {
  const copy = getCompareDetailCopy(locale, page.competitorName);

  return buildBreadcrumbJsonLd(locale, [
    { name: copy.backToCompare, path: "/compare" },
    { name: page.headline, path: `/compare/${page.slug}` },
  ]);
}

export function buildCompareIndexJsonLd(
  locale: AppLocale,
  pages: readonly ComparePage[],
): WithContext<CollectionPage> {
  const copy = getCompareIndexCopy(locale);
  const url = getLocalizedAbsoluteUrl(locale, "/compare");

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
      numberOfItems: pages.length,
      itemListElement: pages.map((page, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: page.headline,
        description: normalizeSchemaText(page.cardSummary),
        url: getCompareUrl(locale, page.slug),
      })),
    },
  };
}

export function buildCompareIndexBreadcrumbJsonLd(locale: AppLocale): WithContext<BreadcrumbList> {
  const copy = getCompareDetailCopy(locale, "");

  return buildBreadcrumbJsonLd(locale, [{ name: copy.backToCompare, path: "/compare" }]);
}
