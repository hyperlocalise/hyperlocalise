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
import { notFound } from "next/navigation";

import {
  ALTERNATIVES_REVIEWED_ON,
  alternativeEntries,
  alternativeSlugs,
  getAlternativeBreadcrumbLabel,
  getAlternativeEntry,
  getAlternativeFaqItems,
  getAlternativeFaqSectionCopy,
  getAlternativeMetadata,
  getAlternativeStory,
  isAlternativeSlug,
} from "@/components/marketing/alternatives/alternative-content";
import { AlternativePage } from "@/components/marketing/alternatives/alternative-page";
import { JsonLd } from "@/components/seo/json-ld";
import { DEFAULT_APP_LOCALE, normalizeAppLocale } from "@/lib/app-i18n/locales";
import { buildBreadcrumbJsonLd, stripBrandTitleSuffix } from "@/lib/seo/breadcrumb-json-ld";
import {
  getLocalizedAbsoluteUrl,
  getLocalizedAlternates,
  localizedOpenGraph,
} from "@/lib/seo/localized-alternates";

import { marketingPrerenderLocales } from "../../prerender-locales";

type AlternativeRouteProps = {
  params: Promise<{ lang: string; slug: string }>;
};

export function generateStaticParams() {
  return marketingPrerenderLocales().flatMap((lang) =>
    alternativeSlugs.map((slug) => ({ lang, slug })),
  );
}

export async function generateMetadata({ params }: AlternativeRouteProps): Promise<Metadata> {
  const { lang, slug } = await params;
  if (!isAlternativeSlug(slug)) {
    return {};
  }

  const locale = normalizeAppLocale(lang) ?? DEFAULT_APP_LOCALE;
  const { title, description, keywords } = getAlternativeMetadata(locale, slug);

  return {
    title,
    description,
    keywords,
    alternates: getLocalizedAlternates({ locale, path: `/alternatives/${slug}` }),
    openGraph: localizedOpenGraph(locale, `/alternatives/${slug}`, {
      title,
      description,
      type: "article",
    }),
  };
}

export default async function AlternativeRoutePage({ params }: AlternativeRouteProps) {
  const { lang, slug } = await params;
  const entry = getAlternativeEntry(slug);

  if (!entry || !isAlternativeSlug(slug)) {
    notFound();
  }

  const locale = normalizeAppLocale(lang) ?? DEFAULT_APP_LOCALE;
  const story = getAlternativeStory(slug);
  const metadata = getAlternativeMetadata(locale, slug);
  const faqCopy = getAlternativeFaqSectionCopy(locale, entry.competitorName);
  const others = alternativeEntries
    .filter((candidate) => candidate.slug !== slug)
    .map((candidate) => ({ entry: candidate, story: getAlternativeStory(candidate.slug) }));
  const url = getLocalizedAbsoluteUrl(locale, `/alternatives/${slug}`);

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: metadata.title,
          description: metadata.description,
          url,
          dateModified: ALTERNATIVES_REVIEWED_ON,
          about: [
            {
              "@type": "SoftwareApplication",
              name: "Hyperlocalise",
              url: getLocalizedAbsoluteUrl(locale, "/"),
            },
            { "@type": "SoftwareApplication", name: entry.competitorName, url: entry.websiteUrl },
          ],
        }}
      />
      <JsonLd
        data={buildBreadcrumbJsonLd(locale, [
          { name: getAlternativeBreadcrumbLabel(locale), path: "/alternatives" },
          { name: stripBrandTitleSuffix(metadata.title), path: `/alternatives/${slug}` },
        ])}
      />
      <AlternativePage
        entry={entry}
        story={story}
        others={others}
        faqItems={getAlternativeFaqItems(locale, slug)}
        faqHeading={faqCopy.heading}
        faqSubheading={faqCopy.subheading}
        reviewedOn={ALTERNATIVES_REVIEWED_ON}
      />
    </>
  );
}
