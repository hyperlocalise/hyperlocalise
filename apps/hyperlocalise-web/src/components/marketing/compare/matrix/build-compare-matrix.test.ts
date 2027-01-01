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

import { compareSlugs, getComparePages } from "@/components/marketing/compare/compare-page-content";
import { SUPPORTED_APP_LOCALES } from "@/lib/app-i18n/locales";

import { buildCompareMatrix, buildPlatformMatrix } from "./build-compare-matrix";
import { matrixFeatures, matrixVoices } from "./compare-matrix-data";
import { journeyFeatures, journeyVoices } from "./compare-matrix-journeys";
import { isAhead } from "./is-ahead";

describe("buildCompareMatrix", () => {
  const pages = getComparePages("en");

  it("puts the product of the page first, on every comparison page", () => {
    for (const slug of compareSlugs) {
      const matrix = buildCompareMatrix("en", pages, slug);
      const name = pages.find((page) => page.slug === slug)?.competitorName;

      expect(matrix.columns[0]?.name).toBe(name);
      for (const row of matrix.groups.flatMap((group) => group.rows)) {
        expect(Object.keys(row.cells).sort()).toEqual(matrix.columns.map(({ id }) => id).sort());
      }
    }
  });

  it("keeps what the others have and we don't, with a source for each claim", () => {
    const rows = buildPlatformMatrix("en").groups.flatMap((group) => group.rows);
    const ahead = rows.filter((row) => row.us !== "yes");

    expect(ahead.length).toBeGreaterThan(50);
    expect(ahead.filter(isAhead).length).toBeGreaterThan(50);
    for (const row of rows) {
      for (const cell of Object.values(row.cells)) {
        expect(cell.support === "unknown" || Boolean(cell.sourceUrl), row.id).toBe(true);
      }
    }
  });

  it("has every row once, and every quote on a row", () => {
    const rows = buildPlatformMatrix("en").groups.flatMap((group) => group.rows);
    const shown = rows.flatMap((row) => Object.values(row.cells)).flatMap((cell) => cell.voices);

    expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length);
    expect(new Set(rows.map((row) => row.name)).size).toBe(rows.length);
    expect(shown).toHaveLength(matrixVoices.length + journeyVoices.length);
  });

  it("keeps every voice in the column of the platform it is about", () => {
    for (const row of buildPlatformMatrix("en").groups.flatMap((group) => group.rows)) {
      for (const [id, cell] of Object.entries(row.cells)) {
        for (const voice of cell.voices) {
          expect(voice.platformName.toLowerCase()).toBe(id);
        }
      }
    }
  });

  it("compares dubbing tools with each other, not with platforms they don't compete with", () => {
    const names = buildCompareMatrix("en", pages, "rask").columns.map((column) => column.name);

    expect(names[0]).toBe("Rask AI");
    expect(names).toContain("HeyGen");
    expect(names).not.toContain("Crowdin");
  });

  it("resolves in every supported language", () => {
    for (const locale of SUPPORTED_APP_LOCALES) {
      expect(buildPlatformMatrix(locale).groups.flatMap((group) => group.rows)).toHaveLength(
        matrixFeatures.length + journeyFeatures.length,
      );
    }
  });
});
