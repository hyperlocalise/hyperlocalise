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
  dueQueryValues,
  duePeriodOf,
  jobMatchesPlan,
  NO_JOB_PLAN_FILTER,
  readDuePeriod,
  withDuePeriod,
} from "./job-plan-filter";

const SYDNEY = "Australia/Sydney";
/** Already 10 June in Sydney (UTC+10), and still 9 June in London. */
const NOW = Date.parse("2026-06-09T20:00:00Z");

describe("dueQueryValues", () => {
  it("turns days into times in the reader's time zone", () => {
    expect(dueQueryValues(["overdue", "none"], NOW, SYDNEY)).toEqual(["overdue", "none"]);
    expect(dueQueryValues(["today"], NOW, SYDNEY)).toEqual([
      "2026-06-09T14:00:00.000Z..2026-06-10T14:00:00.000Z",
    ]);
    expect(dueQueryValues(["today"], NOW, "Europe/London")).toEqual([
      "2026-06-08T23:00:00.000Z..2026-06-09T23:00:00.000Z",
    ]);
    expect(dueQueryValues(["next_7_days"], NOW, SYDNEY)).toEqual([
      "2026-06-09T14:00:00.000Z..2026-06-16T14:00:00.000Z",
    ]);
  });

  it("counts both days of a period, and leaves an open end open", () => {
    expect(dueQueryValues(["2026-06-01..2026-06-02"], NOW, "UTC")).toEqual([
      "2026-06-01T00:00:00.000Z..2026-06-03T00:00:00.000Z",
    ]);
    expect(dueQueryValues(["2026-06-01.."], NOW, "UTC")).toEqual(["2026-06-01T00:00:00.000Z.."]);
    expect(dueQueryValues(["..2026-06-02"], NOW, "UTC")).toEqual(["..2026-06-03T00:00:00.000Z"]);
    expect(dueQueryValues(["soon"], NOW, "UTC")).toEqual([]);
  });

  it("keeps the day whole when the clocks change", () => {
    // Sydney's clocks go forward on 4 October 2026, so that day has 23 hours.
    expect(dueQueryValues(["2026-10-04..2026-10-04"], NOW, SYDNEY)).toEqual([
      "2026-10-03T14:00:00.000Z..2026-10-04T13:00:00.000Z",
    ]);
  });
});

describe("the days of a due date filter", () => {
  it("reads only whole periods the right way round", () => {
    expect(readDuePeriod("2026-06-01..")).toEqual({ from: "2026-06-01" });
    for (const value of ["today", "..", "2026-06-02..2026-06-01", "2026-13-01..", "a..b..c"]) {
      expect(readDuePeriod(value)).toBeNull();
    }
  });

  it("holds one period beside the words", () => {
    const due = withDuePeriod(["overdue", "2026-06-01.."], { from: "2026-07-01" });
    expect(due).toEqual(["overdue", "2026-07-01.."]);
    expect(duePeriodOf(due)).toEqual({ from: "2026-07-01" });
    expect(withDuePeriod(due, { from: "", to: "" })).toEqual(["overdue"]);
  });
});

describe("jobMatchesPlan", () => {
  const job = { locales: ["fr-FR", "de-DE"], dueDate: "2026-06-09T18:00:00Z", status: "running" };
  const matches = (change: Partial<typeof NO_JOB_PLAN_FILTER>, other: object = {}) =>
    jobMatchesPlan({ ...job, ...other }, { ...NO_JOB_PLAN_FILTER, ...change }, NOW, SYDNEY);

  it("takes any of the languages, and needs every field", () => {
    expect(matches({})).toBe(true);
    expect(matches({ locales: ["ja-JP", "de-DE"] })).toBe(true);
    expect(matches({ locales: ["ja-JP"] })).toBe(false);
    expect(matches({ locales: ["de-DE"], due: ["none"] })).toBe(false);
  });

  it("knows overdue, today and no due date", () => {
    expect(matches({ due: ["overdue"] })).toBe(true);
    expect(matches({ due: ["overdue"] }, { status: "succeeded" })).toBe(false);
    expect(matches({ due: ["today"] })).toBe(true);
    expect(matches({ due: ["today"] }, { dueDate: "2026-06-10T14:00:00Z" })).toBe(false);
    expect(matches({ due: ["today"] }, { dueDate: null })).toBe(false);
    expect(matches({ due: ["today", "none"] }, { dueDate: null })).toBe(true);
  });
});
