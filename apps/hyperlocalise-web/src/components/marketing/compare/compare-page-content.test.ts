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
  compareSlugs,
  getComparePageBySlug,
  getComparePages,
  getRelatedComparePages,
} from "@/components/marketing/compare/compare-page-content";
import { integrationSlugs } from "@/components/marketing/integrations/integrations-page-content";
import { SUPPORTED_APP_LOCALES } from "@/lib/app-i18n/locales";

describe("compare-page-content", () => {
  it("resolves a page for every slug", () => {
    expect(getComparePages("en").map((page) => page.slug)).toEqual([...compareSlugs]);
  });

  it("returns null for unknown slugs", () => {
    expect(getComparePageBySlug("en", "not-a-product")).toBeNull();
  });

  it("groups every comparison into language, culture and regulation", () => {
    for (const page of getComparePages("en")) {
      expect(page.pillars.map((pillar) => pillar.key)).toEqual([
        "language",
        "culture",
        "regulation",
      ]);
      for (const pillar of page.pillars) {
        expect(pillar.rows.length).toBeGreaterThan(0);
        for (const row of pillar.rows) {
          expect(row.label).not.toBe("");
          expect(row.hyperlocalise).not.toBe("");
          expect(row.competitor).not.toBe("");
        }
      }
    }
  });

  it("marks how fully each competitor covers every row", () => {
    const crowdin = getComparePageBySlug("en", "crowdin")!;
    const rowsByKey = new Map(
      crowdin.pillars.flatMap((pillar) => pillar.rows).map((row) => [row.key, row]),
    );

    expect(rowsByKey.get("repoContext")?.hyperlocalise).toContain("repository");
    expect(rowsByKey.get("worksOnTop")?.competitorSupport).toBe("no");
    expect(rowsByKey.get("fullTms")?.competitorSupport).toBe("yes");

    for (const page of getComparePages("en")) {
      for (const row of page.pillars.flatMap((pillar) => pillar.rows)) {
        expect(["yes", "partial", "no"]).toContain(row.competitorSupport);
      }
    }
  });

  it("shows how to run on top of a TMS only when the integration exists", () => {
    for (const page of getComparePages("en")) {
      if (page.integrationSlug) {
        expect(integrationSlugs).toContain(page.integrationSlug);
        expect(page.togetherSteps.length).toBeGreaterThan(0);
        expect(page.togetherSteps[0]?.title).toContain(page.competitorName);
      } else {
        expect(page.togetherSteps).toEqual([]);
      }
    }
  });

  it("fills the competitor name into shared copy", () => {
    const page = getComparePageBySlug("en", "crowdin");

    expect(page?.headline).toBe("Hyperlocalise vs Crowdin");
    expect(page?.metadata.title).toBe(
      "Hyperlocalise vs Crowdin: Language, Culture and Regulation | Hyperlocalise",
    );
    expect(page?.subhead).not.toContain("{competitor}");
  });

  it("links to every other comparison", () => {
    const page = getComparePageBySlug("en", "deepl")!;
    const related = getRelatedComparePages("en", page).map((candidate) => candidate.slug);

    expect(related).not.toContain("deepl");
    expect(related).toHaveLength(compareSlugs.length - 1);
  });

  it("discusses every pillar from both sides and sells the built-in TMS", () => {
    for (const page of getComparePages("en")) {
      for (const pillar of page.pillars) {
        expect(pillar.competitorDiscussion).not.toBe("");
        expect(pillar.hyperlocaliseDiscussion).not.toBe("");
        expect(pillar.takeaway).not.toBe("");
      }
      expect(page.competitorStrengths.length).toBeGreaterThan(0);
      expect(page.hyperlocaliseStrengths.length).toBeGreaterThan(0);
      expect(page.goodToKnow.length).toBeGreaterThan(0);
      expect(page.verdict.length).toBeGreaterThan(0);
    }

    const tmsPage = getComparePageBySlug("en", "phrase")!;
    expect(tmsPage.hyperlocaliseStrengths[0]?.title).toBe("A complete TMS");
    expect(tmsPage.faqs.at(-1)?.question).toBe("How does pricing compare with Phrase?");
  });

  it("resolves in every supported locale", () => {
    for (const locale of SUPPORTED_APP_LOCALES) {
      expect(getComparePages(locale)).toHaveLength(compareSlugs.length);
    }
  });

  it("compares video and dubbing tools on video rows, with the TMS kept", () => {
    for (const slug of ["heygen", "rask", "elevenlabs", "papercup"]) {
      const page = getComparePageBySlug("en", slug)!;
      const rowKeys = page.pillars.flatMap((pillar) => pillar.rows).map((row) => row.key);

      expect(page.category).toBe("video-dubbing");
      expect(rowKeys).toEqual(
        expect.arrayContaining(["voiceDubbing", "lipSync", "fullTms", "worksOnTop"]),
      );
      expect(rowKeys).not.toContain("branches");
      expect(page.metadata.title).toBe(
        `${page.competitorName} Alternative for Video Localisation and AI Dubbing | Hyperlocalise`,
      );
      expect(page.metadata.keywords.some((keyword) => /alternative/i.test(keyword))).toBe(true);
      expect(page.faqs.some((faq) => /TMS/.test(faq.question))).toBe(true);
      expect(page.reviewedOn).toBe("2026-12-08");
    }

    expect(getComparePageBySlug("en", "crowdin")?.reviewedOn).toBe("2026-11-29");
  });
});
