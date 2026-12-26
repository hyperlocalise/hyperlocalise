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

import { UseCaseDirectory } from "@/components/marketing/use-case/use-case-directory";
import { getIntlShape } from "@/lib/app-i18n/intl";
import { DEFAULT_APP_LOCALE, normalizeAppLocale } from "@/lib/app-i18n/locales";
import { getLocalizedAlternates, localizedOpenGraph } from "@/lib/seo/localized-alternates";

type DirectoryRouteProps = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: DirectoryRouteProps): Promise<Metadata> {
  const { lang } = await params;
  const locale = normalizeAppLocale(lang) ?? DEFAULT_APP_LOCALE;
  const intl = getIntlShape(locale);
  // Use the same descriptors as the client-only footer and homepage message modules.
  const heading = intl.formatMessage({
    defaultMessage: "Use cases",
    id: "7XDIDUvT19",
    description: "Marketing footer column title",
  });
  const title = `${heading} | Hyperlocalise`;
  const description = intl.formatMessage({
    defaultMessage:
      "App and website localisation, help centres, paid campaigns, lifecycle email and new-market launches.",
    id: "K/6LHyFXoo",
    description: "Marketing homepage useCasesBody",
  });
  const path = "/use-cases";
  return {
    title,
    description,
    alternates: getLocalizedAlternates({ locale, path }),
    openGraph: localizedOpenGraph(locale, path, { title, description, type: "website" }),
  };
}

export default function UseCaseDirectoryRoute() {
  return <UseCaseDirectory />;
}
