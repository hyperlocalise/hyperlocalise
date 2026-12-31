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

import {
  formatCompactRelativeTimestamp,
  formatDay,
  formatDayAndTime,
  formatDistance,
  formatFullDay,
  formatRelativeTimestamp,
  formatTimeZone,
  formatTimestamp,
} from "./format-timestamp";

const plainSpaces = (text: string) => text.replace(/\s+/g, " ");

/** What `UserPreferencesProvider` gives a person who chose this language, clock and time zone. */
const inPagoPago = createIntl({ locale: "en-u-hc-h23", timeZone: "Pacific/Pago_Pago" });
const spanish = createIntl({ locale: "es-ES-u-hc-h23", timeZone: "Asia/Tokyo" });
const twelveHours = createIntl({ locale: "en-u-hc-h12", timeZone: "Asia/Tokyo" });

describe("formatTimestamp", () => {
  it("uses the chosen time zone, clock and language", () => {
    const at = "2026-01-05T08:30:00Z";
    expect(plainSpaces(formatTimestamp(at, inPagoPago))).toBe("Jan 4, 2026, 21:30");
    expect(plainSpaces(formatTimestamp(at, twelveHours))).toBe("Jan 5, 2026, 5:30 PM");
    expect(plainSpaces(formatTimestamp(at, spanish))).toBe("5 ene 2026, 17:30");
  });

  it("returns text that is not a date as it is", () => {
    expect(formatTimestamp("tomorrow", inPagoPago)).toBe("tomorrow");
  });
});

describe("formatRelativeTimestamp", () => {
  // Monday 9:00 in Ho Chi Minh City.
  const now = Date.parse("2026-12-28T02:00:00Z");
  const intl = createIntl({ locale: "en-u-hc-h12", timeZone: "Asia/Ho_Chi_Minh" });
  const german = createIntl({ locale: "de", timeZone: "Asia/Ho_Chi_Minh" });
  const at = (value: string, options?: { inSentence?: boolean }) =>
    plainSpaces(formatRelativeTimestamp(value, intl, now, options));

  it.each([
    ["2026-12-28T01:59:30Z", "Now"],
    ["2026-12-28T01:48:00Z", "12 minutes ago"],
    ["2026-12-28T00:29:00Z", "1 hour ago"],
    ["2026-12-27T17:30:00Z", "8 hours ago"],
    ["2026-12-27T16:30:00Z", "Yesterday, 11:30 PM"],
    ["2026-12-27T02:20:00Z", "Yesterday, 9:20 AM"],
    ["2026-12-26T14:30:00Z", "Dec 26"],
    ["2025-11-04T03:40:00Z", "Nov 4, 2025"],
  ])("counts today, then gives the day: %s is %s", (value, text) => {
    expect(at(value)).toBe(text);
  });

  it.each([
    ["2026-12-28T05:00:00Z", "In 3 hours"],
    ["2026-12-29T02:20:00Z", "Tomorrow, 9:20 AM"],
    ["2026-12-31T10:00:00Z", "Dec 31"],
    ["2027-01-04T10:00:00Z", "Jan 4, 2027"],
  ])("does the same ahead: %s is %s", (value, text) => {
    expect(at(value)).toBe(text);
  });

  it("counts minutes across midnight", () => {
    const midnight = Date.parse("2026-12-27T17:10:00Z");
    expect(formatRelativeTimestamp("2026-12-27T16:50:00Z", intl, midnight)).toBe("20 minutes ago");
  });

  it("starts small in a sentence", () => {
    expect(at("2026-12-27T02:20:00Z", { inSentence: true })).toBe("yesterday, 9:20 AM");
  });

  it("speaks the chosen language, with the month as a word", () => {
    expect(formatRelativeTimestamp("2026-12-27T02:20:00Z", german, now)).toBe("Gestern, 9:20");
    expect(formatRelativeTimestamp("2026-12-12T08:05:00Z", german, now)).toBe("12. Dez.");
    expect(formatTimestamp("2026-12-12T08:05:00Z", german)).toBe("12. Dez. 2026, 15:05");
  });

  it("returns text that is not a date as it is", () => {
    expect(formatRelativeTimestamp("soon", intl, now)).toBe("soon");
  });
});

describe("formatDistance", () => {
  const intl = createIntl({ locale: "en", timeZone: "Asia/Ho_Chi_Minh" });
  const now = Date.parse("2026-12-28T02:00:00Z");
  it.each([
    ["2026-12-28T05:00:00Z", "in 3 hours"],
    ["2026-12-31T16:59:59Z", "in 3 days"],
    ["2026-12-26T14:30:00Z", "2 days ago"],
    ["2027-02-26T02:00:00Z", "in 2 months"],
    ["2025-12-01T02:00:00Z", "last year"],
  ])("counts %s as %s", (value, text) => {
    expect(formatDistance(value, intl, now)).toBe(text);
  });
});

describe("days", () => {
  const now = Date.parse("2026-12-28T02:00:00Z");
  it("reads a day without a time as the same day everywhere", () => {
    expect(formatDay("2026-12-12", inPagoPago, now)).toBe("Dec 12");
    expect(formatFullDay("2026-12-12", inPagoPago)).toBe("Dec 12, 2026");
  });

  it("gives an instant its day in the chosen time zone", () => {
    expect(formatDay("2026-01-01T08:30:00Z", inPagoPago, now)).toBe("Dec 31, 2025");
    expect(plainSpaces(formatDayAndTime("2026-12-31T10:00:00Z", twelveHours, now))).toBe(
      "Dec 31, 7:00 PM",
    );
  });
});

describe("formatTimeZone", () => {
  it.each([
    ["Asia/Ho_Chi_Minh", "Ho Chi Minh (GMT+7)"],
    ["Asia/Saigon", "Ho Chi Minh (GMT+7)"],
    ["America/New_York", "New York (GMT-5)"],
    ["UTC", "UTC"],
  ])("names %s as %s", (timeZone, name) => {
    expect(formatTimeZone("2026-12-28T02:00:00Z", { locale: "en", timeZone })).toBe(name);
  });
});

describe("formatCompactRelativeTimestamp", () => {
  const intl = createIntl({ locale: "en", timeZone: "Asia/Ho_Chi_Minh" });
  const now = Date.parse("2026-12-28T02:00:00Z");

  it.each([
    ["2026-12-28T01:59:30Z", "now"],
    ["2026-12-28T01:48:00Z", "12m"],
    ["2026-12-28T00:29:00Z", "1h"],
    ["2026-12-27T02:20:00Z", "23h"],
    ["2026-12-26T14:30:00Z", "2d"],
    ["2026-12-22T14:30:00Z", "6d"],
    ["2026-12-21T02:00:00Z", "Dec 21"],
    ["2025-11-04T03:40:00Z", "Nov 4, 2025"],
  ])("writes %s as %s", (value, text) => {
    expect(formatCompactRelativeTimestamp(value, intl, now)).toBe(text);
  });
});
