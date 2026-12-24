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

import type { FileMatchAnalysis } from "@/lib/reporting/file-match-analysis";

import { listedBands, matchAnalysisCsv, summariseMatchAnalysis } from "./match-analysis-summary";

const analysis: FileMatchAnalysis = {
  targetLocale: "fr-FR",
  segments: 7,
  words: 100,
  bands: [
    { bucket: "repetition", segments: 1, words: 10 },
    { bucket: "101", segments: 1, words: 20 },
    { bucket: "100", segments: 1, words: 15 },
    { bucket: "95-99", segments: 1, words: 5 },
    { bucket: "85-94", segments: 1, words: 25 },
    { bucket: "75-84", segments: 0, words: 0 },
    { bucket: "50-74", segments: 1, words: 5 },
    { bucket: "new", segments: 1, words: 20 },
    { bucket: "unavailable", segments: 0, words: 0 },
  ],
  memories: [{ id: "m1", name: "=HYPERLINK(1)", matchPenalty: 0 }],
};

describe("summariseMatchAnalysis", () => {
  it("splits the words so that they add up to the file", () => {
    const summary = summariseMatchAnalysis(analysis);
    expect(summary).toEqual({ reused: 40, repeated: 10, remaining: 50, reusedShare: 0.4 });
    expect(summary.reused + summary.repeated + summary.remaining).toBe(analysis.words);
  });

  it("gives an empty file no share", () => {
    expect(summariseMatchAnalysis({ bands: [], words: 0 }).reusedShare).toBe(0);
  });
});

describe("listedBands", () => {
  it("lists every band, and strings that could not be compared only when there are some", () => {
    expect(listedBands(analysis.bands).map((band) => band.bucket)).not.toContain("unavailable");
    const bands = [{ bucket: "unavailable" as const, segments: 1, words: 3 }];
    expect(listedBands(bands)).toEqual(bands);
  });
});

describe("matchAnalysisCsv", () => {
  it("writes each band and the total, and keeps names from running as formulas", () => {
    const csv = matchAnalysisCsv({
      projectName: "+Website",
      sourcePath: 'en "old".json',
      analysis,
    });
    const lines = csv.trimEnd().split("\n");
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(lines).toHaveLength(10);
    expect(lines[1]).toBe(
      `"'+Website","en ""old"".json","fr-FR","'=HYPERLINK(1)","Context match 101%","1","20","20.0%"`,
    );
    expect(lines.at(-1)).toContain('"Total","7","100","100.0%"');
  });
});
