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

import { CompareDetailPage } from "@/components/marketing/compare/compare-detail-page";
import {
  buildCompareBreadcrumbJsonLd,
  buildCompareFaqJsonLd,
  buildCompareWebPageJsonLd,
} from "@/components/marketing/compare/compare-json-ld";
import {
  compareSlugs,
  getComparePageBySlug,
} from "@/components/marketing/compare/compare-page-content";
import { JsonLd } from "@/components/seo/json-ld";
import { DEFAULT_APP_LOCALE, normalizeAppLocale } from "@/lib/app-i18n/locales";
import { getLocalizedAlternates, localizedOpenGraph } from "@/lib/seo/localized-alternates";

import { marketingPrerenderLocales } from "../../prerender-locales";

type CompareRouteProps = {
  params: Promise<{ lang: string; slug: string }>;
};

export function generateStaticParams() {
  return marketingPrerenderLocales().flatMap((lang) =>
    compareSlugs.map((slug) => ({ lang, slug })),
  );
}

export async function generateMetadata({ params }: CompareRouteProps): Promise<Metadata> {
  const { lang, slug } = await params;
  const locale = normalizeAppLocale(lang) ?? DEFAULT_APP_LOCALE;
  const page = getComparePageBySlug(locale, slug);

  if (!page) {
    return {};
  }

  const { title, description, keywords } = page.metadata;

  return {
    title,
    description,
    keywords,
    alternates: getLocalizedAlternates({ locale, path: `/compare/${slug}` }),
    openGraph: localizedOpenGraph(locale, `/compare/${slug}`, {
      title,
      description,
      type: "website",
    }),
  };
}

export default async function CompareSlugRoutePage({ params }: CompareRouteProps) {
  const { lang, slug } = await params;
  const locale = normalizeAppLocale(lang) ?? DEFAULT_APP_LOCALE;
  const page = getComparePageBySlug(locale, slug);

  if (!page) {
    notFound();
  }

  const faqJsonLd = buildCompareFaqJsonLd(locale, page);

  return (
    <>
      <JsonLd data={buildCompareWebPageJsonLd(locale, page)} />
      {faqJsonLd ? <JsonLd data={faqJsonLd} /> : null}
      <JsonLd data={buildCompareBreadcrumbJsonLd(locale, page)} />
      <CompareDetailPage locale={locale} page={page} />
    </>
  );
}
