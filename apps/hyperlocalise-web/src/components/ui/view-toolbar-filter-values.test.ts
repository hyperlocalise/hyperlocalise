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

import { firstDayOf } from "@/lib/time-zone/date-periods";

import {
  activeFiltersOf,
  CUSTOM_DATES_VALUE,
  selectedDatePeriod,
  toggleDatePeriod,
} from "./view-toolbar-filter-values";

describe("activeFiltersOf", () => {
  it("gives one entry per field with a value, and shows a value it has no name for", () => {
    const categories = [
      { id: "status", label: "Status", options: [{ value: "new", label: "New" }] },
      { id: "author", label: "Author", options: [] },
      { id: "type", label: "Type", options: [] },
    ];
    expect(
      activeFiltersOf(categories, { status: ["new"], author: ["u1", "u2"], type: [] }),
    ).toEqual([
      { id: "status", field: "status", fieldLabel: "Status", valueLabel: "New" },
      { id: "author", field: "author", fieldLabel: "Author", valueLabel: "u1, u2" },
    ]);
  });
});

describe("date periods", () => {
  it("names a period, and any days as chosen ones", () => {
    expect(selectedDatePeriod({})).toEqual([]);
    expect(selectedDatePeriod({ from: "last_7_days" })).toEqual(["last_7_days"]);
    expect(selectedDatePeriod({ from: firstDayOf("last_7_days") })).toEqual([CUSTOM_DATES_VALUE]);
    expect(selectedDatePeriod({ to: "2020-01-01" })).toEqual([CUSTOM_DATES_VALUE]);
  });

  it("clears the days when the value that is on is picked again", () => {
    const week = toggleDatePeriod({}, "last_7_days");
    expect(week).toEqual({ from: "last_7_days" });
    expect(toggleDatePeriod(week, "today")).toEqual({ from: "today" });
    expect(toggleDatePeriod(week, "last_7_days")).toEqual({});
    expect(toggleDatePeriod({ to: "2020-01-01" }, CUSTOM_DATES_VALUE)).toEqual({});
  });
});
