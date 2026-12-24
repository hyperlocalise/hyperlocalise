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

import { firstDayOf, isDatePeriod } from "./date-periods";

describe("firstDayOf", () => {
  const now = new Date(2026, 2, 3, 23, 30);

  it("counts back from today in the person's own calendar, across months", () => {
    expect(firstDayOf("today", now)).toBe("2026-03-03");
    expect(firstDayOf("last_7_days", now)).toBe("2026-02-25");
    expect(firstDayOf("last_30_days", now)).toBe("2026-02-02");
  });

  it("moves on with the day", () => {
    expect(firstDayOf("last_7_days", new Date(2026, 2, 4))).toBe("2026-02-26");
  });

  it("leaves a day, and no day, as they are", () => {
    expect(firstDayOf("2026-01-01", now)).toBe("2026-01-01");
    expect(firstDayOf(undefined, now)).toBeUndefined();
  });
});

describe("isDatePeriod", () => {
  it("knows only the periods", () => {
    expect(isDatePeriod("last_7_days")).toBe(true);
    expect(isDatePeriod("last_9_days")).toBe(false);
    expect(isDatePeriod("toString")).toBe(false);
    expect(isDatePeriod(null)).toBe(false);
  });
});
