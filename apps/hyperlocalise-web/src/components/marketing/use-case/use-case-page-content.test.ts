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
import fs from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vite-plus/test";

import { useCaseFooterLinks, useCasePages } from "./use-case-page-content";
import { useCaseStoriesBySlug } from "./use-case-stories";

describe("use case pages", () => {
  it("has a story for every page", () => {
    for (const page of useCasePages) {
      expect(useCaseStoriesBySlug[page.slug]?.slug).toBe(page.slug);
    }
  });

  it("links only to blog posts that exist", () => {
    for (const page of useCasePages) {
      for (const postSlug of page.relatedPostSlugs ?? []) {
        expect(fs.existsSync(join(process.cwd(), "_posts", "en", `${postSlug}.md`))).toBe(true);
      }
    }
  });

  it("covers video and ad creative localisation, linked to the Iris launch posts", () => {
    const slugs = useCaseFooterLinks.map((link) => link.href);
    expect(slugs).toEqual(
      expect.arrayContaining([
        "/use-cases/video-localisation",
        "/use-cases/ad-creative-localisation",
      ]),
    );

    const launchPosts = new Set(useCasePages.flatMap((page) => page.relatedPostSlugs ?? []));
    for (const postSlug of [
      "introducing-iris-ai-localisation-engine-for-multilingual-assets",
      "how-to-localise-image-ads-and-social-creatives-for-every-market",
      "keeping-glossary-and-brand-voice-consistent-in-images-and-video",
      "using-iris-from-claude-code-and-other-agents-over-mcp",
    ]) {
      expect(launchPosts.has(postSlug)).toBe(true);
    }
  });
});
