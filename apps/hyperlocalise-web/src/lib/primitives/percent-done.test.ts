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
import { createIntl } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { formatPercentDone, percentDone, percentOf } from "./percent-done";

describe("percentDone", () => {
  it.each([
    [0, 0],
    [0.01, "<1"],
    [0.99, "<1"],
    [1, 1],
    [97.36, 97],
    [99.6, 99],
    [99.99, 99],
    [100, 100],
    [100 - 1e-12, 100],
    [120, 100],
    [-4, 0],
    [Number.NaN, 0],
  ])("reads %d as %s", (percent, expected) => {
    expect(percentDone(percent)).toBe(expected);
  });

  it("keeps whole percents whole", () => {
    for (let done = 0; done <= 100; done += 1) {
      expect(percentDone(percentOf(done, 100))).toBe(done);
    }
  });

  it("takes work without a size", () => {
    expect(percentOf(0, 0)).toBe(0);
  });
});

describe("formatPercentDone", () => {
  it("writes the sign as the language does", () => {
    const en = createIntl({ locale: "en" });
    const de = createIntl({ locale: "de" });
    expect(formatPercentDone(en, 99.6)).toBe("99%");
    expect(formatPercentDone(en, 0.4)).toBe("<1%");
    expect(formatPercentDone(de, 0.4)).toBe("<1\u00a0%");
  });
});
