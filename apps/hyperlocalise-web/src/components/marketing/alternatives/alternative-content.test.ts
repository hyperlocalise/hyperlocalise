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

import { compareSlugs } from "@/components/marketing/compare/compare-page-content";

import {
  alternativeEntries,
  alternativeSlugs,
  getAlternativeEntry,
  getAlternativeFaqItems,
  getAlternativeIndexMetadata,
  getAlternativeMetadata,
  getAlternativeStory,
  getAlternativeSummaries,
  isAlternativeSlug,
} from "./alternative-content";

describe("alternative pages content", () => {
  it("has an entry and a story for every slug", () => {
    expect(alternativeEntries.map((entry) => entry.slug)).toEqual([...alternativeSlugs]);
    for (const slug of alternativeSlugs) {
      expect(getAlternativeStory(slug).slug).toBe(slug);
    }
  });

  it("gives every page the same section shape", () => {
    for (const slug of alternativeSlugs) {
      const story = getAlternativeStory(slug);
      expect(story.switchAssets).toHaveLength(4);
      expect(story.reasons.items).toHaveLength(4);
      expect(story.shift.before).toHaveLength(story.shift.after.length);
      expect(story.comparison.rows.length).toBeGreaterThanOrEqual(6);
      expect(story.migration.steps).toHaveLength(4);
      expect(story.gains.items).toHaveLength(6);
      expect(story.timeline.events).toHaveLength(4);
      expect(story.stayIf.length).toBeGreaterThanOrEqual(3);
      expect(story.faqs.length).toBeGreaterThanOrEqual(5);
      expect(story.shortAnswer.defaultMessage).toBeTruthy();
      expect(story.pricing.example.defaultMessage).toBeTruthy();
    }
  });

  it("names the competitor in the title and targets its alternative keyword", () => {
    for (const entry of alternativeEntries) {
      const metadata = getAlternativeMetadata("en", entry.slug);
      expect(metadata.title.startsWith(`${entry.competitorName} Alternative: `)).toBe(true);
      expect(metadata.title).not.toMatch(/20\d\d/);
      expect(metadata.title.endsWith("| Hyperlocalise")).toBe(true);
      expect(metadata.description).toContain(entry.competitorName);
      expect(metadata.description.length).toBeLessThanOrEqual(200);
      expect(metadata.keywords).toContain(`${entry.competitorName} alternative`);
    }
  });

  it("only links to compare pages that exist", () => {
    for (const entry of alternativeEntries) {
      if (entry.compareSlug) {
        expect(compareSlugs).toContain(entry.compareSlug);
      }
    }
  });

  it("formats FAQs and summaries as plain text", () => {
    const faqs = getAlternativeFaqItems("en", "transifex");
    expect(faqs[0]?.question).toBe("Does Hyperlocalise connect to Transifex?");
    for (const summary of getAlternativeSummaries("en")) {
      expect(summary.summary).not.toMatch(/[{}]/);
      expect(summary.reasons).toHaveLength(4);
    }
    expect(getAlternativeIndexMetadata("en").title).toContain("Transifex");
  });

  it("rejects unknown slugs", () => {
    expect(isAlternativeSlug("deepl")).toBe(false);
    expect(getAlternativeEntry("deepl")).toBeNull();
  });
});
