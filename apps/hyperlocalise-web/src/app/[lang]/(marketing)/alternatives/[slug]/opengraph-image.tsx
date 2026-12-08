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
import {
  getAlternativeIndexMetadata,
  getAlternativeMetadata,
  isAlternativeSlug,
} from "@/components/marketing/alternatives/alternative-content";
import {
  createMarketingOgImage,
  marketingOgImageContentType,
  marketingOgImageSize,
  toMarketingOgHeading,
} from "@/lib/og/create-marketing-og-image";

export const alt = "Hyperlocalise alternative";
export const size = marketingOgImageSize;
export const contentType = marketingOgImageContentType;

type AlternativeOgImageProps = {
  params: Promise<{ lang: string; slug: string }>;
};

export default async function Image({ params }: AlternativeOgImageProps) {
  const { lang, slug } = await params;
  const copy = isAlternativeSlug(slug)
    ? getAlternativeMetadata(lang, slug)
    : getAlternativeIndexMetadata(lang);

  return createMarketingOgImage({
    motif: "constellation",
    heading: toMarketingOgHeading(copy.headline),
    description: copy.description,
    locale: lang,
  });
}
