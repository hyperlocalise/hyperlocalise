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
import { productPagesBySlug } from "@/components/marketing/product/product-page-content";
import { productPageMessages } from "@/components/marketing/product/product-page-content.messages";
import { getIntlShape } from "@/lib/app-i18n/intl";
import {
  createMarketingOgImage,
  marketingOgImageContentType,
  marketingOgImageSize,
  toMarketingOgHeading,
  type OgIllustration,
  type OgMesh,
} from "@/lib/og/create-marketing-og-image";

import { getProductRouteMetadata } from "./product-route-metadata";

export const alt = "Hyperlocalise";

/** Each product page's mesh and abstract screen. */
const productOgArt = {
  "agents-automation": { mesh: "lavender", illustration: "agents" },
  "multilingual-content-studio": { mesh: "blush", illustration: "studio" },
  guidelines: { mesh: "rose", illustration: "glossary" },
  domains: { mesh: "seafoam", illustration: "editor" },
  hyperlab: { mesh: "sage", illustration: "qa" },
} satisfies Record<string, { mesh: OgMesh; illustration: OgIllustration }>;
export const size = marketingOgImageSize;
export const contentType = marketingOgImageContentType;

type ProductOgImageProps = {
  params: Promise<{ lang: string; slug: string }>;
};

export default async function Image({ params }: ProductOgImageProps) {
  const { lang, slug } = await params;
  const intl = getIntlShape(lang);
  const content = productPagesBySlug[slug as keyof typeof productPagesBySlug];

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

  const metadata = getProductRouteMetadata(slug, intl);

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

  const art = productOgArt[slug as keyof typeof productOgArt] ?? productOgArt.domains;

  return createMarketingOgImage({
    heading: toMarketingOgHeading(metadata.title),
    description: metadata.description,
    locale: lang,
    variant: "feature",
    eyebrow: intl.formatMessage(productPageMessages[content.hero.eyebrowKey]),
    ...art,
  });
}
