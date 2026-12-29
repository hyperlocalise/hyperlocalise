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
import { getUseCaseRouteMetadata } from "@/app/[lang]/(marketing)/use-cases/[slug]/use-case-route-metadata";
import { useCasePagesBySlug } from "@/components/marketing/use-case/use-case-page-content";
import { getIntlShape } from "@/lib/app-i18n/intl";
import {
  createMarketingOgImage,
  marketingOgImageContentType,
  marketingOgImageSize,
  toMarketingOgHeading,
} from "@/lib/og/create-marketing-og-image";

/*
 * This file is outside `(marketing)` on purpose. Inside a route group, Next.js adds a generated
 * code to the image's address, and the pages need an address they can name: see `getUseCaseOgImageUrl`.
 */
export const alt = "Hyperlocalise";
export const size = marketingOgImageSize;
export const contentType = marketingOgImageContentType;

type UseCaseOgImageProps = {
  params: Promise<{ lang: string; slug: string }>;
};

export default async function Image({ params }: UseCaseOgImageProps) {
  const { lang, slug } = await params;
  const intl = getIntlShape(lang);
  const content = useCasePagesBySlug[slug];

  if (!content) {
    return createMarketingOgImage({
      heading: "Hyperlocalise",
      description: intl.formatMessage({
        defaultMessage: "The best agentic localisation platform",
        id: "CYGau9cDQe",
        description: "Open Graph fallback description for unknown pages",
      }),
      locale: lang,
    });
  }

  const metadata = getUseCaseRouteMetadata(slug, intl);

  if (!metadata) {
    return createMarketingOgImage({
      heading: "Hyperlocalise",
      description: intl.formatMessage({
        defaultMessage: "The best agentic localisation platform",
        id: "CYGau9cDQe",
        description: "Open Graph fallback description for unknown pages",
      }),
      locale: lang,
    });
  }

  return createMarketingOgImage({
    variant: "feature",
    mesh: "mist",
    illustration: "editor",
    heading: toMarketingOgHeading(metadata.title),
    description: metadata.description,
    locale: lang,
  });
}
