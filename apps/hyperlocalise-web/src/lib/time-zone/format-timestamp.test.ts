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
  formatRelativeTimestamp,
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
  const now = Date.parse("2026-03-10T05:00:00Z");
  const ago = (ms: number) => new Date(now - ms).toISOString();

  it("counts in the largest unit that fits, in the chosen language", () => {
    expect(formatRelativeTimestamp(ago(0), inPagoPago, now)).toBe("now");
    expect(formatRelativeTimestamp(ago(5 * 60_000), inPagoPago, now)).toBe("5 minutes ago");
    expect(formatRelativeTimestamp(ago(-3 * 3_600_000), inPagoPago, now)).toBe("in 3 hours");
    expect(formatRelativeTimestamp(ago(86_400_000), spanish, now)).toBe("ayer");
    expect(formatRelativeTimestamp(ago(5 * 86_400_000), spanish, now)).toBe("hace 5 días");
  });

  it("doesn't count seconds", () => {
    expect(formatRelativeTimestamp(ago(40_000), inPagoPago, now)).toBe("now");
    expect(formatRelativeTimestamp(ago(-40_000), spanish, now)).toBe("ahora");
  });

  it("keeps counting after a month when asked to", () => {
    const relative = { distant: "relative" } as const;
    expect(formatRelativeTimestamp(ago(-61 * 86_400_000), inPagoPago, now, relative)).toBe(
      "in 2 months",
    );
    expect(formatRelativeTimestamp(ago(400 * 86_400_000), inPagoPago, now, relative)).toBe(
      "last year",
    );
  });

  it("gives the date in the chosen time zone after a month", () => {
    expect(formatRelativeTimestamp("2026-01-05T08:30:00Z", inPagoPago, now)).toBe("Jan 4, 2026");
    expect(formatRelativeTimestamp("2026-01-05T08:30:00Z", spanish, now)).toBe("5 ene 2026");
  });

  it("returns text that is not a date as it is", () => {
    expect(formatRelativeTimestamp("soon", inPagoPago, now)).toBe("soon");
  });
});

describe("formatCompactRelativeTimestamp", () => {
  const intl = createIntl({ locale: "en" });
  const now = Date.parse("2026-08-04T12:00:00.000Z");

  it("formats recent ages in Linear-style units", () => {
    expect(formatCompactRelativeTimestamp(new Date(now - 30_000).toISOString(), intl, now)).toBe(
      "now",
    );
    expect(
      formatCompactRelativeTimestamp(new Date(now - 1 * 60_000).toISOString(), intl, now),
    ).toBe("1m");
    expect(
      formatCompactRelativeTimestamp(new Date(now - 8 * 3_600_000).toISOString(), intl, now),
    ).toBe("8h");
    expect(
      formatCompactRelativeTimestamp(new Date(now - 3 * 86_400_000).toISOString(), intl, now),
    ).toBe("3d");
    expect(
      formatCompactRelativeTimestamp(new Date(now - 8 * 86_400_000).toISOString(), intl, now),
    ).toBe("1w");
    expect(
      formatCompactRelativeTimestamp(new Date(now - 21 * 86_400_000).toISOString(), intl, now),
    ).toBe("3w");
  });

  it("uses the chosen language, and the chosen time zone for an old date", () => {
    const spanish = createIntl({ locale: "es-ES", timeZone: "Pacific/Pago_Pago" });
    expect(formatCompactRelativeTimestamp(new Date(now).toISOString(), spanish, now)).toBe("ahora");
    expect(formatCompactRelativeTimestamp("2026-01-05T08:30:00Z", spanish, now)).toBe("4 ene 2026");
  });
});
