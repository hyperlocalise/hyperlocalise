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
  buildIntegrationsIndexBreadcrumbJsonLd,
  buildIntegrationsIndexJsonLd,
} from "@/components/marketing/integrations/integration-detail-json-ld";
import { IntegrationsIndexPage } from "@/components/marketing/integrations/integrations-index-page";
import { JsonLd } from "@/components/seo/json-ld";
import {
  getIntegrationCategoryLabels,
  getMarketingIntegrations,
} from "@/components/marketing/integrations/integrations-page-content";
import { getIntlShape } from "@/lib/app-i18n/intl";
import { DEFAULT_APP_LOCALE, normalizeAppLocale } from "@/lib/app-i18n/locales";
import { getLocalizedAlternates, localizedOpenGraph } from "@/lib/seo/localized-alternates";

import { getIntegrationsRouteMetadata } from "./integrations-route-metadata";

type IntegrationsRouteProps = {
  params: Promise<{ lang: string }>;
};

export async function generateMetadata({ params }: IntegrationsRouteProps): Promise<Metadata> {
  const { lang } = await params;
  const locale = normalizeAppLocale(lang) ?? DEFAULT_APP_LOCALE;
  const intl = getIntlShape(locale);
  const metadata = getIntegrationsRouteMetadata(intl);

  return {
    title: metadata.title,
    description: metadata.description,
    alternates: getLocalizedAlternates({ locale, path: "/integrations" }),
    openGraph: localizedOpenGraph(locale, "/integrations", {
      title: metadata.title,
      description: metadata.description,
      type: "website",
    }),
  };
}

export default async function IntegrationsRoutePage({ params }: IntegrationsRouteProps) {
  const { lang } = await params;
  const locale = normalizeAppLocale(lang) ?? DEFAULT_APP_LOCALE;
  const integrations = getMarketingIntegrations(locale);

  return (
    <>
      <JsonLd data={buildIntegrationsIndexJsonLd(locale, integrations)} />
      <JsonLd data={buildIntegrationsIndexBreadcrumbJsonLd(locale)} />
      <IntegrationsIndexPage
        categoryLabels={getIntegrationCategoryLabels(locale)}
        integrations={integrations}
        lang={locale}
      />
    </>
  );
}
