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

import { lint } from "../test/lint.ts";

const rule = "one-date-look";

describe("hyperlocalise/one-date-look", () => {
  it.each([
    `intl.formatDate(at)`,
    `intl.formatDate(at, { dateStyle: "medium" })`,
    `intl.formatDate(at, { month: "short", day: "numeric" })`,
    `intl.formatDate(at, options)`,
    `intl.formatTime(at)`,
    `intl.formatRelativeTime(-2, "day")`,
    `<FormattedDate value={at} dateStyle="medium" />`,
  ])("reports %s", (code) => {
    expect(lint(rule, `const a = ${code};`)).toHaveLength(1);
  });

  it.each([
    `formatTimestamp(at, intl)`,
    `<RelativeTime value={at} />`,
    `intl.formatDate(month, { month: "long", year: "numeric", timeZone: "UTC" })`,
    `intl.formatDate(day, { weekday: "short", day: "numeric", month: "short" })`,
    `intl.formatNumber(2)`,
  ])("allows %s", (code) => {
    expect(lint(rule, `const a = ${code};`)).toEqual([]);
  });
});
