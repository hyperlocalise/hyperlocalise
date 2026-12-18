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

import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import {
  decryptProviderCredential,
  unwrapProviderCredentialCrypto,
} from "@/lib/security/provider-credential-crypto";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { isErr } from "@/lib/primitives/result/results";
import {
  decryptCrowdinOAuthTokenBundle,
  deleteOrganizationExternalTmsProviderCredential,
  mapCrowdinOAuthTokenResponse,
  mapLokaliseOAuthTokenResponse,
  mapPhraseOAuthTokenResponse,
  resolveExternalTmsSecretMaterial,
  upsertCrowdinOAuthProviderCredential,
  upsertCrowdinPatProviderCredential,
  upsertLokaliseOAuthProviderCredential,
  upsertOrganizationExternalTmsProviderCredential,
  upsertPhraseOAuthProviderCredential,
} from "@/lib/providers/credentials/organization-external-tms-provider-credentials";
import { EXAMPLE_CROWDIN_ENTERPRISE_API_BASE_URL } from "@/lib/providers/adapters/crowdin/crowdin-test-urls";
import { crowdinAuth } from "@/lib/providers/adapters/crowdin/crowdin-auth";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";

const fixture = createAuthTestFixture();

describe("organization external TMS provider credentials", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    await fixture.cleanup();
  });

  describe("OAuth token response mappers", () => {
    const oauthClient = { clientId: "client-id", clientSecret: "client-secret" };
    const mappers = [
      {
        provider: "Crowdin",
        map: mapCrowdinOAuthTokenResponse,
        tokenTypeInput: undefined,
        expectedTokenType: "bearer",
        errorCode: "crowdin_oauth_token_response_invalid",
      },
      {
        provider: "Phrase",
        map: mapPhraseOAuthTokenResponse,
        tokenTypeInput: "Bearer",
        expectedTokenType: "Bearer",
        errorCode: "phrase_oauth_token_response_invalid",
      },
      {
        provider: "Lokalise",
        map: mapLokaliseOAuthTokenResponse,
        tokenTypeInput: "Bearer",
        expectedTokenType: "Bearer",
        errorCode: "lokalise_oauth_token_response_invalid",
      },
    ];

    it.each(mappers)(
      "maps $provider OAuth token responses into persisted token bundles",
      ({ map, tokenTypeInput, expectedTokenType }) => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));

        const tokenBundle = map(
          {
            access_token: "access-token",
            refresh_token: "refresh-token",
            ...(tokenTypeInput ? { token_type: tokenTypeInput } : {}),
            expires_in: 3600,
          },
          oauthClient,
        );

        expect(tokenBundle).toEqual({
          clientId: "client-id",
          clientSecret: "client-secret",
          accessToken: "access-token",
          refreshToken: "refresh-token",
          tokenType: expectedTokenType,
          expiresAt: "2026-01-01T01:00:00.000Z",
        });
      },
    );

    it.each(mappers.filter((mapper) => mapper.provider !== "Crowdin"))(
      "keeps the previous $provider refresh token when refresh responses omit one",
      ({ map }) => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));

        const tokenBundle = map(
          {
            access_token: "access-token",
            token_type: "Bearer",
            expires_in: 3600,
          },
          { ...oauthClient, refreshToken: "old-refresh-token" },
        );

        expect(tokenBundle.refreshToken).toBe("old-refresh-token");
      },
    );

    it.each(mappers)("rejects malformed $provider OAuth token responses", ({ map, errorCode }) => {
      expect(() => map({ refresh_token: "refresh-token", expires_in: 3600 }, oauthClient)).toThrow(
        errorCode,
      );

      expect(() =>
        map(
          { access_token: "access-token", refresh_token: "refresh-token", expires_in: 0 },
          oauthClient,
        ),
      ).toThrow(errorCode);

      expect(() =>
        map(
          { access_token: "access-token", expires_in: 0 },
          { ...oauthClient, refreshToken: "old-refresh-token" },
        ),
      ).toThrow(errorCode);
    });
  });

  describe("partial OAuth app settings updates", () => {
    it("updates Crowdin display name and base URL without replacing encrypted OAuth client material", async () => {
      const identity = fixture.createWorkosIdentityWithRole("admin");
      await fixture.authHeadersFor(identity);
      const authContext = globalThis.__testApiAuthContext!;

      const credential = await upsertCrowdinOAuthProviderCredential({
        organizationId: authContext.organization.localOrganizationId,
        userId: authContext.user.localUserId,
        role: "admin",
        displayName: "Crowdin Production",
        oauthClient: {
          clientId: "client-id",
          clientSecret: "client-secret",
        },
        baseUrl: "https://crowdin.test/api/v2",
      });

      const updated = await upsertCrowdinOAuthProviderCredential({
        organizationId: authContext.organization.localOrganizationId,
        userId: authContext.user.localUserId,
        role: "admin",
        displayName: "Crowdin Enterprise",
        baseUrl: "https://enterprise.crowdin.test/api/v2",
      });

      expect(updated.id).toBe(credential.id);
      expect(updated.displayName).toBe("Crowdin Enterprise");
      expect(updated.baseUrl).toBe("https://enterprise.crowdin.test/api/v2");
      expect(updated.ciphertext).toBe(credential.ciphertext);
      expect(updated.iv).toBe(credential.iv);
      expect(updated.authTag).toBe(credential.authTag);
      expect(updated.keyVersion).toBe(credential.keyVersion);
    });

    it("requires OAuth client material when creating a new Phrase integration", async () => {
      const identity = fixture.createWorkosIdentityWithRole("admin");
      await fixture.authHeadersFor(identity);
      const authContext = globalThis.__testApiAuthContext!;

      await expect(
        upsertPhraseOAuthProviderCredential({
          organizationId: authContext.organization.localOrganizationId,
          userId: authContext.user.localUserId,
          role: "admin",
          displayName: "Phrase",
        }),
      ).rejects.toThrow("phrase_oauth_client_required");
    });

    it("updates Lokalise settings while preserving existing OAuth client material", async () => {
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

      const updated = await upsertLokaliseOAuthProviderCredential({
        organizationId: authContext.organization.localOrganizationId,
        userId: authContext.user.localUserId,
        role: "admin",
        displayName: "Lokalise EU",
      });

      expect(updated.id).toBe(credential.id);
      expect(updated.displayName).toBe("Lokalise EU");
      expect(updated.ciphertext).toBe(credential.ciphertext);
    });

    it("replaces encrypted OAuth material when switching Crowdin to PAT mode", async () => {
      const identity = fixture.createWorkosIdentityWithRole("admin");
      await fixture.authHeadersFor(identity);
      const authContext = globalThis.__testApiAuthContext!;

      const credential = await upsertCrowdinOAuthProviderCredential({
        organizationId: authContext.organization.localOrganizationId,
        userId: authContext.user.localUserId,
        role: "admin",
        displayName: "Crowdin Production",
        oauthClient: {
          clientId: "client-id",
          clientSecret: "client-secret",
        },
        baseUrl: "https://crowdin.test/api/v2",
      });

      const updated = await upsertCrowdinPatProviderCredential({
        organizationId: authContext.organization.localOrganizationId,
        userId: authContext.user.localUserId,
        role: "admin",
        displayName: "Crowdin Production",
        baseUrl: "https://crowdin.test/api/v2",
      });

      expect(updated.id).toBe(credential.id);
      expect(updated.authMode).toBe("pat");
      expect(updated.maskedSecretSuffix).toBe("pat");
      expect(updated.ciphertext).not.toBe(credential.ciphertext);
      expect(() => decryptCrowdinOAuthTokenBundle(updated)).toThrow("crowdin_oauth_token_invalid");

      const secretMaterial = unwrapProviderCredentialCrypto(
        decryptProviderCredential({
          algorithm: updated.encryptionAlgorithm,
          keyVersion: updated.keyVersion,
          ciphertext: updated.ciphertext,
          iv: updated.iv,
          authTag: updated.authTag,
        }),
      );
      expect(JSON.parse(secretMaterial)).toEqual({ kind: "crowdin_pat" });
    });

    it("deactivates the provider's synced projects when the connection is deleted", async () => {
      const identity = fixture.createWorkosIdentityWithRole("admin");
      await fixture.authHeadersFor(identity);
      const authContext = globalThis.__testApiAuthContext!;
      const organizationId = authContext.organization.localOrganizationId;

      const credential = await upsertCrowdinPatProviderCredential({
        organizationId,
        userId: authContext.user.localUserId,
        role: "admin",
        displayName: "Crowdin Production",
        baseUrl: "https://crowdin.test/api/v2",
      });
      const syncedProjectId = `ext:crowdin:${organizationId}-synced`;
      const nativeProjectId = `${organizationId}-native`;
      await db.insert(schema.projects).values([
        {
          id: syncedProjectId,
          identifier: uniqueTestProjectIdentifier(),
          organizationId,
          createdByUserId: authContext.user.localUserId,
          name: "Synced",
          source: "external_tms",
          externalProviderKind: "crowdin",
          externalProjectId: "synced",
          externalProviderCredentialId: credential.id,
        },
        {
          id: nativeProjectId,
          identifier: uniqueTestProjectIdentifier(),
          organizationId,
          createdByUserId: authContext.user.localUserId,
          name: "Native",
        },
      ]);

      await expect(
        deleteOrganizationExternalTmsProviderCredential({
          organizationId,
          role: "admin",
          providerKind: "crowdin",
        }),
      ).resolves.toBe(credential.id);

      const projects = await db
        .select({
          id: schema.projects.id,
          isActive: schema.projects.isActive,
        })
        .from(schema.projects)
        .where(eq(schema.projects.organizationId, organizationId));
      expect(Object.fromEntries(projects.map((project) => [project.id, project.isActive]))).toEqual(
        {
          [syncedProjectId]: false,
          [nativeProjectId]: true,
        },
      );
    });

    it("removes Crowdin user connections when switching between OAuth and PAT mode", async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
      const identity = fixture.createWorkosIdentityWithRole("admin");
      await fixture.authHeadersFor(identity);
      const authContext = globalThis.__testApiAuthContext!;

      const credential = await upsertCrowdinOAuthProviderCredential({
        organizationId: authContext.organization.localOrganizationId,
        userId: authContext.user.localUserId,
        role: "admin",
        displayName: "Crowdin Production",
        oauthClient: {
          clientId: "client-id",
          clientSecret: "client-secret",
        },
        tokenBundle: {
          clientId: "client-id",
          clientSecret: "client-secret",
          accessToken: "fresh-access-token",
          refreshToken: "refresh-token",
          tokenType: "bearer",
          expiresAt: "2026-01-01T01:00:00.000Z",
        },
        baseUrl: "https://crowdin.test/api/v2",
      });

      const upsertResult = await crowdinAuth.upsertUserConnection({
        organizationId: authContext.organization.localOrganizationId,
        userId: authContext.user.localUserId,
        providerCredentialId: credential.id,
        tokenBundle: {
          clientId: "client-id",
          clientSecret: "client-secret",
          accessToken: "user-access-token",
          refreshToken: "user-refresh-token",
          tokenType: "bearer",
          expiresAt: "2026-01-01T01:00:00.000Z",
        },
        crowdinUser: {
          id: 12345,
          username: "crowdin-user",
        },
      });
      expect(isErr(upsertResult)).toBe(false);

      await upsertCrowdinPatProviderCredential({
        organizationId: authContext.organization.localOrganizationId,
        userId: authContext.user.localUserId,
        role: "admin",
        displayName: "Crowdin Production",
        baseUrl: "https://crowdin.test/api/v2",
      });

      const connection = await crowdinAuth.getUserConnection({
        organizationId: authContext.organization.localOrganizationId,
        userId: authContext.user.localUserId,
      });
      expect(connection).toBeNull();
    });
  });

  describe("resolveExternalTmsSecretMaterial", () => {
    it("requires a user connection for Crowdin OAuth access tokens", async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));

      const identity = fixture.createWorkosIdentityWithRole("admin");
      await fixture.authHeadersFor(identity);
      const authContext = globalThis.__testApiAuthContext!;
      const credential = await upsertCrowdinOAuthProviderCredential({
        organizationId: authContext.organization.localOrganizationId,
        userId: authContext.user.localUserId,
        role: "admin",
        displayName: "Crowdin",
        tokenBundle: {
          clientId: "client-id",
          clientSecret: "client-secret",
          accessToken: "fresh-access-token",
          refreshToken: "refresh-token",
          tokenType: "bearer",
          expiresAt: "2026-01-01T01:00:00.000Z",
        },
      });
      const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));

      await expect(
        resolveExternalTmsSecretMaterial({ credential, fetchFn: fetchMock }),
      ).rejects.toThrow("crowdin_user_connection_required");
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("does not refresh deprecated org Crowdin OAuth token bundles", async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));

      const identity = fixture.createWorkosIdentityWithRole("admin");
      await fixture.authHeadersFor(identity);
      const authContext = globalThis.__testApiAuthContext!;
      const credential = await upsertCrowdinOAuthProviderCredential({
        organizationId: authContext.organization.localOrganizationId,
        userId: authContext.user.localUserId,
        role: "admin",
        displayName: "Crowdin",
        tokenBundle: {
          clientId: "client-id",
          clientSecret: "client-secret",
          accessToken: "expired-access-token",
          refreshToken: "old-refresh-token",
          tokenType: "bearer",
          expiresAt: "2025-12-31T23:00:00.000Z",
        },
      });
      const fetchMock = vi.fn(async () => {
        return new Response(
          JSON.stringify({
            access_token: "new-access-token",
            refresh_token: "new-refresh-token",
            token_type: "bearer",
            expires_in: 7200,
          }),
          { status: 200 },
        );
      });

      await expect(
        resolveExternalTmsSecretMaterial({ credential, fetchFn: fetchMock }),
      ).rejects.toThrow("crowdin_user_connection_required");
      expect(fetchMock).not.toHaveBeenCalled();

      const [updatedCredential] = await db
        .select()
        .from(schema.organizationExternalTmsProviderCredentials)
        .where(eq(schema.organizationExternalTmsProviderCredentials.id, credential.id))
        .limit(1);
      expect(updatedCredential!.oauthExpiresAt).toBeNull();
    });

    it.each([
      {
        provider: "Phrase",
        upsert: upsertPhraseOAuthProviderCredential,
        errorCode: "phrase_user_connection_required",
      },
      {
        provider: "Lokalise",
        upsert: upsertLokaliseOAuthProviderCredential,
        errorCode: "lokalise_user_connection_required",
      },
    ])(
      "requires a user connection for $provider OAuth access tokens",
      async ({ provider, upsert, errorCode }) => {
        const identity = fixture.createWorkosIdentityWithRole("admin");
        await fixture.authHeadersFor(identity);
        const authContext = globalThis.__testApiAuthContext!;
        const credential = await upsert({
          organizationId: authContext.organization.localOrganizationId,
          userId: authContext.user.localUserId,
          role: "admin",
          displayName: provider,
          oauthClient: {
            clientId: "client-id",
            clientSecret: "client-secret",
          },
        });
        const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));

        await expect(
          resolveExternalTmsSecretMaterial({ credential, fetchFn: fetchMock }),
        ).rejects.toThrow(errorCode);
        expect(fetchMock).not.toHaveBeenCalled();
      },
    );

    it("rejects legacy Crowdin api_token credentials", async () => {
      const identity = fixture.createWorkosIdentityWithRole("admin");
      await fixture.authHeadersFor(identity);
      const authContext = globalThis.__testApiAuthContext!;
      const credential = await upsertOrganizationExternalTmsProviderCredential({
        organizationId: authContext.organization.localOrganizationId,
        userId: authContext.user.localUserId,
        role: "admin",
        providerKind: "crowdin",
        displayName: "Crowdin",
        secretMaterial: "legacy-shared-token",
        baseUrl: EXAMPLE_CROWDIN_ENTERPRISE_API_BASE_URL,
      });
      const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));

      await expect(
        resolveExternalTmsSecretMaterial({ credential, fetchFn: fetchMock }),
      ).rejects.toThrow("crowdin_legacy_api_token_deprecated");
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});
