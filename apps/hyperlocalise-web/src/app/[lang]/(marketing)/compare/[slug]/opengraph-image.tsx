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
  getCompareIndexCopy,
  getComparePageBySlug,
} from "@/components/marketing/compare/compare-page-content";
import {
  createMarketingOgImage,
  marketingOgImageContentType,
  marketingOgImageSize,
  toMarketingOgHeading,
} from "@/lib/og/create-marketing-og-image";

export const alt = "Hyperlocalise comparison";
export const size = marketingOgImageSize;
export const contentType = marketingOgImageContentType;

type CompareOgImageProps = {
  params: Promise<{ lang: string; slug: string }>;
};

export default async function Image({ params }: CompareOgImageProps) {
  const { lang, slug } = await params;
  const page = getComparePageBySlug(lang, slug);

  if (!page) {
    const indexCopy = getCompareIndexCopy(lang);
    return createMarketingOgImage({
      heading: toMarketingOgHeading(indexCopy.headline),
      description: indexCopy.metadata.description,
      locale: lang,
    });
  }

  return createMarketingOgImage({
    motif: "constellation",
    heading: toMarketingOgHeading(page.headline),
    description: page.subhead,
    locale: lang,
  });
}
