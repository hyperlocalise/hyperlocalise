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

import { formatAdded } from "./dictionary-word-popover";

describe("formatAdded", () => {
  // Eleven hours behind UTC all year: January 1 there starts at 11:00 UTC.
  const intl = createIntl({ locale: "en", messages: {}, timeZone: "Pacific/Pago_Pago" });
  const now = Date.parse("2026-01-02T02:00:00Z");

  it("counts today and yesterday in the chosen time zone", () => {
    expect(formatAdded("2026-01-01T11:00:00Z", now, intl)).toBe("15 hours ago");
    expect(formatAdded("2026-01-01T10:59:00Z", now, intl)).toBe("Yesterday");
  });

  it("adds the year when the day there was in another year", () => {
    expect(formatAdded("2025-12-31T10:59:00Z", now, intl)).toBe("Dec 30, 2025");
    expect(formatAdded("2026-01-01T11:00:00Z", now + 5 * 86_400_000, intl)).toBe("Jan 1");
  });
});
