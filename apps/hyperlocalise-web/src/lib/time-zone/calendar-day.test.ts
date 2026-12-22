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
  calendarDay,
  calendarDaysBetween,
  displayTimeZone,
  endOfCalendarDay,
} from "./calendar-day";

describe("displayTimeZone", () => {
  it("uses the person's preference, or else the browser's zone", () => {
    expect(displayTimeZone({ timeZone: "Asia/Tokyo" })).toBe("Asia/Tokyo");
    expect(displayTimeZone({})).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });
});

describe("calendarDay", () => {
  it.each([
    ["Pacific/Kiritimati", "2031-01-06"],
    ["UTC", "2031-01-05"],
    ["Pacific/Pago_Pago", "2031-01-05"],
  ])("gives the day of an instant in %s", (timeZone, day) => {
    expect(calendarDay("2031-01-05T11:30:00Z", timeZone)).toBe(day);
  });
});

describe("calendarDaysBetween", () => {
  const from = "2031-01-05T20:00:00Z";

  it("counts the days of the given zone", () => {
    expect(calendarDaysBetween(from, "2031-01-06T01:00:00Z", "UTC")).toBe(1);
    expect(calendarDaysBetween(from, "2031-01-06T01:00:00Z", "Asia/Tokyo")).toBe(0);
    expect(calendarDaysBetween(from, "2031-01-05T14:00:00Z", "UTC")).toBe(0);
    expect(calendarDaysBetween(from, "2031-01-05T14:00:00Z", "Asia/Tokyo")).toBe(-1);
  });

  it("counts whole days across a clock change", () => {
    // Clocks in New York go forward on 9 March 2031.
    expect(
      calendarDaysBetween("2031-03-08T17:00:00Z", "2031-03-10T04:30:00Z", "America/New_York"),
    ).toBe(2);
  });
});

describe("endOfCalendarDay", () => {
  it.each([
    ["UTC", "2031-01-05T23:59:59.000Z"],
    ["Asia/Tokyo", "2031-01-05T14:59:59.000Z"],
    ["America/Los_Angeles", "2031-01-06T07:59:59.000Z"],
  ])("ends the day at 23:59:59 in %s", (timeZone, instant) => {
    expect(endOfCalendarDay("2031-01-05", timeZone)).toBe(instant);
    expect(calendarDay(instant, timeZone)).toBe("2031-01-05");
  });

  it("ends the day of a clock change at the offset it ends with", () => {
    expect(endOfCalendarDay("2031-03-09", "America/New_York")).toBe("2031-03-10T03:59:59.000Z");
  });
});
