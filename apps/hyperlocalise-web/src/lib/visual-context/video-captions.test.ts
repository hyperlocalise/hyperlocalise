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

import type { ContentEditorVisualContextAsset } from "@/packages/strings/describing-strings/visual-context";
import type { ProjectCaptureVideoCue } from "@/packages/screenshots/describing-screenshots/capture";

import { listVideoCaptures, plainCueText, videoCaptionLines, videoCuesAt } from "./video-captions";
import {
  formatVideoTime,
  parseVideoTime,
} from "@/packages/screenshots/describing-screenshots/video-time";

function cue(
  key: string,
  startMs: number,
  endMs: number,
  overrides: Partial<ProjectCaptureVideoCue> = {},
): ProjectCaptureVideoCue {
  return {
    key,
    translationKeyId: key,
    startMs,
    endMs,
    sourceText: "Hello",
    targetText: null,
    ...overrides,
  };
}

function asset(
  overrides: Partial<ContentEditorVisualContextAsset> = {},
): ContentEditorVisualContextAsset {
  return {
    captureId: "capture-1",
    revisionId: "revision-1",
    revision: 1,
    mediaType: "video",
    source: "upload",
    screenId: "tour",
    title: "Tour",
    locale: "en",
    viewport: { width: 1280, height: 720 },
    variant: "default",
    imageUrl: null,
    fallbackImageUrl: null,
    durationMs: 10_000,
    occurrences: [{ kind: "video_range", startMs: 0, endMs: 1000 }],
    ...overrides,
  };
}

describe("listVideoCaptures", () => {
  it("keeps recordings that show or caption the string, one per screen", () => {
    const captioned = asset({ captureId: "b", screenId: "b", occurrences: [] });
    captioned.captionSourcePath = "tour.srt";
    const listed = listVideoCaptures([
      asset({ captureId: "branch" }),
      asset({ captureId: "main" }),
      captioned,
      asset({ captureId: "c", screenId: "c", occurrences: [] }),
      asset({ captureId: "d", screenId: "d", mediaType: "html" }),
    ]);
    expect(listed.map((item) => item.captureId)).toEqual(["branch", "b"]);
  });
});

describe("videoCuesAt", () => {
  it("returns every overlapping cue and drops a cue at its end", () => {
    const cues = [cue("a", 0, 1000), cue("b", 500, 1500)];
    expect(videoCuesAt(cues, 499).map((item) => item.key)).toEqual(["a"]);
    expect(videoCuesAt(cues, 500).map((item) => item.key)).toEqual(["a", "b"]);
    expect(videoCuesAt(cues, 1000).map((item) => item.key)).toEqual(["b"]);
    expect(videoCuesAt(cues, 1500)).toEqual([]);
  });
});

describe("videoCaptionLines", () => {
  const base = {
    sourcePath: "tour.srt",
    mode: "target" as const,
    activeKey: "srt.0001",
    sourceText: "Hello",
    targetText: "Bonjour (draft)",
    sourceLocale: "en",
    targetLocale: "fr",
  };
  const repeated = [
    cue("srt.0001", 0, 1000, { targetText: "Bonjour" }),
    cue("srt.0002", 0, 1000, { targetText: "Salut" }),
  ];

  it("shows the draft only on the edited cue when another cue repeats its source", () => {
    expect(videoCaptionLines({ ...base, cues: repeated })).toEqual([
      { key: "srt.0001", text: "Bonjour (draft)", locale: "fr", isActive: true },
      { key: "srt.0002", text: "Salut", locale: "fr", isActive: false },
    ]);
  });

  it("uses loaded strings before saved text, and the source for an empty translation", () => {
    const lookup = (key: string, path?: string) =>
      key === "srt.0002" && path === "tour.srt"
        ? { sourceText: "Hello", targetText: "Coucou" }
        : undefined;
    const lines = videoCaptionLines({ ...base, targetText: "", cues: repeated, lookup });
    expect(lines.map(({ text, locale }) => [text, locale])).toEqual([
      ["Hello", "en"],
      ["Coucou", "fr"],
    ]);
  });

  it("shows the source or nothing when asked", () => {
    const lines = videoCaptionLines({ ...base, mode: "source", cues: repeated });
    expect(lines.map((line) => line.text)).toEqual(["Hello", "Hello"]);
    expect(videoCaptionLines({ ...base, mode: "off", cues: repeated })).toEqual([]);
  });
});

describe("plainCueText", () => {
  it("removes styling tags and decodes entities, and keeps other text", () => {
    expect(plainCueText("<v Anna>Hi <i>there</i></v> <00:01.000>you")).toBe("Hi there you");
    expect(plainCueText('<font color="red">A &amp; B</font>')).toBe("A & B");
    expect(plainCueText("&amp;lt; and 1 < 2 > 0 {name}")).toBe("&lt; and 1 < 2 > 0 {name}");
  });
});

describe("video times", () => {
  it.each([
    [0, "0:00.0"],
    [5200, "0:05.2"],
    [65_000, "1:05.0"],
    [3_661_900, "1:01:01.9"],
  ])("formats %i and reads it back", (ms, text) => {
    expect(formatVideoTime(ms)).toBe(text);
    expect(parseVideoTime(text)).toBe(ms);
  });

  it("refuses text that is not a time", () => {
    expect(["", "abc", "1:75", "-1", "1:2:3:4"].map(parseVideoTime)).toEqual(
      Array.from({ length: 5 }, () => null),
    );
    expect(parseVideoTime("7,5")).toBe(7500);
  });
});
