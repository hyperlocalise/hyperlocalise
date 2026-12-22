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

import { formatCompactRelativeTimestamp } from "./workspace-files-shared";

const intl = createIntl({ locale: "en", messages: {} });

describe("formatCompactRelativeTimestamp", () => {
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
    expect(formatCompactRelativeTimestamp("2026-01-05T08:30:00Z", spanish, now)).toBe("4/1/2026");
  });

  it("returns an em dash for missing values", () => {
    expect(formatCompactRelativeTimestamp(null, intl, now)).toBe("—");
  });
});
