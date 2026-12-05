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
  getStartupsFaqItems,
  getStartupsPageCopy,
  slatorLogoSrc,
  startmateLogoSrc,
  startupsHeroImageSrc,
  trustedByLogos,
} from "./startups-page-content";

function publicAssetExists(src: string) {
  return existsSync(path.join(process.cwd(), "public", src));
}

describe("startups page content", () => {
  it("references static assets that exist in public/", () => {
    const assets = [
      startupsHeroImageSrc,
      startmateLogoSrc,
      slatorLogoSrc,
      ...trustedByLogos.map((logo) => logo.src),
    ];

    for (const src of assets) {
      expect(publicAssetExists(src), src).toBe(true);
    }
  });

  it("uses unique ids for trusted-by logos", () => {
    const ids = trustedByLogos.map((logo) => logo.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("returns non-empty benefits and eligibility copy", () => {
    const copy = getStartupsPageCopy("en");

    expect(copy.benefits.length).toBeGreaterThan(0);
    for (const benefit of copy.benefits) {
      expect(benefit.title.length).toBeGreaterThan(0);
      expect(benefit.body.length).toBeGreaterThan(0);
    }
    expect(copy.eligibility.length).toBeGreaterThan(0);
    expect(copy.eligibility.every((item) => item.length > 0)).toBe(true);
  });

  it("returns non-empty FAQ items with unique questions", () => {
    const faqItems = getStartupsFaqItems("en");

    expect(faqItems.length).toBeGreaterThan(0);
    for (const item of faqItems) {
      expect(item.question.length).toBeGreaterThan(0);
      expect(item.answer.length).toBeGreaterThan(0);
    }
    expect(new Set(faqItems.map((item) => item.question)).size).toBe(faqItems.length);
  });
});
