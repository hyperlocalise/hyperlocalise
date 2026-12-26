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
  createMarketingOgImage,
  ogHeadingLayout,
  splitOgHeading,
  type MarketingOgVariant,
} from "./create-marketing-og-image";
import { loadMarketingOgFonts } from "./load-marketing-og-fonts";

describe("loadMarketingOgFonts", () => {
  it("uses Google Sans Flex Bold + Google Sans Flex Regular for Vietnamese", async () => {
    const fonts = await loadMarketingOgFonts("vi-VN");
    expect(fonts.headingFontFamily).toBe("Google Sans Flex");
    expect(fonts.bodyFontFamily).toBe("Google Sans Flex");
    expect(fonts.fonts.map((font) => font.name)).toEqual(["Google Sans Flex", "Google Sans Flex"]);
    expect(fonts.fonts.map((font) => font.weight)).toEqual([700, 400]);
  });

  it("uses Noto Serif SC for Simplified Chinese glyph coverage", async () => {
    const fonts = await loadMarketingOgFonts("zh-CN");
    expect(fonts.headingFontFamily).toBe("Noto Serif SC");
    expect(fonts.bodyFontFamily).toContain("Noto Serif SC");
    expect(fonts.fonts.some((font) => font.name === "Noto Serif SC")).toBe(true);
    expect(fonts.fonts.some((font) => font.name === "Google Sans Flex")).toBe(true);
  });

  it("uses Google Sans Flex for Latin locales", async () => {
    for (const locale of ["en", "de-DE", "fr-FR"] as const) {
      const fonts = await loadMarketingOgFonts(locale);
      expect(fonts.headingFontFamily).toBe("Google Sans Flex");
      expect(fonts.bodyFontFamily).toBe("Google Sans Flex");
      expect(fonts.fonts.map((font) => font.name)).toEqual([
        "Google Sans Flex",
        "Google Sans Flex",
      ]);
      expect(fonts.fonts.map((font) => font.weight)).toEqual([700, 400]);
    }
  });
});

describe("createMarketingOgImage", () => {
  it("renders a PNG for English copy", async () => {
    const response = await createMarketingOgImage({
      heading: "What is a website localisation audit?",
      description: "Translating a website is only the first step.",
      locale: "en",
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("image/png");
    const bytes = await response.arrayBuffer();
    expect(bytes.byteLength).toBeGreaterThan(10_000);
  });

  it("renders Vietnamese copy without throwing", async () => {
    const response = await createMarketingOgImage({
      heading: "Kiểm tra bản địa hóa website là gì?",
      description:
        "Dịch một website chỉ là bước khởi đầu. Một cuộc kiểm tra bản địa hóa đánh giá việc triển khai kỹ thuật, chất lượng ngôn ngữ, bối cảnh sản phẩm và trải nghiệm trực quan.",
      locale: "vi-VN",
    });

    expect(response.status).toBe(200);
    const bytes = await response.arrayBuffer();
    expect(bytes.byteLength).toBeGreaterThan(10_000);
  });

  it("renders Simplified Chinese copy without throwing", async () => {
    const response = await createMarketingOgImage({
      heading: "什么是网站本地化审计？",
      description: "翻译网站只是第一步。本地化审计评估技术实现、语言质量、产品语境与视觉体验。",
      locale: "zh-CN",
    });

    expect(response.status).toBe(200);
    const bytes = await response.arrayBuffer();
    expect(bytes.byteLength).toBeGreaterThan(10_000);
  });
});

describe("splitOgHeading", () => {
  it("highlights the given phrase", () => {
    expect(splitOgHeading("Your brand voice in every locale", "every locale")).toEqual({
      before: "Your brand voice in ",
      phrase: "every locale",
      after: "",
    });
  });

  it("highlights after a colon or between sentences", () => {
    expect(splitOgHeading("Integrations: connect your stack").phrase).toBe("connect your stack");
    expect(splitOgHeading("Try It in One Market. Keep What Works.").phrase).toBe(
      "Keep What Works.",
    );
  });

  it("falls back to the last words, and to none for short or unspaced headings", () => {
    expect(splitOgHeading("Pricing that scales with your markets").phrase).toBe("your markets");
    expect(splitOgHeading("Privacy policy").phrase).toBe("");
    expect(splitOgHeading("什么是网站本地化审计？").phrase).toBe("");
    expect(splitOgHeading("Pricing that scales with your markets", null).phrase).toBe("");
  });
});

describe("ogHeadingLayout", () => {
  it("keeps a short heading on one line at full width", () => {
    expect(ogHeadingLayout("Privacy policy", 60, 960)).toEqual({ lines: 1, boxWidth: 960 });
  });

  it("narrows a wrapping heading so its lines balance", () => {
    const { lines, boxWidth } = ogHeadingLayout(
      "Hyperlocalise vs Crowdin: which fits your team and your budget",
      62,
      648,
    );
    expect(lines).toBeGreaterThan(1);
    expect(boxWidth).toBeLessThanOrEqual(648);
  });
});

describe("createMarketingOgImage variants", () => {
  it.each<MarketingOgVariant>(["hero", "feature", "announce", "plain"])(
    "renders the %s variant",
    async (variant) => {
      const response = await createMarketingOgImage({
        heading: "Localisation that runs itself",
        description: "Draft, review, and publish in every language from one workflow.",
        locale: "en",
        variant,
        eyebrow: "Agent Automation",
        meta: "Dec 4, 2026",
        mesh: "lavender",
        illustration: "agents",
        motif: "planes",
      });

      expect(response.status).toBe(200);
      const bytes = await response.arrayBuffer();
      expect(bytes.byteLength).toBeGreaterThan(10_000);
    },
    // The first image takes several seconds to draw, and longer when other tests use the CPU.
    20_000,
  );

  it("renders every abstract screen", async () => {
    for (const illustration of ["editor", "glossary", "qa", "studio", "integrations"] as const) {
      const response = await createMarketingOgImage({
        heading: "Every creative, in every market",
        description: "x",
        variant: "feature",
        illustration,
      });
      expect(response.status).toBe(200);
    }
  });
});
