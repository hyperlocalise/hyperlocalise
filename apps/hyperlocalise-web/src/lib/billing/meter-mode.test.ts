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
  waitForWorkosFeatureFlags: vi.fn(async () => true),
  readWorkosFeatureFlag: vi.fn(async (_key: string, _entities: unknown) => false),
}));
vi.mock("@/lib/flags/workos-adapter", () => flags);

import { readUsageMeterMode } from "./meter-mode";

const authFixture = createAuthTestFixture();

afterEach(async () => {
  vi.restoreAllMocks();
  flags.waitForWorkosFeatureFlags.mockResolvedValue(true);
  await authFixture.cleanup();
});

async function modeWith(...turnedOn: string[]) {
  const { identity, organization } = await authFixture.createLocalWorkosIdentity();
  flags.readWorkosFeatureFlag.mockImplementation(async (key, entities) => {
    expect(entities).toEqual({ organization: { id: identity.organization.workosOrganizationId } });
    return turnedOn.includes(key);
  });
  return readUsageMeterMode(db, organization.id);
}

describe("readUsageMeterMode", () => {
  it("follows the workspace's flags, and live wins", async () => {
    expect(await modeWith()).toBe("off");
    expect(await modeWith("workspace-usage-billing-shadow")).toBe("shadow");
    expect(await modeWith("workspace-usage-billing")).toBe("live");
    expect(await modeWith("workspace-usage-billing", "workspace-usage-billing-shadow")).toBe(
      "live",
    );
  });

  it("is off when the flags cannot be read, so the old charge is used", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    flags.waitForWorkosFeatureFlags.mockRejectedValue(new Error("timed out"));
    expect(await modeWith("workspace-usage-billing")).toBe("off");
    expect(logged).toHaveBeenCalledOnce();
  });
});
