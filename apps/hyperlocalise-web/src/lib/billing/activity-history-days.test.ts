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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const checkMock = vi.hoisted(() => vi.fn());

vi.mock("autumn-js", () => ({
  Autumn: vi.fn(function AutumnMock() {
    return { check: checkMock };
  }),
}));

import { readActivityHistoryDays } from "@/lib/billing/activity-history-days";

const read = (organizationId = "org_1") =>
  readActivityHistoryDays({ organizationId, autumnApiKey: "am_sk_test" });

const limitedTo = (granted: number) => ({ allowed: true, balance: { granted, unlimited: false } });
const NO_LIMIT = { allowed: false, balance: null };

describe("readActivityHistoryDays", () => {
  let now = Date.parse("2026-01-01T00:00:00Z");

  beforeEach(() => {
    // Later than anything that an earlier test kept.
    now += 3_600_000;
    vi.useFakeTimers({ now, toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    checkMock.mockReset();
  });

  it("reads the days that the plan includes", async () => {
    checkMock.mockResolvedValue(limitedTo(30));
    await expect(read()).resolves.toBe(30);
    expect(checkMock).toHaveBeenCalledWith(
      { customerId: "org_1", featureId: "activity_log_history_days" },
      { signal: expect.any(AbortSignal) },
    );
  });

  it.each([
    ["a plan without the feature", NO_LIMIT],
    ["an unlimited plan", { allowed: true, balance: { granted: 0, unlimited: true } }],
  ])("shows everything for %s", async (_, answer) => {
    checkMock.mockResolvedValue(answer);
    await expect(read()).resolves.toBeNull();
  });

  it.each([
    ["10 seconds when it hides activity", limitedTo(30), 30, 10_000],
    ["a minute when it hides nothing", NO_LIMIT, null, 60_000],
  ])("keeps the answer for %s", async (_, answer, days, keptMs) => {
    checkMock.mockResolvedValue(answer);
    await read();
    vi.advanceTimersByTime(keptMs - 1);
    await expect(read()).resolves.toBe(days);
    expect(checkMock).toHaveBeenCalledOnce();

    vi.advanceTimersByTime(1);
    await read();
    expect(checkMock).toHaveBeenCalledTimes(2);
  });

  it("keeps the answers of workspaces apart", async () => {
    checkMock.mockResolvedValueOnce(limitedTo(30)).mockResolvedValueOnce(limitedTo(90));
    await expect(read("org_1")).resolves.toBe(30);
    await expect(read("org_2")).resolves.toBe(90);
  });

  it("shows everything when Autumn has never answered, and doesn't ask again at once", async () => {
    checkMock.mockRejectedValue(new Error("offline"));
    await expect(read("org_new")).resolves.toBeNull();
    await expect(read("org_new")).resolves.toBeNull();
    expect(checkMock).toHaveBeenCalledOnce();
  });

  it("keeps the last limit when Autumn stops answering", async () => {
    checkMock.mockResolvedValueOnce(limitedTo(30)).mockRejectedValue(new Error("offline"));
    await read();
    vi.advanceTimersByTime(10_000);
    await expect(read()).resolves.toBe(30);
    expect(checkMock).toHaveBeenCalledTimes(2);
  });
});
