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
import { describe, expect, it } from "vite-plus/test";

import {
  productFooterLinks,
  productPages,
  productSlugs,
  type ProductMessageKey,
} from "./product-page-content";
import { productPageMessages } from "./product-page-content.messages";

function messageKeysFor(page: (typeof productPages)[number]): ProductMessageKey[] {
  return [
    page.metadata.titleKey,
    page.metadata.descriptionKey,
    page.hero.eyebrowKey,
    page.hero.headlineKey,
    page.hero.subcopyKey,
    page.detailsHeadlineKey,
    page.summaryKey,
    ...page.proofPoints.flatMap((point) => [point.titleKey, point.bodyKey]),
    page.cta.headlineKey,
    page.cta.descriptionKey,
    ...(page.howItWorksNarrativeKey ? [page.howItWorksNarrativeKey] : []),
    ...page.related.map((link) => link.labelKey),
  ];
}

describe("product page content", () => {
  it("uses unique slugs", () => {
    expect(new Set(productSlugs).size).toBe(productSlugs.length);
  });

  it("links the footer to every product page", () => {
    const hrefs = productFooterLinks.map((link) => link.href);
    for (const slug of productSlugs) {
      expect(hrefs).toContain(`/product/${slug}`);
    }
  });

  it.each(productPages.map((page) => [page.slug, page] as const))(
    "resolves every message key on the %s page to non-empty copy",
    (_slug, page) => {
      for (const key of messageKeysFor(page)) {
        expect(productPageMessages[key]?.defaultMessage, key).toBeTruthy();
      }
      expect(page.metadata.keywords.length).toBeGreaterThan(0);
    },
  );
});
