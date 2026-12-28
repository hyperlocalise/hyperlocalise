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
import { expect, it } from "vite-plus/test";

import {
  memoryMatchBandRange,
  parseMemoryMatchRange,
  parseMemoryMatchScore,
  selectedMemoryMatchBand,
} from "./memory-match-range";

it("knows a band by its scores, and any others as typed ones", () => {
  expect(selectedMemoryMatchBand({})).toEqual([]);
  expect(selectedMemoryMatchBand(memoryMatchBandRange("95-99"))).toEqual(["95-99"]);
  expect(selectedMemoryMatchBand({ from: 85, to: 99 })).toEqual(["custom"]);
  expect(selectedMemoryMatchBand({ from: 101 })).toEqual(["custom"]);
  expect(memoryMatchBandRange("custom")).toEqual({});
});

it("reads only scores that a match can have", () => {
  expect(parseMemoryMatchScore(" ")).toBeUndefined();
  expect(parseMemoryMatchScore(" 50 ")).toBe(50);
  expect(parseMemoryMatchScore("101")).toBe(101);
  for (const typed of ["8", "49", "102", "85.5", "-85", "1e2", "85%"]) {
    expect(parseMemoryMatchScore(typed), typed).toBeNull();
  }
});

it("waits for both scores, and takes them in either order", () => {
  expect(parseMemoryMatchRange({ from: "", to: "" })).toEqual({});
  expect(parseMemoryMatchRange({ from: "80", to: "" })).toEqual({ from: 80 });
  expect(parseMemoryMatchRange({ from: "80", to: "9" })).toBeNull();
  expect(parseMemoryMatchRange({ from: "90", to: "80" })).toEqual({ from: 80, to: 90 });
});
