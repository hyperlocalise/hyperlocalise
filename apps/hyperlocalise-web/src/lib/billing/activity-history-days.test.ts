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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const checkMock = vi.hoisted(() => vi.fn());

vi.mock("autumn-js", () => ({
  Autumn: vi.fn(function AutumnMock() {
    return { check: checkMock };
  }),
}));

import { readActivityHistoryDays } from "@/lib/billing/activity-history-days";

const read = () => readActivityHistoryDays({ organizationId: "org_1", autumnApiKey: "am_sk_test" });

describe("readActivityHistoryDays", () => {
  afterEach(() => {
    checkMock.mockReset();
  });

  it("reads the days that the plan includes", async () => {
    checkMock.mockResolvedValue({ allowed: true, balance: { granted: 30, unlimited: false } });
    await expect(read()).resolves.toBe(30);
    expect(checkMock).toHaveBeenCalledWith(
      { customerId: "org_1", featureId: "activity_log_history_days" },
      { signal: expect.any(AbortSignal) },
    );
  });

  it.each([
    ["a plan without the feature", { allowed: false, balance: null }],
    ["an unlimited plan", { allowed: true, balance: { granted: 0, unlimited: true } }],
  ])("shows everything for %s", async (_, answer) => {
    checkMock.mockResolvedValue(answer);
    await expect(read()).resolves.toBeNull();
  });

  it("shows everything when Autumn doesn't answer", async () => {
    checkMock.mockRejectedValue(new Error("offline"));
    await expect(read()).resolves.toBeNull();
  });
});
