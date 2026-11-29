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

import {
  buildCompareIndexBreadcrumbJsonLd,
  buildCompareIndexJsonLd,
} from "@/components/marketing/compare/compare-json-ld";
import { CompareIndexPage } from "@/components/marketing/compare/compare-index-page";
import {
  getCompareIndexCopy,
  getComparePages,
} from "@/components/marketing/compare/compare-page-content";
import { JsonLd } from "@/components/seo/json-ld";
import { DEFAULT_APP_LOCALE, normalizeAppLocale } from "@/lib/app-i18n/locales";
import { getLocalizedAlternates, localizedOpenGraph } from "@/lib/seo/localized-alternates";

type CompareRouteProps = {
  params: Promise<{ lang: string }>;
};

export async function generateMetadata({ params }: CompareRouteProps): Promise<Metadata> {
  const { lang } = await params;
  const locale = normalizeAppLocale(lang) ?? DEFAULT_APP_LOCALE;
  const { title, description } = getCompareIndexCopy(locale).metadata;

  return {
    title,
    description,
    alternates: getLocalizedAlternates({ locale, path: "/compare" }),
    openGraph: localizedOpenGraph(locale, "/compare", {
      title,
      description,
      type: "website",
    }),
  };
}

export default async function CompareRoutePage({ params }: CompareRouteProps) {
  const { lang } = await params;
  const locale = normalizeAppLocale(lang) ?? DEFAULT_APP_LOCALE;
  const pages = getComparePages(locale);

  return (
    <>
      <JsonLd data={buildCompareIndexJsonLd(locale, pages)} />
      <JsonLd data={buildCompareIndexBreadcrumbJsonLd(locale)} />
      <CompareIndexPage locale={locale} pages={pages} />
    </>
  );
}
