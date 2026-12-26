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

import type { ProjectSourceStringEntry } from "@/api/routes/project/project.schema";

import {
  applySegmentEdits,
  foldEditedSegments,
  isSegmentJoinKey,
  normalizeSegmentEdits,
  SEGMENT_JOIN_MARKER_TAG,
  segmentJoinKey,
  segmentJoinMarker,
  segmentJoinText,
} from "./segment-edits";

const BOLD_OPEN = "\x1eHLOXPH_6F30_1\x1f";
const BOLD_CLOSE = "\x1eHLOXPH_6330_2\x1f";

function entry(
  key: string,
  text: string,
  position: number,
  extra: Partial<ProjectSourceStringEntry> = {},
): ProjectSourceStringEntry {
  return { key, text, context: null, position, ...extra };
}

const paragraphs = [
  entry("word/document.xml#1", "Title", 1),
  entry("word/document.xml#2", "The quick brown fox", 2),
  entry("word/document.xml#3", "jumps over the lazy dog.", 3),
  entry("word/document.xml#4", `First sentence. ${BOLD_OPEN}Second${BOLD_CLOSE} sentence.`, 4, {
    inlineTags: { HLOXPH_6F30_1: "<b>", HLOXPH_6330_2: "</b>" },
  }),
];

const keysAndPositions = (entries: ProjectSourceStringEntry[]) =>
  entries.map(({ key, position }) => [key, position]);

describe("applySegmentEdits", () => {
  it("joins neighbouring paragraphs into one segment with a join marker", () => {
    const keys = ["word/document.xml#2", "word/document.xml#3"];
    const { entries, staleCount } = applySegmentEdits(paragraphs, [
      { kind: "join", keys, texts: ["The quick brown fox", "jumps over the lazy dog."] },
    ]);

    expect(staleCount).toBe(0);
    expect(keysAndPositions(entries)).toEqual([
      ["word/document.xml#1", 1],
      [segmentJoinKey(keys), 2],
      ["word/document.xml#4", 3],
    ]);
    const joined = entries[1]!;
    expect(joined.text).toBe(`The quick brown fox${segmentJoinMarker(1)}jumps over the lazy dog.`);
    expect(joined.inlineTags).toEqual({ HLJNPH_0_1: SEGMENT_JOIN_MARKER_TAG });
    expect(isSegmentJoinKey(joined.key)).toBe(true);
  });

  it("splits a paragraph into span keys, each with only its own inline tags", () => {
    const { entries, staleCount } = applySegmentEdits(paragraphs, [
      {
        kind: "split",
        key: "word/document.xml#4",
        parts: ["First sentence. ", `${BOLD_OPEN}Second${BOLD_CLOSE} sentence.`],
      },
    ]);

    expect(staleCount).toBe(0);
    expect(keysAndPositions(entries)).toEqual([
      ["word/document.xml#1", 1],
      ["word/document.xml#2", 2],
      ["word/document.xml#3", 3],
      ["word/document.xml#4#srx.0", 4],
      ["word/document.xml#4#srx.1", 5],
    ]);
    expect(entries[3]!.inlineTags).toBeUndefined();
    expect(entries[4]!.inlineTags).toEqual({ HLOXPH_6F30_1: "<b>", HLOXPH_6330_2: "</b>" });
  });

  it("re-splits a paragraph that SRX already split, and joins it whole with one part", () => {
    const srxSplit = [
      entry("md.p", "Intro", 1),
      entry("md.p.2#srx.0", "One. ", 2),
      entry("md.p.2#srx.1", "Two. ", 3),
      entry("md.p.2#srx.2", "Three.", 4),
    ];

    const resplit = applySegmentEdits(srxSplit, [
      { kind: "split", key: "md.p.2", parts: ["One. Two. ", "Three."] },
    ]);
    expect(resplit.entries.map((e) => [e.key, e.text])).toEqual([
      ["md.p", "Intro"],
      ["md.p.2#srx.0", "One. Two. "],
      ["md.p.2#srx.1", "Three."],
    ]);

    const whole = applySegmentEdits(srxSplit, [
      { kind: "split", key: "md.p.2", parts: ["One. Two. Three."] },
    ]);
    expect(whole.entries.map((e) => [e.key, e.text, e.position])).toEqual([
      ["md.p", "Intro", 1],
      ["md.p.2", "One. Two. Three.", 2],
    ]);
  });

  it("skips an edit whose paragraphs changed or are gone, and keeps the rest", () => {
    const { entries, staleCount } = applySegmentEdits(paragraphs, [
      {
        kind: "join",
        keys: ["word/document.xml#2", "word/document.xml#3"],
        texts: ["Old", "text"],
      },
      { kind: "split", key: "word/document.xml#9", parts: ["Gone ", "paragraph"] },
      { kind: "split", key: "word/document.xml#1", parts: ["Ti", "tle"] },
    ]);

    expect(staleCount).toBe(2);
    expect(entries.map((e) => e.key)).toEqual([
      "word/document.xml#1#srx.0",
      "word/document.xml#1#srx.1",
      "word/document.xml#2",
      "word/document.xml#3",
      "word/document.xml#4",
    ]);
  });

  it("does not apply two edits to the same paragraph", () => {
    const { entries, staleCount } = applySegmentEdits(paragraphs, [
      { kind: "split", key: "word/document.xml#2", parts: ["The quick ", "brown fox"] },
      {
        kind: "join",
        keys: ["word/document.xml#2", "word/document.xml#3"],
        texts: ["The quick brown fox", "jumps over the lazy dog."],
      },
    ]);

    expect(staleCount).toBe(1);
    expect(entries.some((e) => isSegmentJoinKey(e.key))).toBe(false);
  });

  it("returns the entries as they are without edits", () => {
    expect(applySegmentEdits(paragraphs, []).entries).toEqual(paragraphs);
  });
});

describe("segment join helpers", () => {
  it("matches the Go key and marker format", () => {
    expect(segmentJoinKey(["a#1", "a#2"])).toBe("a#1#join.a#2");
    expect(segmentJoinText(["A", "B", "C"])).toBe("A\x1eHLJNPH_0_1\x1fB\x1eHLJNPH_0_2\x1fC");
    expect(isSegmentJoinKey("word/document.xml#3")).toBe(false);
  });

  it("reads saved edits and drops what it cannot read", () => {
    expect(normalizeSegmentEdits(null)).toEqual([]);
    expect(normalizeSegmentEdits([{ kind: "split", key: "a", parts: [] }])).toEqual([]);
    expect(normalizeSegmentEdits([{ kind: "split", key: "a", parts: ["x"] }])).toEqual([
      { kind: "split", key: "a", parts: ["x"] },
    ]);
  });
});

describe("foldEditedSegments", () => {
  const joinKey = segmentJoinKey(["md.p", "md.p.2"]);
  const sources = {
    [joinKey]: segmentJoinText(["The quick brown fox", "jumps."]),
    "md.p.3#srx.0": "First sentence. ",
    "md.p.3#srx.1": "Second sentence.",
  };

  it("gives each paragraph of a joined or split segment its own value", () => {
    expect(
      foldEditedSegments(
        {
          "md.h1": "Titre",
          [joinKey]: `Le vif renard ${segmentJoinMarker(1)} saute.`,
          "md.p.3#srx.0": "Première phrase. ",
          "md.p.3#srx.1": "Deuxième phrase.",
        },
        sources,
      ),
    ).toEqual({
      "md.h1": "Titre",
      "md.p": "Le vif renard",
      "md.p.2": "saute.",
      "md.p.3": "Première phrase. Deuxième phrase.",
    });
  });

  it("leaves out a join that lost its marker and a split with a part untranslated", () => {
    expect(
      foldEditedSegments(
        { [joinKey]: "Le vif renard saute.", "md.p.3#srx.0": "Première phrase. " },
        sources,
      ),
    ).toEqual({});
  });

  it("ignores segments the file no longer has", () => {
    expect(
      foldEditedSegments(
        {
          "md.p.3": "Nouveau texte.",
          "md.p.3#srx.0": "Ancienne phrase. ",
          "md.p.3#srx.1": "Autre phrase.",
          [joinKey]: segmentJoinText(["Vieux", "texte"]),
        },
        {},
      ),
    ).toEqual({ "md.p.3": "Nouveau texte." });
  });

  it("restores the space a part starts with, and keeps a part that is only space", () => {
    expect(
      foldEditedSegments(
        { "md.p#srx.0": "Un.", "md.p#srx.1": "Deux." },
        { "md.p#srx.0": "One.", "md.p#srx.1": " Two.", "md.p#srx.2": "\n" },
      ),
    ).toEqual({ "md.p": "Un. Deux.\n" });
  });
});
