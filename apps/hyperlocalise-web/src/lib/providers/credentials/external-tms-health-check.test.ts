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
import "dotenv/config";

import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { upsertOrganizationExternalTmsProviderCredential } from "@/lib/providers/credentials/organization-external-tms-provider-credentials";

import { checkExternalTmsProviderHealth } from "./external-tms-health-check";

vi.mock("@/lib/flags/external-tms-access", () => import("@/lib/flags/external-tms-access.fixture"));

const fixture = createAuthTestFixture();

describe("checkExternalTmsProviderHealth", () => {
  afterEach(async () => {
    await fixture.cleanup();
  });

  it.each([
    ["phrase", "phrase-token", "https://api.phrase.com/v2/user"],
    ["lokalise", "lokalise-token", "https://api.lokalise.com/api2/projects?limit=1"],
    [
      "smartling",
      JSON.stringify({ userIdentifier: "user-1", userSecret: "secret-1" }),
      "https://api.smartling.com/auth-api/v2/authenticate",
    ],
  ] as const)("asks %s at its documented address", async (providerKind, secretMaterial, url) => {
    await fixture.authHeadersFor(fixture.createWorkosIdentityWithRole("admin"));
    const auth = globalThis.__testApiAuthContext!;
    await upsertOrganizationExternalTmsProviderCredential({
      organizationId: auth.organization.localOrganizationId,
      userId: auth.user.localUserId,
      role: "admin",
      providerKind,
      displayName: providerKind,
      secretMaterial,
    });
    const fetchFn = vi.fn(async () =>
      Response.json({ response: { code: "SUCCESS", data: { accessToken: "token" } } }),
    );

    const { health } = await checkExternalTmsProviderHealth({
      organizationId: auth.organization.localOrganizationId,
      providerKind,
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    expect(fetchFn).toHaveBeenCalledWith(url, expect.anything());
    expect(health?.status).toBe("connected");
  });
});
