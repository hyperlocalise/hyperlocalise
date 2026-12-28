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
import type { VideoTextElement } from "@/lib/projects/files/video-refinements";
import {
  isAtMoment,
  markLines,
  videoMoments,
  videoTextLonger,
  videoTextState,
} from "./video-text-state";

function element(change: Partial<VideoTextElement> = {}): VideoTextElement {
  return {
    id: "title",
    timestamp: 2,
    text: "Welcome",
    replacement: "",
    keepOriginal: false,
    ...change,
  };
}
const madeWith = { text: "Welcome", replacement: "Willkommen", keepOriginal: false };

describe("videoTextState", () => {
  it("needs an update until the video was made with the wording", () => {
    expect(videoTextState(element())).toBe("adapted");
    expect(videoTextState(element({ replacement: "Willkommen" }))).toBe("outdated");
    expect(videoTextState(element({ keepOriginal: true }))).toBe("outdated");
    expect(videoTextState(element({ replacement: "Willkommen", madeWith }))).toBe("unchecked");
    expect(videoTextState(element({ replacement: "Hallo", madeWith }))).toBe("outdated");
    expect(videoTextState(element({ madeWith }))).toBe("outdated");
  });
  it("ignores the replacement of a text that stays as it is", () => {
    const kept = { ...madeWith, keepOriginal: true };
    expect(
      videoTextState(element({ keepOriginal: true, replacement: "Hallo", madeWith: kept })),
    ).toBe("unchecked");
  });
});

describe("videoTextLonger", () => {
  it("says how much longer a translation is, but not for a text that stays as it is", () => {
    const long = { text: "Welcome", replacement: "Herzlich willkommen" };
    expect(videoTextLonger(element(long))).toBeGreaterThan(1);
    expect(videoTextLonger(element({ ...long, keepOriginal: true }))).toBeNull();
    expect(videoTextLonger(element({ replacement: "Hallo" }))).toBeNull();
  });
});

describe("the moments of a video", () => {
  it("groups texts of the same moment", () => {
    const moments = videoMoments([
      element({ id: "a", timestamp: 2 }),
      element({ id: "b", timestamp: 2.1 }),
      element({ id: "c", timestamp: 6 }),
    ]);
    expect(moments.map(({ first, elements }) => [first, elements.length])).toEqual([
      [0, 2],
      [2, 1],
    ]);
  });
  it("shows a frame only near its moment", () => {
    expect(isAtMoment(element(), 2.1)).toBe(true);
    expect(isAtMoment(element(), 2.5)).toBe(false);
  });
  it("moves marks that are close together to other lines", () => {
    expect(markLines([0, 0.02, 0.5], 0.1, 3)).toEqual([0, 1, 0]);
    expect(markLines([0, 0.01, 0.02, 0.03], 0.1, 3)).toEqual([0, 1, 2, 0]);
  });
});
