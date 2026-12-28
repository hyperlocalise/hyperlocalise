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
import type { ImageTextLayers, ImageTextRegion } from "@/lib/projects/files/image-text-layers";

export const sampleImageText: ImageTextLayers = {
  version: 1,
  sourceHash: "sample",
  revision: "00000000-0000-4000-8000-000000000001",
  extractedAt: "2026-12-01T00:00:00.000Z",
  regions: [
    {
      id: "headline",
      text: "Ship in every language",
      bounds: { x: 0.07, y: 0.32, width: 0.7, height: 0.13 },
      translations: { de: { text: "In jeder Sprache liefern", instructions: "" } },
    },
    {
      id: "button",
      text: "Start now",
      bounds: { x: 0.08, y: 0.63, width: 0.28, height: 0.14 },
      translations: {},
    },
  ],
};

const LEGAL = Array.from(
  { length: 12 },
  () =>
    "Offer valid until December 31 in participating stores and online, while stocks last, and not together with other offers. ",
).join("");

/** `box` is left, top, width and height in hundredths of the image. */
function worstRegion(
  id: string,
  text: string,
  [x, y, width, height]: [number, number, number, number],
  de?: Partial<ImageTextRegion["translations"][string]>,
): ImageTextRegion {
  return {
    id,
    text,
    bounds: { x: x / 100, y: y / 100, width: width / 100, height: height / 100 },
    translations: de ? { de: { text: "", instructions: "", ...de } } : {},
  };
}

/** Texts that real images have and tidy samples don't, to look for what breaks. */
export const worstImageText: ImageTextLayers = {
  ...sampleImageText,
  regions: [
    worstRegion("top-edge", "Notification settings", [0, 0, 34, 6], {
      text: "Benachrichtigungseinstellungen",
      status: "mismatch",
      targetText: "Benachrichtigungs-einstelungen",
    }),
    worstRegion("right-edge", "™", [98, 1, 2, 3]),
    worstRegion(
      "url",
      "https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments",
      [4, 12, 60, 4],
      {
        text: "https://example.com/de/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=kommentare",
        status: "verified",
      },
    ),
    worstRegion("unreadable", "", [70, 12, 12, 5]),
    worstRegion("small", "New", [10, 24, 4, 4], { text: "Neu" }),
    // The text of a card is found together with the small texts on it.
    worstRegion("card", "New\nShip in every language\nStart now", [6, 20, 74, 60], {
      text: "Neu\nIn jeder Sprache liefern\nJetzt starten",
      instructions:
        "Keep the brand name in English, use the formal form, and never break the line between the number and the percent sign",
    }),
    worstRegion("vietnamese", "Đặng Thị Ngọc Hân: Ưu đãi đặc biệt", [8, 34, 40, 6], {
      text: "Đặng Thị Ngọc Hân: Sonderangebot",
    }),
    worstRegion("arabic", "نور الهدى عبد الرحمن (مديرة التوطين)", [8, 44, 40, 6]),
    worstRegion("markup", "<b>25%</b> off for {count} & more", [8, 54, 40, 6], {
      text: "<b>25 %</b> Rabatt für {count} & mehr",
      status: "mismatch",
      targetText: "25 % Rabatt für {count} & mehr",
    }),
    worstRegion("legal", LEGAL, [4, 90, 92, 10], { text: LEGAL }),
  ],
};

/** As many texts as one image can have. */
export const hundredImageTexts: ImageTextLayers = {
  ...sampleImageText,
  regions: Array.from({ length: 100 }, (_, index) =>
    worstRegion(
      `cell-${index}`,
      `Cell ${index + 1}`,
      [2 + (index % 10) * 9.6, 5 + Math.floor(index / 10) * 9.4, 8, 4],
      { text: `Zelle ${index + 1}` },
    ),
  ),
};
