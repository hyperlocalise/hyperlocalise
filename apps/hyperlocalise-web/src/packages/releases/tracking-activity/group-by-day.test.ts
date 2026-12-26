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

import { groupByDay } from "./group-by-day";

describe("groupByDay", () => {
  it("splits days in the given time zone and keeps the order", () => {
    const entries = [
      { at: "2026-12-20T14:30:00.000000Z" },
      { at: "2026-12-20T12:30:00.000000Z" },
      { at: "2026-12-20T01:00:00.000000Z" },
    ];
    expect(groupByDay(entries, "Australia/Sydney")).toEqual([
      { day: "2026-12-21", entries: [entries[0]] },
      { day: "2026-12-20", entries: [entries[1], entries[2]] },
    ]);
    expect(groupByDay(entries, "UTC")).toHaveLength(1);
  });
});
