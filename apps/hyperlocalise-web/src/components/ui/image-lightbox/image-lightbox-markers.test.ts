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

import {
  applyMarkerDrag,
  clampMarker,
  isDrawnMarkerTooSmall,
  markerForDrop,
  markerFromPoints,
  MIN_MARKER_PERCENT,
  nudgeMarker,
  pointInRect,
} from "./image-lightbox-markers";

describe("image lightbox markers", () => {
  it("keeps a box inside the image", () => {
    expect(clampMarker({ left: 95, top: -3, width: 10, height: 0 })).toEqual({
      left: 90,
      top: 0,
      width: 10,
      height: MIN_MARKER_PERCENT,
    });
  });

  it("builds a box from two corners in either order", () => {
    expect(markerFromPoints({ x: 60, y: 40 }, { x: 20, y: 10 })).toEqual({
      left: 20,
      top: 10,
      width: 40,
      height: 30,
    });
    expect(isDrawnMarkerTooSmall(markerFromPoints({ x: 5, y: 5 }, { x: 5.2, y: 5.1 }))).toBe(true);
  });

  it("moves a box without leaving the image", () => {
    const start = { left: 10, top: 10, width: 20, height: 10 };
    expect(applyMarkerDrag(start, "move", { x: 5, y: -20 })).toEqual({
      left: 15,
      top: 0,
      width: 20,
      height: 10,
    });
    expect(applyMarkerDrag(start, "move", { x: 200, y: 0 }).left).toBe(80);
  });

  it("resizes from each corner and never inverts", () => {
    const start = { left: 10, top: 10, width: 20, height: 10 };
    expect(applyMarkerDrag(start, "resize-se", { x: 5, y: 5 })).toEqual({
      left: 10,
      top: 10,
      width: 25,
      height: 15,
    });
    expect(applyMarkerDrag(start, "resize-nw", { x: -5, y: -5 })).toEqual({
      left: 5,
      top: 5,
      width: 25,
      height: 15,
    });
    const collapsed = applyMarkerDrag(start, "resize-ne", { x: -50, y: 50 });
    expect(collapsed.left).toBe(10);
    expect(collapsed.width).toBe(MIN_MARKER_PERCENT);
    expect(collapsed.top).toBeCloseTo(20 - MIN_MARKER_PERCENT);
  });

  it("nudges with the arrow keys", () => {
    const marker = { left: 10, top: 10, width: 5, height: 5 };
    expect(nudgeMarker(marker, "ArrowRight", false)?.left).toBe(10.5);
    expect(nudgeMarker(marker, "ArrowUp", true)?.top).toBe(8);
    expect(nudgeMarker(marker, "Enter", false)).toBeNull();
  });

  it("sizes a dropped string's box to its text and keeps it on the image", () => {
    const dropped = markerForDrop({ x: 50, y: 50 }, "Checkout", { width: 800, height: 600 });
    expect(dropped.width).toBeCloseTo(8);
    expect(dropped.height).toBeCloseTo(4);
    expect(dropped.left).toBeCloseTo(46);
    const edge = markerForDrop({ x: 99, y: 99 }, "A much longer call to action label", null);
    expect(edge.left + edge.width).toBeLessThanOrEqual(100);
    expect(edge.top + edge.height).toBeLessThanOrEqual(100);
  });

  it("maps a client point into the element, in percent", () => {
    const rect = { left: 100, top: 50, width: 400, height: 200 };
    expect(pointInRect(rect, 300, 150)).toEqual({ x: 50, y: 50 });
    expect(pointInRect(rect, 0, 1000)).toEqual({ x: 0, y: 100 });
  });
});
