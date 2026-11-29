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
import type { Metadata } from "next";

import { AlternativeIndexPage } from "@/components/marketing/alternatives/alternative-index-page";
import {
  alternativeEntries,
  getAlternativeBreadcrumbLabel,
  getAlternativeIndexMetadata,
  getAlternativeStory,
} from "@/components/marketing/alternatives/alternative-content";
import { JsonLd } from "@/components/seo/json-ld";
import { DEFAULT_APP_LOCALE, normalizeAppLocale } from "@/lib/app-i18n/locales";
import { buildBreadcrumbJsonLd } from "@/lib/seo/breadcrumb-json-ld";
import {
  getLocalizedAbsoluteUrl,
  getLocalizedAlternates,
  localizedOpenGraph,
} from "@/lib/seo/localized-alternates";

type AlternativesRouteProps = {
  params: Promise<{ lang: string }>;
};

export async function generateMetadata({ params }: AlternativesRouteProps): Promise<Metadata> {
  const { lang } = await params;
  const locale = normalizeAppLocale(lang) ?? DEFAULT_APP_LOCALE;
  const { title, description } = getAlternativeIndexMetadata(locale);

  return {
    title,
    description,
    alternates: getLocalizedAlternates({ locale, path: "/alternatives" }),
    openGraph: localizedOpenGraph(locale, "/alternatives", {
      title,
      description,
      type: "website",
    }),
  };
}

export default async function AlternativesRoutePage({ params }: AlternativesRouteProps) {
  const { lang } = await params;
  const locale = normalizeAppLocale(lang) ?? DEFAULT_APP_LOCALE;
  const { title, description } = getAlternativeIndexMetadata(locale);
  const items = alternativeEntries.map((entry) => ({
    entry,
    story: getAlternativeStory(entry.slug),
  }));

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: title,
          description,
          url: getLocalizedAbsoluteUrl(locale, "/alternatives"),
          mainEntity: {
            "@type": "ItemList",
            itemListElement: alternativeEntries.map((entry, index) => ({
              "@type": "ListItem",
              position: index + 1,
              name: `${entry.competitorName} alternative`,
              url: getLocalizedAbsoluteUrl(locale, `/alternatives/${entry.slug}`),
            })),
          },
        }}
      />
      <JsonLd
        data={buildBreadcrumbJsonLd(locale, [
          { name: getAlternativeBreadcrumbLabel(locale), path: "/alternatives" },
        ])}
      />
      <AlternativeIndexPage items={items} />
    </>
  );
}
