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
  buildCompareBreadcrumbJsonLd,
  buildCompareFaqJsonLd,
  buildCompareIndexJsonLd,
  buildCompareWebPageJsonLd,
} from "@/components/marketing/compare/compare-json-ld";
import {
  getComparePageBySlug,
  getComparePages,
} from "@/components/marketing/compare/compare-page-content";

describe("compare JSON-LD", () => {
  const page = getComparePageBySlug("en", "phrase")!;

  it("describes Hyperlocalise as the main entity and links the other product", () => {
    const jsonLd = buildCompareWebPageJsonLd("en", page);

    expect(jsonLd).toMatchObject({
      "@type": "WebPage",
      name: "Hyperlocalise vs Phrase",
      about: [{ "@type": "SoftwareApplication", name: "Phrase", url: "https://phrase.com" }],
      mainEntity: { "@type": "SoftwareApplication", name: "Hyperlocalise" },
    });
    expect(jsonLd.url as string).toMatch(/\/compare\/phrase$/);
  });

  it("builds FAQPage data from the page FAQ", () => {
    const jsonLd = buildCompareFaqJsonLd("en", page);

    expect(jsonLd?.mainEntity).toHaveLength(page.faqs.length);
  });

  it("puts the comparison under the compare index in breadcrumbs", () => {
    const jsonLd = buildCompareBreadcrumbJsonLd("en", page);
    const items = jsonLd.itemListElement as unknown as { name: string }[];

    expect(items.map((item) => item.name)).toEqual([
      "Hyperlocalise",
      "Compare",
      "Hyperlocalise vs Phrase",
    ]);
  });

  it("lists every comparison on the index", () => {
    const pages = getComparePages("en");
    const jsonLd = buildCompareIndexJsonLd("en", pages);

    expect(jsonLd.mainEntity).toMatchObject({ numberOfItems: pages.length });
  });
});
