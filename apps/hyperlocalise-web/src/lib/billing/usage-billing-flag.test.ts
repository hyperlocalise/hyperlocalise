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

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db } from "@/lib/database/client";

const flags = vi.hoisted(() => ({
  waitForWorkosFeatureFlags: vi.fn(async (_options: { timeoutMs: number }) => true),
  readWorkosFeatureFlag: vi.fn(async (_key: string, _entities: unknown) => false),
}));
vi.mock("@/lib/flags/workos-adapter", () => flags);

import { isUsageBillingEnabled } from "./usage-billing-flag";

const authFixture = createAuthTestFixture();

afterEach(async () => {
  vi.restoreAllMocks();
  flags.waitForWorkosFeatureFlags.mockResolvedValue(true);
  await authFixture.cleanup();
});

async function enabledWith(...turnedOn: string[]) {
  const { identity, organization } = await authFixture.createLocalWorkosIdentity();
  flags.readWorkosFeatureFlag.mockImplementation(async (key, entities) => {
    expect(entities).toEqual({ organization: { id: identity.organization.workosOrganizationId } });
    return turnedOn.includes(key);
  });
  return isUsageBillingEnabled(db, organization.id);
}

describe("isUsageBillingEnabled", () => {
  it("follows the workspace's flag", async () => {
    expect(await enabledWith()).toBe(false);
    expect(await enabledWith("workspace-domains")).toBe(false);
    expect(await enabledWith("workspace-usage-billing")).toBe(true);
  });

  it("is off when the flag cannot be read, so the old charge is used", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    flags.waitForWorkosFeatureFlags.mockRejectedValue(new Error("timed out"));
    expect(await enabledWith("workspace-usage-billing")).toBe(false);
    expect(logged).toHaveBeenCalledOnce();
  });

  it("waits for WorkOS once while it is down, and follows the flag when it is back", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    // Past the pause that the test above started.
    const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 60_000);
    flags.waitForWorkosFeatureFlags.mockClear();
    flags.waitForWorkosFeatureFlags.mockRejectedValue(new Error("timed out"));
    await enabledWith("workspace-usage-billing");
    await enabledWith("workspace-usage-billing");
    flags.waitForWorkosFeatureFlags.mockResolvedValue(true);
    expect(await enabledWith("workspace-usage-billing")).toBe(true);
    now.mockReturnValue(Date.now() + 60_000);
    await enabledWith("workspace-usage-billing");
    expect(
      flags.waitForWorkosFeatureFlags.mock.calls.map(([options]) => options.timeoutMs),
    ).toEqual([2_000, 1, 1, 2_000]);
  });
});
