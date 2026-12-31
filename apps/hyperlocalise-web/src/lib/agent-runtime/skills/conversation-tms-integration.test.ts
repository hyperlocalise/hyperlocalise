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

const mocks = vi.hoisted(() => ({
  listKinds: vi.fn(),
  isEnabled: vi.fn(),
  waitUntilReady: vi.fn(),
}));

vi.mock("@workos-inc/authkit-nextjs", () => ({
  getFeatureFlagsRuntimeClient: () => ({
    isEnabled: mocks.isEnabled,
    on: vi.fn(),
    waitUntilReady: mocks.waitUntilReady,
  }),
}));
vi.mock("@/lib/workos/config", () => ({ getWorkosAuthKitConfig: () => ({ apiKey: "sk_test" }) }));
vi.mock("@/lib/flags/workspace-flags", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/flags/workspace-flags")>()),
  getWorkosOrganizationId: async () => "org_acme",
}));
vi.mock("@/lib/providers/credentials/organization-external-tms-provider-credentials", () => ({
  listSavedExternalTmsProviderKinds: mocks.listKinds,
}));

async function resolve() {
  const { resolveOrganizationHasTmsIntegration } = await import("./conversation-tms-integration");
  return resolveOrganizationHasTmsIntegration("org-1");
}

describe("resolveOrganizationHasTmsIntegration", () => {
  beforeEach(() => {
    mocks.listKinds.mockResolvedValue(["crowdin"]);
    mocks.isEnabled.mockReset().mockResolvedValue(true);
    mocks.waitUntilReady.mockReset().mockResolvedValue(undefined);
  });

  it("needs a saved credential and the flag", async () => {
    await expect(resolve()).resolves.toBe(true);
    mocks.isEnabled.mockResolvedValue(false);
    await expect(resolve()).resolves.toBe(false);
  });

  it("does not ask WorkOS without a credential", async () => {
    mocks.listKinds.mockResolvedValue([]);
    await expect(resolve()).resolves.toBe(false);
    expect(mocks.isEnabled).not.toHaveBeenCalled();
  });

  it("lets the assistant answer when the flags can't be read", async () => {
    mocks.waitUntilReady.mockRejectedValue(new Error("timed out"));
    mocks.isEnabled.mockRejectedValue(new Error("timed out"));
    await expect(resolve()).resolves.toBe(false);
  });
});
