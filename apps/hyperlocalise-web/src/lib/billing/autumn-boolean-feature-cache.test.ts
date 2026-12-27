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

const { checkMock, envMock } = vi.hoisted(() => ({
  checkMock: vi.fn(),
  envMock: {} as { AUTUMN_PLAN_CHECK_CACHE_MS?: number },
}));

vi.mock("@/lib/billing/autumn-boolean-feature-access", () => ({
  checkAutumnBooleanFeature: checkMock,
}));
vi.mock("@/lib/env", () => ({ env: envMock }));

import {
  clearAutumnBooleanFeatureCacheForTest,
  isAutumnBooleanFeatureShown,
} from "@/lib/billing/autumn-boolean-feature-cache";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";

const input = { organizationId: "org_1", featureId: autumnFeatureIds.queriesBoard };

describe("isAutumnBooleanFeatureShown", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clearAutumnBooleanFeatureCacheForTest();
    checkMock.mockReset();
    envMock.AUTUMN_PLAN_CHECK_CACHE_MS = undefined;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("asks once for checks at the same time, and again after a minute", async () => {
    checkMock.mockResolvedValue(true);
    await Promise.all([isAutumnBooleanFeatureShown(input), isAutumnBooleanFeatureShown(input)]);
    vi.advanceTimersByTime(59_000);
    expect(await isAutumnBooleanFeatureShown(input)).toBe(true);
    expect(checkMock).toHaveBeenCalledTimes(1);

    checkMock.mockResolvedValue(false);
    vi.advanceTimersByTime(2_000);
    expect(await isAutumnBooleanFeatureShown(input)).toBe(false);
    expect(checkMock).toHaveBeenCalledTimes(2);
  });

  it("notices an upgrade after ten seconds", async () => {
    checkMock.mockResolvedValue(false);
    expect(await isAutumnBooleanFeatureShown(input)).toBe(false);
    checkMock.mockResolvedValue(true);
    vi.advanceTimersByTime(11_000);
    expect(await isAutumnBooleanFeatureShown(input)).toBe(true);
  });

  it("does not remember that Autumn could not be asked", async () => {
    checkMock.mockResolvedValueOnce(null).mockResolvedValueOnce(true);
    expect(await isAutumnBooleanFeatureShown(input)).toBe(false);
    expect(await isAutumnBooleanFeatureShown(input)).toBe(true);
  });

  it("keeps workspaces and features apart", async () => {
    checkMock.mockImplementation(async ({ organizationId }) => organizationId === "org_1");
    expect(await isAutumnBooleanFeatureShown(input)).toBe(true);
    expect(await isAutumnBooleanFeatureShown({ ...input, organizationId: "org_2" })).toBe(false);
    await isAutumnBooleanFeatureShown({ ...input, featureId: autumnFeatureIds.automations });
    expect(checkMock).toHaveBeenCalledTimes(3);
  });

  it("asks every time when the cache is off", async () => {
    envMock.AUTUMN_PLAN_CHECK_CACHE_MS = 0;
    checkMock.mockResolvedValue(true);
    await isAutumnBooleanFeatureShown(input);
    await isAutumnBooleanFeatureShown(input);
    expect(checkMock).toHaveBeenCalledTimes(2);
  });
});
