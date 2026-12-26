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

import { closeUp } from "./close-up";

const picture = { width: 1200, height: 800 };

/** Where a point of the picture lands in the frame, as shares of the frame. */
function placed(
  size: { width: number; height: number },
  view: ReturnType<typeof closeUp>,
  frame: number,
  point: { x: number; y: number },
) {
  const width = view.width / 100;
  const height = (width * size.height) / size.width / frame;
  return {
    x: view.x / 100 + (point.x - view.x / 100) * width,
    y: view.y / 100 + (point.y - view.y / 100) * height,
  };
}

describe("closeUp", () => {
  it("shows the whole width from the top without a marker", () => {
    expect(closeUp({ width: 400, height: 900 }, null)).toEqual({ width: 100, x: 50, y: 0 });
  });

  it("fills the frame with a flat picture", () => {
    expect(closeUp({ width: 1200, height: 400 }, null).width).toBeCloseTo(200);
  });

  it("moves in on a small marker, but not so far that the picture is lost", () => {
    expect(closeUp(picture, { left: 50, top: 50, width: 2, height: 2 }).width).toBeCloseTo(
      333.3,
      0,
    );
  });

  it("shows the whole picture for a marker that covers most of it", () => {
    const view = closeUp(picture, { left: 5, top: 5, width: 90, height: 90 });
    expect(view.width).toBe(100);
    expect(view.x).toBe(50);
  });

  it.each([
    ["one line", 0.37],
    ["full height", 2 / 3],
  ])("keeps the marked place in a frame of %s, wherever it is", (_, frame) => {
    for (const size of [picture, { width: 390, height: 2400 }, { width: 1600, height: 900 }]) {
      for (const left of [0, 20, 45, 92]) {
        for (const top of [0, 20, 45, 96]) {
          const marker = { left, top, width: 8, height: 4 };
          const center = { x: (left + 4) / 100, y: (top + 2) / 100 };
          const at = placed(size, closeUp(size, marker), frame, center);
          expect(at.x).toBeGreaterThan(0);
          expect(at.x).toBeLessThan(1);
          expect(at.y).toBeGreaterThan(0);
          expect(at.y).toBeLessThan(1);
        }
      }
    }
  });
});
