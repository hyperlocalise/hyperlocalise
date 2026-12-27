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

import { USER_WEEK_STARTS } from "@/lib/database/schema/user-preferences";
import { REPORT_WEEK_STARTS } from "@/packages/reports/measuring-work/report-units";

import { languageWeekStart, WEEK_DAYS, weekDayName } from "./week-start";

describe("week start", () => {
  it("names each day in the person's language", () => {
    const english = createIntl({ locale: "en", timeZone: "Pacific/Pago_Pago" });
    expect(WEEK_DAYS.map((day) => weekDayName(english, day))).toEqual([
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
      "Sunday",
    ]);
    expect(weekDayName(createIntl({ locale: "de-DE", onError: () => {} }), "sunday")).toBe(
      "Sonntag",
    );
  });

  it("gives the language's own day, also when the locale carries a chosen one", () => {
    expect(languageWeekStart("en")).toBe("sunday");
    expect(languageWeekStart("en-u-fw-mon-hc-h23")).toBe("sunday");
    expect(languageWeekStart("de-DE")).toBe("monday");
  });

  it("offers the days that the account and Reports accept", () => {
    expect(USER_WEEK_STARTS).toEqual(["auto", ...WEEK_DAYS]);
    expect(REPORT_WEEK_STARTS).toEqual(WEEK_DAYS);
  });
});
