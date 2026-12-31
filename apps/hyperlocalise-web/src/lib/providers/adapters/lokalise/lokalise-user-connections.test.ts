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

import "dotenv/config";

import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { isErr } from "@/lib/primitives/result/results";
import {
  LOKALISE_OAUTH_TOKEN_REFRESH_BUFFER_MS,
  decryptLokaliseOAuthTokenBundle,
  upsertLokaliseOAuthProviderCredential,
  type LokaliseOAuthTokenBundle,
} from "@/lib/providers/credentials/organization-external-tms-provider-credentials";
import { lokaliseAuth } from "./lokalise-auth";

const fixture = createAuthTestFixture();

function tokenBundle(overrides: Partial<LokaliseOAuthTokenBundle> = {}): LokaliseOAuthTokenBundle {
  return {
    clientId: "client-id",
    clientSecret: "client-secret",
    accessToken: "fresh-access-token",
    refreshToken: "refresh-token",
    tokenType: "Bearer",
    expiresAt: "2026-01-01T01:00:00.000Z",
    ...overrides,
  };
}

async function createLokaliseOAuthCredential() {
  const identity = fixture.createWorkosIdentityWithRole("admin");
  await fixture.authHeadersFor(identity);
  const authContext = globalThis.__testApiAuthContext!;
  const credential = await upsertLokaliseOAuthProviderCredential({
    organizationId: authContext.organization.localOrganizationId,
    userId: authContext.user.localUserId,
    role: "admin",
    displayName: "Lokalise",
    oauthClient: {
      clientId: "client-id",
      clientSecret: "client-secret",
    },
  });

  return { authContext, credential, identity };
}

describe("lokalise user connections", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    await fixture.cleanup();
  });

  it("persists a user-level Lokalise OAuth connection summary", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    const { authContext, credential } = await createLokaliseOAuthCredential();

    const result = await lokaliseAuth.upsertUserConnection({
      organizationId: authContext.organization.localOrganizationId,
      userId: authContext.user.localUserId,
      providerCredentialId: credential.id,
      tokenBundle: tokenBundle(),
      lokaliseUser: {
        id: 12345,
        username: "lokalise-user",
        email: "lokalise-user@example.com",
        fullName: "Lokalise User",
      },
    });

    expect(isErr(result)).toBe(false);
    if (isErr(result)) {
      throw new Error("expected Lokalise user connection upsert to succeed");
    }
    expect(result.value).toMatchObject({
      lokaliseUserId: 12345,
      username: "lokalise-user",
      email: "lokalise-user@example.com",
      fullName: "Lokalise User",
      oauthExpiresAt: "2026-01-01T01:00:00.000Z",
    });

    const connection = await lokaliseAuth.getUserConnection({
      organizationId: authContext.organization.localOrganizationId,
      userId: authContext.user.localUserId,
    });
    expect(connection).toMatchObject({
      providerCredentialId: credential.id,
      lokaliseUserId: 12345,
      username: "lokalise-user",
    });
  });

  it("rejects linking the same Lokalise user to another organization member", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    const { authContext, credential, identity } = await createLokaliseOAuthCredential();

    const firstResult = await lokaliseAuth.upsertUserConnection({
      organizationId: authContext.organization.localOrganizationId,
      userId: authContext.user.localUserId,
      providerCredentialId: credential.id,
      tokenBundle: tokenBundle(),
      lokaliseUser: {
        id: 12345,
        username: "lokalise-user",
      },
    });
    expect(isErr(firstResult)).toBe(false);

    const secondIdentity = fixture.createWorkosIdentityForOrganization(
      identity.organization,
      "admin",
    );
    await fixture.authHeadersFor(secondIdentity);
    const secondAuthContext = globalThis.__testApiAuthContext!;
    const duplicateResult = await lokaliseAuth.upsertUserConnection({
      organizationId: secondAuthContext.organization.localOrganizationId,
      userId: secondAuthContext.user.localUserId,
      providerCredentialId: credential.id,
      tokenBundle: tokenBundle({ accessToken: "second-access-token" }),
      lokaliseUser: {
        id: 12345,
        username: "lokalise-user",
      },
    });

    expect(isErr(duplicateResult)).toBe(true);
    if (!isErr(duplicateResult)) {
      throw new Error("expected duplicate Lokalise user link to fail");
    }
    expect(duplicateResult.error).toEqual({ code: "lokalise_user_already_linked" });
  });

  it("rejects duplicate Lokalise user links via DB unique constraint when pre-check races", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    const { authContext, credential, identity } = await createLokaliseOAuthCredential();

    const firstResult = await lokaliseAuth.upsertUserConnection({
      organizationId: authContext.organization.localOrganizationId,
      userId: authContext.user.localUserId,
      providerCredentialId: credential.id,
      tokenBundle: tokenBundle(),
      lokaliseUser: {
        id: 12345,
        username: "lokalise-user",
      },
    });
    expect(isErr(firstResult)).toBe(false);

    const secondIdentity = fixture.createWorkosIdentityForOrganization(
      identity.organization,
      "admin",
    );
    await fixture.authHeadersFor(secondIdentity);
    const secondAuthContext = globalThis.__testApiAuthContext!;

    const selectSpy = vi.spyOn(db, "select").mockImplementationOnce((_fields) => {
      const chain = {
        from: () => chain,
        where: () => chain,
        limit: () => Promise.resolve([]),
      };
      return chain as unknown as ReturnType<typeof db.select>;
    });

    try {
      const duplicateResult = await lokaliseAuth.upsertUserConnection({
        organizationId: secondAuthContext.organization.localOrganizationId,
        userId: secondAuthContext.user.localUserId,
        providerCredentialId: credential.id,
        tokenBundle: tokenBundle({ accessToken: "second-access-token" }),
        lokaliseUser: {
          id: 12345,
          username: "lokalise-user",
        },
      });

      expect(isErr(duplicateResult)).toBe(true);
      if (!isErr(duplicateResult)) {
        throw new Error("expected duplicate Lokalise user link to fail via unique constraint");
      }
      expect(duplicateResult.error).toEqual({ code: "lokalise_user_already_linked" });
      expect(selectSpy).toHaveBeenCalledOnce();
    } finally {
      selectSpy.mockRestore();
    }
  });

  it("returns fresh user bearer tokens without refreshing", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    const nearExpiry = new Date(Date.now() + LOKALISE_OAUTH_TOKEN_REFRESH_BUFFER_MS + 30_000);
    const { authContext, credential } = await createLokaliseOAuthCredential();
    const upsertResult = await lokaliseAuth.upsertUserConnection({
      organizationId: authContext.organization.localOrganizationId,
      userId: authContext.user.localUserId,
      providerCredentialId: credential.id,
      tokenBundle: tokenBundle({
        accessToken: "user-access-token",
        expiresAt: nearExpiry.toISOString(),
      }),
      lokaliseUser: {
        id: 12345,
        username: "lokalise-user",
      },
    });
    expect(isErr(upsertResult)).toBe(false);
    const connection = await lokaliseAuth.getUserConnection({
      organizationId: authContext.organization.localOrganizationId,
      userId: authContext.user.localUserId,
    });
    expect(connection).not.toBeNull();
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));

    const accessToken = await lokaliseAuth.resolveUserConnectionSecretMaterial({
      connection: connection!,
      fetchFn: fetchMock,
    });

    expect(accessToken).toBe("Bearer user-access-token");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refreshes expired user access tokens and persists the new token bundle", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    const { authContext, credential } = await createLokaliseOAuthCredential();
    const upsertResult = await lokaliseAuth.upsertUserConnection({
      organizationId: authContext.organization.localOrganizationId,
      userId: authContext.user.localUserId,
      providerCredentialId: credential.id,
      tokenBundle: tokenBundle({
        accessToken: "expired-access-token",
        refreshToken: "old-refresh-token",
        expiresAt: "2025-12-31T23:00:00.000Z",
      }),
      lokaliseUser: {
        id: 12345,
        username: "lokalise-user",
      },
    });
    expect(isErr(upsertResult)).toBe(false);
    const connection = await lokaliseAuth.getUserConnection({
      organizationId: authContext.organization.localOrganizationId,
      userId: authContext.user.localUserId,
    });
    expect(connection).not.toBeNull();
    let refreshInit: RequestInit | undefined;
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      refreshInit = init;
      return new Response(
        JSON.stringify({
          access_token: "new-access-token",
          refresh_token: "new-refresh-token",
          token_type: "Bearer",
          expires_in: 7200,
        }),
        { status: 200 },
      );
    });

    const accessToken = await lokaliseAuth.resolveUserConnectionSecretMaterial({
      connection: connection!,
      fetchFn: fetchMock,
    });

    expect(accessToken).toBe("Bearer new-access-token");
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith(
      "https://app.lokalise.com/oauth2/token",
      expect.any(Object),
    );
    expect(refreshInit).toMatchObject({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      redirect: "error",
    });
    expect(JSON.parse(refreshInit?.body as string)).toEqual({
      grant_type: "refresh_token",
      client_id: "client-id",
      client_secret: "client-secret",
      refresh_token: "old-refresh-token",
    });

    const [updatedConnection] = await db
      .select()
      .from(schema.lokaliseUserConnections)
      .where(eq(schema.lokaliseUserConnections.id, connection!.id))
      .limit(1);
    expect(updatedConnection!.oauthExpiresAt?.toISOString()).toBe("2026-01-01T02:00:00.000Z");
    expect(decryptLokaliseOAuthTokenBundle(updatedConnection!)).toMatchObject({
      accessToken: "new-access-token",
      refreshToken: "new-refresh-token",
      expiresAt: "2026-01-01T02:00:00.000Z",
    });
  });

  it("propagates Lokalise refresh failures for expired user tokens", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    const { authContext, credential } = await createLokaliseOAuthCredential();
    const upsertResult = await lokaliseAuth.upsertUserConnection({
      organizationId: authContext.organization.localOrganizationId,
      userId: authContext.user.localUserId,
      providerCredentialId: credential.id,
      tokenBundle: tokenBundle({
        accessToken: "expired-access-token",
        expiresAt: "2025-12-31T23:00:00.000Z",
      }),
      lokaliseUser: {
        id: 12345,
        username: "lokalise-user",
      },
    });
    expect(isErr(upsertResult)).toBe(false);
    const connection = await lokaliseAuth.getUserConnection({
      organizationId: authContext.organization.localOrganizationId,
      userId: authContext.user.localUserId,
    });
    expect(connection).not.toBeNull();
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ error: "invalid_grant" }), { status: 401 });
    });

    await expect(
      lokaliseAuth.resolveUserConnectionSecretMaterial({
        connection: connection!,
        fetchFn: fetchMock,
      }),
    ).rejects.toThrow("lokalise_oauth_refresh_failed");
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
