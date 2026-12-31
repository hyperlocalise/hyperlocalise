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
vi.mock("@/lib/flags/external-tms-access", () => import("@/lib/flags/external-tms-access.fixture"));

const { loadPipesAccessToken, loadPipesApiKey } = vi.hoisted(() => ({
  loadPipesAccessToken: vi.fn(),
  loadPipesApiKey: vi.fn(),
}));

vi.mock("@/lib/pipes/accounts", () => ({
  getPipesAccountStatus: vi.fn(),
  loadPipesAccessToken,
  loadPipesApiKey,
}));

import "dotenv/config";

import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { err, isErr, ok } from "@/lib/primitives/result/results";
import { crowdinAuth } from "@/lib/providers/adapters/crowdin/crowdin-auth";
import {
  upsertCrowdinOAuthProviderCredential,
  upsertCrowdinPatProviderCredential,
  upsertPipesTmsProviderCredential,
} from "@/lib/providers/credentials/organization-external-tms-provider-credentials";

import {
  ExternalTmsAccessTokenError,
  mintExternalTmsAccessToken,
} from "./external-tms-access-token";

const fixture = createAuthTestFixture();

async function adminAuth() {
  const identity = fixture.createWorkosIdentityWithRole("admin");
  await fixture.authHeadersFor(identity);
  return globalThis.__testApiAuthContext!;
}

function savePipesTms(
  auth: Awaited<ReturnType<typeof adminAuth>>,
  providerKind: "lokalise" | "phrase" | "smartling",
) {
  return upsertPipesTmsProviderCredential({
    organizationId: auth.organization.localOrganizationId,
    userId: auth.user.localUserId,
    role: "admin",
    providerKind,
    displayName: providerKind,
  });
}

describe("mintExternalTmsAccessToken", () => {
  beforeAll(async () => {
    const { db } = await import("@/lib/database/client");
    await db.$client.query("select 1");
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.clearAllMocks();
    await fixture.cleanup();
  });

  it("returns 404 when the organization has no credential", async () => {
    const auth = await adminAuth();

    await expect(
      mintExternalTmsAccessToken({
        organizationId: auth.organization.localOrganizationId,
        providerKind: "phrase",
      }),
    ).rejects.toMatchObject({
      code: "provider_credential_not_found",
      status: 404,
    });
  });

  it.each([
    {
      providerKind: "phrase",
      baseUrl: undefined,
      pipe: "phrase",
      minted: {
        baseUrl: "https://cloud.memsource.com/web",
        probeUrl: "https://cloud.memsource.com/web/api2/v1/auth/whoAmI",
      },
    },
    {
      providerKind: "phrase",
      baseUrl: "https://us.cloud.memsource.com/web",
      pipe: "phrase-us",
      minted: { baseUrl: "https://us.cloud.memsource.com/web" },
    },
    {
      providerKind: "lokalise",
      baseUrl: undefined,
      pipe: "lokalise",
      minted: {
        baseUrl: "https://api.lokalise.com/api2",
        probeUrl: "https://api.lokalise.com/api2/projects?limit=1",
      },
    },
  ] as const)("gives the member's $pipe token", async ({ providerKind, baseUrl, pipe, minted }) => {
    const auth = await adminAuth();
    await savePipesTms(auth, providerKind);
    // Saving it would look the host up in DNS.
    if (baseUrl) {
      await db
        .update(schema.organizationExternalTmsProviderCredentials)
        .set({ baseUrl })
        .where(
          eq(
            schema.organizationExternalTmsProviderCredentials.organizationId,
            auth.organization.localOrganizationId,
          ),
        );
    }
    loadPipesAccessToken.mockResolvedValue(ok("member-token"));

    await expect(
      mintExternalTmsAccessToken({
        organizationId: auth.organization.localOrganizationId,
        providerKind,
        actorUserId: auth.user.localUserId,
      }),
    ).resolves.toMatchObject({
      ...minted,
      authMode: "oauth",
      headerName: "Authorization",
      headerValue: "Bearer member-token",
      expiresAt: null,
    });
    expect(loadPipesAccessToken).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: pipe,
        localOrganizationId: auth.organization.localOrganizationId,
        workosUserId: auth.user.workosUserId,
      }),
    );
  });

  it.each([
    ["pipes_not_connected", { code: "lokalise_user_connection_required", status: 400 }],
    ["pipes_needs_reauthorization", { code: "lokalise_user_auth_invalid", status: 400 }],
    ["pipes_unavailable", { code: "tms_accounts_unavailable", status: 502 }],
  ])("says why there is no token: %s", async (code, expected) => {
    const auth = await adminAuth();
    await savePipesTms(auth, "lokalise");
    loadPipesAccessToken.mockResolvedValue(err({ code, message: "No token" }));

    await expect(
      mintExternalTmsAccessToken({
        organizationId: auth.organization.localOrganizationId,
        providerKind: "lokalise",
        actorUserId: auth.user.localUserId,
      }),
    ).rejects.toMatchObject(expected);
  });

  it("has no shared account for work without a member", async () => {
    const auth = await adminAuth();
    await savePipesTms(auth, "smartling");

    await expect(
      mintExternalTmsAccessToken({
        organizationId: auth.organization.localOrganizationId,
        providerKind: "smartling",
      }),
    ).rejects.toMatchObject({ code: "smartling_user_connection_required", status: 400 });
    expect(loadPipesApiKey).not.toHaveBeenCalled();
  });

  it("exchanges Smartling user secrets for an access token", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));

    const auth = await adminAuth();
    const credential = await savePipesTms(auth, "smartling");
    loadPipesApiKey.mockResolvedValue(
      ok(
        JSON.stringify({
          userIdentifier: "user-1",
          userSecret: "secret-1",
          accountUid: "account-1",
        }),
      ),
    );

    const fetchMock = vi.fn(async (url) => {
      expect(String(url)).toContain("/auth-api/v2/authenticate");
      return new Response(
        JSON.stringify({
          response: {
            code: "SUCCESS",
            data: {
              accessToken: "smartling-access",
              refreshToken: "smartling-refresh",
              expiresIn: 3600,
            },
          },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const token = await mintExternalTmsAccessToken({
      organizationId: auth.organization.localOrganizationId,
      providerKind: "smartling",
      actorUserId: auth.user.localUserId,
      fetchFn: fetchMock,
    });

    expect(token).toMatchObject({
      providerKind: "smartling",
      credentialId: credential!.id,
      accountId: "account-1",
      headerName: "Authorization",
      headerValue: "Bearer smartling-access",
      expiresAt: "2026-01-01T01:00:00.000Z",
      probeUrl: null,
    });
    expect(JSON.stringify(token)).not.toContain("secret-1");
    expect(JSON.stringify(token)).not.toContain("smartling-refresh");
  });

  it.each([
    ["refused credentials", 401, { code: "smartling_auth_invalid", status: 400 }],
    ["an outage", 503, { status: 502 }],
  ])("tells %s at Smartling apart", async (_name, answer, expected) => {
    const auth = await adminAuth();
    await savePipesTms(auth, "smartling");
    loadPipesApiKey.mockResolvedValue(
      ok(
        JSON.stringify({
          userIdentifier: "user-1",
          userSecret: "secret-1",
          accountUid: "account-1",
        }),
      ),
    );

    await expect(
      mintExternalTmsAccessToken({
        organizationId: auth.organization.localOrganizationId,
        providerKind: "smartling",
        actorUserId: auth.user.localUserId,
        fetchFn: (async () =>
          Response.json(
            { response: { code: "AUTHENTICATION_ERROR", errors: [] } },
            { status: answer },
          )) as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject(expected);
  });

  it("requires a Crowdin user connection for OAuth credentials", async () => {
    const auth = await adminAuth();
    await upsertCrowdinOAuthProviderCredential({
      organizationId: auth.organization.localOrganizationId,
      userId: auth.user.localUserId,
      role: "admin",
      displayName: "Crowdin",
      oauthClient: {
        clientId: "client-id",
        clientSecret: "client-secret",
      },
    });

    await expect(
      mintExternalTmsAccessToken({
        organizationId: auth.organization.localOrganizationId,
        providerKind: "crowdin",
      }),
    ).rejects.toBeInstanceOf(ExternalTmsAccessTokenError);
    await expect(
      mintExternalTmsAccessToken({
        organizationId: auth.organization.localOrganizationId,
        providerKind: "crowdin",
      }),
    ).rejects.toMatchObject({ code: "crowdin_user_connection_required", status: 400 });
  });

  it("mints a Crowdin PAT from the signed-in member connection", async () => {
    const auth = await adminAuth();
    const credential = await upsertCrowdinPatProviderCredential({
      organizationId: auth.organization.localOrganizationId,
      userId: auth.user.localUserId,
      role: "admin",
      displayName: "Crowdin",
      baseUrl: "https://crowdin.test/api/v2",
    });
    const upsert = await crowdinAuth.upsertUserPatConnection({
      organizationId: auth.organization.localOrganizationId,
      userId: auth.user.localUserId,
      providerCredentialId: credential.id,
      personalAccessToken: "crowdin-pat",
      crowdinUser: { id: 42, username: "translator" },
    });
    expect(isErr(upsert)).toBe(false);

    const token = await mintExternalTmsAccessToken({
      organizationId: auth.organization.localOrganizationId,
      providerKind: "crowdin",
      actorUserId: auth.user.localUserId,
    });

    expect(token).toMatchObject({
      providerKind: "crowdin",
      credentialId: credential.id,
      authMode: "pat",
      headerName: "Authorization",
      headerValue: "Bearer crowdin-pat",
      expiresAt: null,
      probeUrl: "https://crowdin.test/api/v2/user",
    });
  });
});
