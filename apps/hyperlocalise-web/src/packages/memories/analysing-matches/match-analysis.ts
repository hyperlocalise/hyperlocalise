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
import { serializeCsvRows } from "@/lib/csv/serialize-csv-rows";
import type { MatchBucket } from "@/packages/reports/measuring-work/match-bands";

export type FileMatchBand = { bucket: MatchBucket; segments: number; words: number };

/** How much of a file the project's memories already translate into one language. */
export type FileMatchAnalysis = {
  targetLocale: string;
  segments: number;
  words: number;
  /** Every band. Their segments and words add up to the file's. */
  bands: FileMatchBand[];
  /** The memories looked in, in search order. */
  memories: { id: string; name: string; matchPenalty: number }[];
};

/** A project that uses the memory. */
export type AnalysedProject = { id: string; name: string; targetLocales: string[] };

/** The files of the chosen project. */
export type ProjectFilePaths = { paths: string[]; isFailed: boolean };

/** Why a language could not be compared. */
export type AnalysisFailure = "unavailable" | "unsupported" | "other";

/** How comparing one language goes. */
export type LanguageAnalysis = { locale: string } & (
  | { status: "waiting" | "running" }
  | { status: "failed"; failure: AnalysisFailure }
  | { status: "done"; analysis: FileMatchAnalysis }
);

/** Bands close enough to take from memory: the rest needs editing or a new translation. */
const REUSED_BANDS: ReadonlySet<MatchBucket> = new Set(["101", "100", "95-99"]);
/** Bands with a match that is a starting point. */
const EDITED_BANDS: ReadonlySet<MatchBucket> = new Set(["85-94", "75-84", "50-74"]);

export type BandWork = "reused" | "edited" | "repeated" | "new";

/** What a band leaves for translators to do. */
export function bandWork(bucket: MatchBucket): BandWork {
  if (REUSED_BANDS.has(bucket)) return "reused";
  if (EDITED_BANDS.has(bucket)) return "edited";
  return bucket === "repetition" ? "repeated" : "new";
}

export type MatchAnalysisSummary = {
  /** Words the memory fills. */
  reused: number;
  /** Words with a lower match. They are part of `remaining`. */
  edited: number;
  /** Words that repeat an earlier string of the file, so they are translated once. */
  repeated: number;
  /** Words that need editing or a new translation. */
  remaining: number;
  /** Reused words out of the file's, 0 to 1. */
  reusedShare: number;
};

/** Splits the file's words. The three parts always add up to the file's words. */
export function summariseMatchAnalysis(
  analysis: Pick<FileMatchAnalysis, "bands" | "words">,
): MatchAnalysisSummary {
  const sum = (work: BandWork) =>
    analysis.bands.reduce(
      (total, band) => total + (bandWork(band.bucket) === work ? band.words : 0),
      0,
    );
  const reused = sum("reused");
  const repeated = sum("repeated");
  return {
    reused,
    edited: sum("edited"),
    repeated,
    remaining: analysis.words - reused - repeated,
    reusedShare: wordShare(reused, analysis.words),
  };
}

export function wordShare(words: number, total: number) {
  return total > 0 ? words / total : 0;
}

/** Best match first, then what repeats in the file, then new text, as people read a breakdown. */
const BAND_ORDER: readonly MatchBucket[] = [
  "101",
  "100",
  "95-99",
  "85-94",
  "75-84",
  "50-74",
  "repetition",
  "new",
  "unavailable",
];

/** The bands to list. "Not matched" shows only when a string could not be compared. */
export function listedBands(bands: readonly FileMatchBand[]): FileMatchBand[] {
  return BAND_ORDER.flatMap((bucket) => {
    const band = bands.find((candidate) => candidate.bucket === bucket);
    return band && (bucket !== "unavailable" || band.segments > 0) ? [band] : [];
  });
}

/** Band names in the file, in English whatever the page's language, so a script can read them. */
const CSV_BAND_NAMES: Record<MatchBucket, string> = {
  "101": "Context match 101%",
  "100": "Exact 100%",
  "95-99": "Fuzzy 95-99%",
  "85-94": "Fuzzy 85-94%",
  "75-84": "Fuzzy 75-84%",
  "50-74": "Low 50-74%",
  repetition: "Repetition",
  new: "No match",
  unavailable: "Not matched",
};

const FORMULA_START = /^\s*[=+\-@]|^[\t\r\n]/;

/** Keeps a spreadsheet from running a name as a formula. */
function textCell(value: string) {
  return FORMULA_START.test(value) ? `'${value}` : value;
}

/** One language's breakdown as a CSV file, with a UTF-8 BOM for spreadsheets. */
export function matchAnalysisCsv(input: {
  projectName: string;
  sourcePath: string;
  analysis: FileMatchAnalysis;
}) {
  const { analysis } = input;
  const context = [
    input.projectName,
    input.sourcePath,
    analysis.targetLocale,
    analysis.memories.map((memory) => memory.name).join("; "),
  ].map(textCell);
  const row = (name: string, segments: number, words: number) => [
    ...context,
    name,
    String(segments),
    String(words),
    `${(wordShare(words, analysis.words) * 100).toFixed(1)}%`,
  ];
  const rows = [
    ["Project", "File", "Target locale", "Memories", "Match band", "Segments", "Words", "Share"],
    ...listedBands(analysis.bands).map((band) =>
      row(CSV_BAND_NAMES[band.bucket], band.segments, band.words),
    ),
    row("Total", analysis.segments, analysis.words),
  ];
  return `\uFEFF${serializeCsvRows(rows)}\n`;
}
