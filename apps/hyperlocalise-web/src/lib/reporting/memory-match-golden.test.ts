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
import { readFileSync, writeFileSync } from "node:fs";

import { describe, expect, it } from "vite-plus/test";

import { normalizeTranslationMemorySourceText } from "@/lib/translation/normalizeTranslationMemorySourceText";

import {
  type MemoryMatch,
  MemoryMatchIndex,
  MemorySourceScan,
  memoryMatchScore,
  sourceSimilarity,
} from "./memory-match-index";

/**
 * The Go matcher in internal/memorymatch reads the same file and must give the same results.
 * To regenerate it from this implementation: UPDATE_MEMORY_MATCH_GOLDEN=1 vp test memory-match-golden
 */
const GOLDEN_URL = new URL(
  "../../../../../internal/memorymatch/testdata/golden.json",
  import.meta.url,
);

type GoldenMatch = { score: number; normalizedText: string | null };
type GoldenQuery = { text: string; index: GoldenMatch; scan: GoldenMatch };
type Golden = {
  normalize: { input: string; expected: string }[];
  similarity: { left: string; right: string; sourceSimilarity: number; memoryMatchScore: number }[];
  groups: { name: string; sources: string[]; queries: GoldenQuery[] }[];
};

/** A small seeded generator, so the regenerated cases do not change between runs. */
function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(random: () => number, items: readonly T[]): T {
  return items[Math.floor(random() * items.length)]!;
}

const WORDS = [
  "the",
  "save",
  "file",
  "Settings",
  "account",
  "your",
  "project",
  "translation",
  "memory",
  "delete",
  "cancel",
  "open",
  "new",
  "Upload",
  "download",
  "language",
  "review",
  "approve",
  "team",
  "member",
  "invite",
  "billing",
  "plan",
  "update",
  "is",
  "a",
  "to",
  "of",
  "and",
  "changes",
  "were",
  "saved",
  "could",
  "not",
  "be",
  "loaded",
  "try",
  "again",
  "later",
];
const JAPANESE = [
  "設定",
  "を",
  "保存",
  "しました",
  "ファイル",
  "削除",
  "翻訳",
  "メモリ",
  "プロジェクト",
  "の",
  "が",
  "できません",
];

function sentence(
  random: () => number,
  words: readonly string[],
  separator: string,
  count: number,
) {
  return Array.from({ length: count }, () => pick(random, words)).join(separator);
}

/** Edits a text a few characters at a time, the way a near match differs. */
function mutate(random: () => number, text: string): string {
  const chars = Array.from(text);
  const edits = 1 + Math.floor(random() * 4);
  for (let i = 0; i < edits && chars.length > 0; i++) {
    const at = Math.floor(random() * chars.length);
    const kind = random();
    if (kind < 0.33) chars.splice(at, 1);
    else if (kind < 0.66) chars.splice(at, 0, pick(random, ["x", "e", " ", "é", "😀"]));
    else chars[at] = chars[at]!.toUpperCase();
  }
  return chars.join("");
}

function randomGroup(name: string, seed: number, words: readonly string[], separator: string) {
  const random = seededRandom(seed);
  const sources = Array.from({ length: 400 }, () =>
    sentence(random, words, separator, 2 + Math.floor(random() * 10)),
  );
  const queries = [
    ...Array.from({ length: 60 }, () => mutate(random, pick(random, sources))),
    ...Array.from({ length: 30 }, () =>
      sentence(random, words, separator, 1 + Math.floor(random() * 10)),
    ),
    ...Array.from({ length: 10 }, () => pick(random, sources)),
    ...Array.from({ length: 10 }, () => pick(random, words)),
  ];
  return { name, sources, queries };
}

function goldenGroups(): { name: string; sources: string[]; queries: string[] }[] {
  const numbered = Array.from({ length: 300 }, (_, i) => `Item ${String(i).padStart(3, "0")}`);
  return [
    {
      name: "basics",
      sources: [
        "Save changes",
        "Save   your changes",
        "Delete file",
        "Your changes were saved.",
        "Could not load the project. Try again later.",
        "Yes",
        "No",
        "OK",
        "a",
        "",
        "   ",
      ],
      queries: [
        "Save changes",
        "save changes",
        " Save changes ",
        "Save your changes",
        "Saved changes",
        "Delete files",
        "Your changes were saved",
        "Could not load project. Try again later.",
        "Yas",
        "Ye",
        "no",
        "ok",
        "a",
        "b",
        "",
        " ",
        "Something entirely different",
      ],
    },
    {
      name: "unicode normalization and case",
      sources: [
        "ＡＢＣ　ｄｅｆ",
        "ΟΔΥΣΣΕΥΣ",
        "İstanbul",
        "Straße",
        "ﬁle name",
        "tab\tand\nnewline",
        "nbsp here",
        "bom﻿inside",
        "nel\u0085inside",
        "Ⅻ chapter",
        "Ǆemal",
      ],
      queries: [
        "abc def",
        "ΟΔΥΣΣΕΥΣ",
        "οδυσσευς",
        "istanbul",
        "i̇stanbul",
        "STRASSE",
        "straße",
        "file name",
        "tab and newline",
        "nbsp here",
        "bom inside",
        "bom﻿inside ",
        "nel inside",
        "xii chapter",
        "ǆemal",
      ],
    },
    {
      name: "astral and private use ordering",
      sources: ["ab😀d", "abd", "ab￠d", "ab𝒳d", "x😀", "x", "😀😀😀", "😀"],
      queries: ["abzd", "abcd", "xy", "😀😀", "😀", "😃", ""],
    },
    {
      name: "ties beyond the candidate limit",
      sources: numbered,
      queries: ["Item 1000", "Item 05", "item 123", "Item", "Item 3", "Item 299x", "Itme 100"],
    },
    {
      name: "short queries",
      sources: [
        "Yes",
        "Yep",
        "Ya",
        "Yeah",
        "sey",
        "eys",
        "Nope",
        "No",
        "N",
        "ん",
        "はい",
        "いいえ",
      ],
      queries: ["Yas", "Y", "Yse", "esy", "No!", "n", "は", "はいい", "いえ", "Yesss", "Ye s"],
    },
    randomGroup("random english", 1, WORDS, " "),
    randomGroup("random japanese", 2, JAPANESE, ""),
  ].map((group) => ({ ...group, queries: [...group.queries] }));
}

const NORMALIZE_INPUTS = [
  "Plain text",
  "  Leading and trailing  ",
  "Many\t\t\nkinds \r\n of　space",
  "ＦＵＬＬＷＩＤＴＨ",
  "ΟΔΥΣΣΕΥΣ ΣΑΣ Σ",
  "İI",
  "ẞ Straße",
  "ﬁ ﬂ ㎏ ①",
  "﻿bom﻿",
  "\u0085nel\u0085",
  "​zero width",
  "é composed",
  "😀 Emoji",
  "Ǆ ǅ ǆ",
  "ΆΈΉ",
  "",
];

const SIMILARITY_PAIRS: [string, string][] = [
  ["kitten", "sitting"],
  ["Save changes", "save changes"],
  ["Save changes", "Save changes"],
  ["", ""],
  ["a", ""],
  ["😀a", "😀b"],
  ["flaw", "lawn"],
  ["The quick brown fox", "The quick brown fax jumps"],
  ["ＡＢＣ", "abc"],
];

function goldenMatch(match: MemoryMatch): GoldenMatch {
  return { score: match.score, normalizedText: match.normalizedText };
}

function buildGolden(): Golden {
  return {
    normalize: NORMALIZE_INPUTS.map((input) => ({
      input,
      expected: normalizeTranslationMemorySourceText(input),
    })),
    similarity: SIMILARITY_PAIRS.map(([left, right]) => ({
      left,
      right,
      sourceSimilarity: sourceSimilarity(left, right),
      memoryMatchScore: memoryMatchScore(left, right),
    })),
    groups: goldenGroups().map(({ name, sources, queries }) => {
      const index = new MemoryMatchIndex(sources);
      const scan = new MemorySourceScan(sources);
      return {
        name,
        sources,
        queries: queries.map((text) => ({
          text,
          index: goldenMatch(index.bestMatch(text)),
          scan: goldenMatch(scan.bestMatch(text)),
        })),
      };
    }),
  };
}

if (process.env.UPDATE_MEMORY_MATCH_GOLDEN === "1") {
  writeFileSync(GOLDEN_URL, `${JSON.stringify(buildGolden(), null, 1)}\n`);
}

const golden = JSON.parse(readFileSync(GOLDEN_URL, "utf8")) as Golden;

describe("memory match golden cases shared with the Go matcher", () => {
  it("normalizes text as recorded", () => {
    for (const { input, expected } of golden.normalize) {
      expect(normalizeTranslationMemorySourceText(input), JSON.stringify(input)).toBe(expected);
    }
  });

  it("scores similarity as recorded", () => {
    for (const pair of golden.similarity) {
      expect(sourceSimilarity(pair.left, pair.right)).toBe(pair.sourceSimilarity);
      expect(memoryMatchScore(pair.left, pair.right)).toBe(pair.memoryMatchScore);
    }
  });

  it("finds the recorded best match for every query", () => {
    for (const group of golden.groups) {
      const index = new MemoryMatchIndex(group.sources);
      const scan = new MemorySourceScan(group.sources);
      for (const query of group.queries) {
        const label = `${group.name}: ${JSON.stringify(query.text)}`;
        expect(goldenMatch(index.bestMatch(query.text)), label).toEqual(query.index);
        expect(goldenMatch(scan.bestMatch(query.text)), label).toEqual(query.scan);
      }
    }
  });

  it("records cases that reach every part of the matcher", () => {
    const scores = golden.groups.flatMap((group) =>
      group.queries.map((query) => query.index.score),
    );
    expect(scores).toContain(100);
    expect(scores).toContain(99);
    expect(scores).toContain(0);
    expect(scores.some((score) => score >= 50 && score < 99)).toBe(true);
    expect(golden.groups.some((group) => group.sources.length > 64)).toBe(true);
  });
});
