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

import { summarizeMetricHistory } from "./metric-history";

const days = (...values: number[]) =>
  values.map((value, index) => ({ date: `2026-09-0${index + 4}`, value }));

describe("summarizeMetricHistory", () => {
  it("distinguishes missing observations from no change", () => {
    expect(summarizeMetricHistory(undefined)).toBeNull();
    expect(summarizeMetricHistory([])).toBeNull();
    expect(summarizeMetricHistory(days(0))).toBeNull();
    expect(summarizeMetricHistory(days(48, 48))?.direction).toBe("same");
  });

  it("compares the first and last day", () => {
    expect(summarizeMetricHistory(days(76000, 75000, 84000))).toEqual({
      direction: "up",
      change: 8000,
      percentage: 8000 / 76000,
    });
    expect(summarizeMetricHistory(days(13100, 12400))?.direction).toBe("down");
  });

  it("uses an absolute change when the first day is zero", () => {
    expect(summarizeMetricHistory(days(0, 6))).toEqual({
      direction: "up",
      change: 6,
      percentage: null,
    });
  });
});
