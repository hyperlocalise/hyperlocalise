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

import { pixelRectToPercentMarkers } from "./visual-context";

describe("pixelRectToPercentMarkers", () => {
  it("converts pixel coordinates to percentages", () => {
    expect(
      pixelRectToPercentMarkers({
        width: 400,
        height: 800,
        left: 40,
        top: 80,
        widthPx: 120,
        heightPx: 40,
      }),
    ).toEqual({
      left: 10,
      top: 10,
      width: 30,
      height: 5,
    });
  });

  it("returns null when screenshot dimensions are missing", () => {
    expect(
      pixelRectToPercentMarkers({
        width: null,
        height: 800,
        left: 10,
        top: 10,
        widthPx: 20,
        heightPx: 20,
      }),
    ).toBeNull();
  });
});
