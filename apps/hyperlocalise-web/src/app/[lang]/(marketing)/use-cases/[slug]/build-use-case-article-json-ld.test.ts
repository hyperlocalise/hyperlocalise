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
import { existsSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vite-plus/test";

import {
  useCasePagesBySlug,
  useCaseSlugs,
} from "@/components/marketing/use-case/use-case-page-content";
import { getIntlShape } from "@/lib/app-i18n/intl";

import { buildUseCaseArticleJsonLd, getUseCaseOgImageUrl } from "./build-use-case-article-json-ld";
import { getUseCaseRouteMetadata } from "./use-case-route-metadata";

describe("getUseCaseOgImageUrl", () => {
  it("names the address Next.js serves the image at, which is its folder path", () => {
    // Next.js adds a generated code to the address when a folder on the way is a `(group)`.
    const { pathname } = new URL(getUseCaseOgImageUrl("[slug]", "en"));
    const file = `${decodeURI(pathname).replace("/en/", "/[lang]/")}.tsx`;

    expect(file).toBe("/[lang]/use-cases/[slug]/opengraph-image.tsx");
    expect(existsSync(path.join(import.meta.dirname, "../../../..", file))).toBe(true);
  });
});

describe("buildUseCaseArticleJsonLd", () => {
  it("emits a guide Article for every use-case slug", () => {
    const intl = getIntlShape("en");

    for (const slug of useCaseSlugs) {
      const metadata = getUseCaseRouteMetadata(slug, intl);
      expect(metadata).toBeTruthy();

      const jsonLd = buildUseCaseArticleJsonLd({
        slug,
        locale: "en",
        title: metadata!.title,
        description: metadata!.description,
        keywords: useCasePagesBySlug[slug]?.keywords,
      });

      expect(jsonLd).toMatchObject({
        "@context": "https://schema.org",
        "@type": "Article",
        genre: "Guide",
        inLanguage: "en",
        url: `https://www.hyperlocalise.com/en/use-cases/${slug}`,
        mainEntityOfPage: { "@id": `https://www.hyperlocalise.com/en/use-cases/${slug}` },
        image: `https://www.hyperlocalise.com/en/use-cases/${slug}/opengraph-image`,
        author: { "@id": "https://www.hyperlocalise.com/#organization" },
        publisher: { "@id": "https://www.hyperlocalise.com/#organization" },
      });
      expect(jsonLd.headline).toBeTruthy();
      expect(jsonLd.headline).not.toContain("| Hyperlocalise");
      expect(jsonLd.description).toBe(metadata!.description);
    }
  });
});
