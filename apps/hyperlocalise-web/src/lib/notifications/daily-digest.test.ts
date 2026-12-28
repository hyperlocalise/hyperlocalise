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

import { lastDailyDigestAt } from "./daily-digest";

describe("lastDailyDigestAt", () => {
  it.each([
    ["at nine", "2026-12-28T02:00:00Z", "Asia/Ho_Chi_Minh", "2026-12-28T02:00:00.000Z"],
    ["before nine", "2026-12-28T01:59:00Z", "Asia/Ho_Chi_Minh", "2026-12-27T02:00:00.000Z"],
    ["behind UTC", "2026-12-28T13:59:00Z", "America/New_York", "2026-12-27T14:00:00.000Z"],
    ["half an hour off", "2026-12-28T05:00:00Z", "Asia/Kolkata", "2026-12-28T03:30:00.000Z"],
    // The clocks change in the night before.
    ["summer time starts", "2026-03-29T12:00:00Z", "Europe/Berlin", "2026-03-29T07:00:00.000Z"],
    ["summer time ends", "2026-10-25T12:00:00Z", "Europe/Berlin", "2026-10-25T08:00:00.000Z"],
  ])("%s", (_, now, timeZone, expected) => {
    expect(lastDailyDigestAt(new Date(now), timeZone).toISOString()).toBe(expected);
  });
});
