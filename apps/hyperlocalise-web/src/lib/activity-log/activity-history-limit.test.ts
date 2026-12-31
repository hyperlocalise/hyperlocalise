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

import { activityHiddenAfterDays } from "./activity-history-limit";

describe("activityHiddenAfterDays", () => {
  it("waits for the last page", () => {
    const first = { historyDays: 7, olderHidden: false };
    expect(activityHiddenAfterDays([first])).toBeNull();
    expect(activityHiddenAfterDays([first, { historyDays: 7, olderHidden: true }])).toBe(7);
  });

  it("says nothing for an older server or before anything loaded", () => {
    expect(activityHiddenAfterDays([{}])).toBeNull();
    expect(activityHiddenAfterDays(undefined)).toBeNull();
  });
});
