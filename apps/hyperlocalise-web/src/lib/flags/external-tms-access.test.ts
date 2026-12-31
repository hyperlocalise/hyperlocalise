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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { canUseExternalTms, requireExternalTms } from "./external-tms-access";
import { readWorkosFeatureFlag, waitForWorkosFeatureFlags } from "./workos-adapter";
import { getWorkosOrganizationId } from "./workspace-flags";

vi.mock("./workos-adapter", () => ({
  readWorkosFeatureFlag: vi.fn(),
  waitForWorkosFeatureFlags: vi.fn(),
}));
vi.mock("./workspace-flags", () => ({
  externalTmsEnabled: vi.fn(),
  getWorkosOrganizationId: vi.fn(),
}));

describe("external TMS access", () => {
  beforeEach(() => {
    vi.mocked(getWorkosOrganizationId).mockResolvedValue("org_acme");
    vi.mocked(waitForWorkosFeatureFlags).mockResolvedValue(true);
    vi.mocked(readWorkosFeatureFlag).mockResolvedValue(true);
  });

  it("follows the flag of the organization", async () => {
    await expect(canUseExternalTms("org-1")).resolves.toBe(true);
    expect(readWorkosFeatureFlag).toHaveBeenCalledWith("workspace-external-tms", {
      organization: { id: "org_acme" },
    });

    vi.mocked(readWorkosFeatureFlag).mockResolvedValue(false);
    await expect(requireExternalTms("org-1")).rejects.toThrow("external_tms_disabled");
  });

  it("is off where WorkOS flags are not set up", async () => {
    vi.mocked(waitForWorkosFeatureFlags).mockResolvedValue(false);
    await expect(canUseExternalTms("org-1")).resolves.toBe(false);
  });

  it("does not call access off when the flags can't be read", async () => {
    vi.mocked(waitForWorkosFeatureFlags).mockRejectedValue(new Error("timed out"));
    await expect(requireExternalTms("org-1")).rejects.toThrow("external_tms_access_unknown");
  });
});
