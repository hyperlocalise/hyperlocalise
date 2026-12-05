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
  companyHeroImageSrc,
  founders,
  getCompanyPageCopy,
  startmateLogoSrc,
} from "./company-page-content";

function publicAssetExists(src: string) {
  return existsSync(path.join(process.cwd(), "public", src));
}

describe("company page content", () => {
  it("references static assets that exist in public/", () => {
    const assets = [
      companyHeroImageSrc,
      startmateLogoSrc,
      ...founders.map((founder) => founder.photoSrc),
    ];

    for (const src of assets) {
      expect(publicAssetExists(src), src).toBe(true);
    }
  });

  it("links every founder to a LinkedIn profile with a unique id", () => {
    expect(new Set(founders.map((founder) => founder.id)).size).toBe(founders.length);
    for (const founder of founders) {
      expect(founder.linkedInUrl).toMatch(/^https:\/\/www\.linkedin\.com\/in\/[^/]+\/$/);
    }
  });

  it("returns a non-empty founders note", () => {
    const copy = getCompanyPageCopy("en");

    expect(copy.foundersNoteParagraphs.length).toBeGreaterThan(0);
    expect(copy.foundersNoteParagraphs.every((paragraph) => paragraph.length > 0)).toBe(true);
  });
});
