"use client";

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
import type { SoundPeaks } from "@/lib/primitives/media/sound-peaks";
import {
  MAX_VIDEO_TEXT_ELEMENTS,
  type VideoRefinements,
  type VideoTextElement,
} from "@/lib/projects/files/video-refinements";

// Inside the page: Chrome can't seek in a video that comes through the mock server of Storybook.
import sampleVideoDe from "./video-sample-de.webm?inline";
import sampleVideoEn from "./video-sample-en.webm?inline";

/** An ad of 12 seconds with three scenes, which need no server and no H.264 in the browser. */
export const SAMPLE_VIDEO_EN = sampleVideoEn;
export const SAMPLE_VIDEO_DE = sampleVideoDe;

/** `box` is left, top, width and height in hundredths of the picture. */
function sampleText(
  id: string,
  timestamp: number,
  text: string,
  [x, y, width, height]: [number, number, number, number],
  change: Partial<VideoTextElement> = {},
): VideoTextElement {
  return {
    id,
    timestamp,
    text,
    bounds: { x: x / 100, y: y / 100, width: width / 100, height: height / 100 },
    replacement: "",
    keepOriginal: false,
    ...change,
  };
}

const made = (text: string, replacement: string, keepOriginal = false) => ({
  replacement,
  keepOriginal,
  madeWith: { text, replacement, keepOriginal },
});

export const sampleVideoRefinements: VideoRefinements = {
  preserveSpeech: false,
  voice: "Warm and unhurried",
  background: "",
  elements: [
    sampleText("brand", 2, "NORTHWIND", [5.5, 12, 20, 8], made("NORTHWIND", "", true)),
    sampleText(
      "headline",
      2,
      "Gifts that go the distance",
      [5.5, 28.5, 65, 11],
      made("Gifts that go the distance", "Geschenke mit Ausdauer"),
    ),
    sampleText("product", 6, "The Summit Parka", [5.5, 20.5, 52, 12.5]),
    sampleText("price", 6, "From €129", [5.5, 46, 22, 9], {
      ...made("From €129", "Ab 192 €"),
      replacement: "Ab 129 €",
    }),
    sampleText(
      "offer",
      10,
      "Offer ends December 24",
      [18, 24, 64, 11],
      made("Offer ends December 24", "Das Angebot ist gültig bis zum 24. Dezember"),
    ),
    sampleText("button", 10, "Shop now", [31, 55.5, 38, 14], made("Shop now", "Jetzt kaufen")),
  ],
};

const LEGAL = Array.from(
  { length: 6 },
  () =>
    "Offer valid until December 31 in participating stores and online, while stocks last, and not together with other offers. ",
).join("");

/** Texts that real videos have and tidy samples don't, to look for what breaks. */
export const worstVideoRefinements: VideoRefinements = {
  ...sampleVideoRefinements,
  elements: [
    sampleText("top-edge", 0, "Notification settings", [0, 0, 34, 6], {
      replacement: "Benachrichtigungseinstellungen",
    }),
    sampleText("right-edge", 0, "™", [98, 1, 2, 3]),
    sampleText(
      "url",
      0.3,
      "https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments",
      [4, 12, 60, 4],
      {
        replacement:
          "https://example.com/de/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=kommentare",
      },
    ),
    sampleText("unreadable", 0.6, "", [70, 12, 12, 5]),
    sampleText("small", 0.9, "New", [10, 24, 4, 4], made("New", "Neu")),
    // The text of a card is found together with the small texts on it.
    sampleText("card", 0.9, "New\nShip in every language\nStart now", [6, 20, 74, 60], {
      replacement: "Neu\nIn jeder Sprache liefern\nJetzt starten",
    }),
    sampleText("vietnamese", 5, "Đặng Thị Ngọc Hân: Ưu đãi đặc biệt", [8, 34, 40, 6], {
      replacement: "Đặng Thị Ngọc Hân: Sonderangebot",
    }),
    sampleText("arabic", 5, "نور الهدى عبد الرحمن (مديرة التوطين)", [8, 44, 40, 6]),
    sampleText("markup", 5, "<b>25%</b> off for {count} & more", [8, 54, 40, 6], {
      replacement: "<b>25 %</b> Rabatt für {count} & mehr",
    }),
    // Added by hand, so nobody knows where it is.
    { ...sampleText("by-hand", 9, "Only today", [0, 0, 0, 0]), bounds: undefined },
    sampleText("legal", 12, LEGAL, [4, 90, 92, 10], { replacement: LEGAL }),
  ],
};

/** As many texts as one video can have, all close together. */
export const crowdedVideoRefinements: VideoRefinements = {
  ...sampleVideoRefinements,
  elements: Array.from({ length: MAX_VIDEO_TEXT_ELEMENTS }, (_, index) =>
    sampleText(
      `line-${index}`,
      1 + index * 0.4,
      `Line ${index + 1}`,
      [10, 40, 40, 10],
      index % 3 ? made(`Line ${index + 1}`, `Zeile ${index + 1}`) : { replacement: "Zeile" },
    ),
  ),
};

/** Speech as it looks in a wave: syllables, and silence between the sentences. */
export function sampleSpeech(
  duration: number,
  sentences: readonly (readonly [start: number, end: number])[],
): SoundPeaks {
  const peaks = Array.from({ length: Math.ceil(duration * 50) }, (_, index) => {
    const time = index / 50;
    if (!sentences.some(([start, end]) => time >= start && time < end)) return 0;
    const syllable = Math.abs(Math.sin(time * 9.4));
    const stress = 0.55 + 0.45 * Math.sin(time * 2.3 + 1);
    return 0.08 + 0.9 * syllable * stress;
  });
  return { peaks, duration };
}

export const SAMPLE_SPEECH_EN = sampleSpeech(12, [
  [0.7, 3],
  [4.5, 8.2],
  [8.7, 11.1],
]);
export const SAMPLE_SPEECH_DE = sampleSpeech(12, [
  [0.7, 3.2],
  [4.5, 7.9],
  [8.7, 11.9],
]);
