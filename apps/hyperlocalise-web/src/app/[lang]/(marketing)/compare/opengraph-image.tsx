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
import { getCompareIndexCopy } from "@/components/marketing/compare/compare-page-content";
import {
  createMarketingOgImage,
  marketingOgImageContentType,
  marketingOgImageSize,
  toMarketingOgHeading,
} from "@/lib/og/create-marketing-og-image";

export const alt = "Hyperlocalise comparisons";
export const size = marketingOgImageSize;
export const contentType = marketingOgImageContentType;

type CompareOgImageProps = {
  params: Promise<{ lang: string }>;
};

export default async function Image({ params }: CompareOgImageProps) {
  const { lang } = await params;
  const copy = getCompareIndexCopy(lang);

  return createMarketingOgImage({
    motif: "constellation",
    heading: toMarketingOgHeading(copy.headline),
    description: copy.metadata.description,
    locale: lang,
  });
}
