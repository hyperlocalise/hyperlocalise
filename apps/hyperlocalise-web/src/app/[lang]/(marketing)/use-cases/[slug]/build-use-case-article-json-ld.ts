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
import type { Article, WithContext } from "schema-dts";

import { ORGANIZATION_JSON_LD_ID } from "@/components/seo/organization-json-ld";
import type { AppLocale } from "@/lib/app-i18n/locales";
import { brandLogomarkAbsoluteUrl } from "@/lib/brand/brand-assets";
import { stripBrandTitleSuffix } from "@/lib/seo/breadcrumb-json-ld";
import { jsonLdInLanguage } from "@/lib/seo/json-ld-in-language";
import { SITE_URL } from "@/lib/seo/site-url";

type UseCaseArticleInput = {
  slug: string;
  locale: AppLocale;
  title: string;
  description: string;
  keywords?: readonly string[];
};

/**
 * Next.js adds a hash of the folder path to the address of an `opengraph-image` file inside a
 * route group, here `(marketing)`. Moving the file changes it; the test says what it should be.
 */
const OG_IMAGE_SEGMENT = "opengraph-image-1g83mu";

/**
 * Use-case pages are guides, so they describe themselves as an Article with
 * the Hyperlocalise organization as author and publisher.
 */
export function buildUseCaseArticleJsonLd({
  slug,
  locale,
  title,
  description,
  keywords,
}: UseCaseArticleInput): WithContext<Article> {
  const canonicalUrl = `${SITE_URL}/${locale}/use-cases/${slug}`;
  const imageUrl = `${canonicalUrl}/${OG_IMAGE_SEGMENT}`;
  const organization = {
    "@type": "Organization",
    "@id": ORGANIZATION_JSON_LD_ID,
    name: "Hyperlocalise",
    url: SITE_URL,
  } as const;

  return {
    "@context": "https://schema.org",
    "@type": "Article",
    genre: "Guide",
    inLanguage: jsonLdInLanguage(locale),
    url: canonicalUrl,
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": canonicalUrl,
    },
    headline: stripBrandTitleSuffix(title),
    description,
    image: imageUrl,
    thumbnailUrl: imageUrl,
    ...(keywords && keywords.length > 0 ? { keywords: keywords.join(", ") } : {}),
    author: organization,
    publisher: {
      ...organization,
      logo: {
        "@type": "ImageObject",
        url: brandLogomarkAbsoluteUrl,
      },
    },
  };
}
