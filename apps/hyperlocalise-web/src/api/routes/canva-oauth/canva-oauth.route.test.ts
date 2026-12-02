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

import { createHash } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { testClient } from "hono/testing";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  verifyCanvaUserTokenMock: vi.fn(async () => ({ userId: "canva-user", brandId: "brand-1" })),
  resolveApiAuthContextFromSessionMock: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return {
    ...actual,
    resolveApiAuthContextFromSession: mocks.resolveApiAuthContextFromSessionMock,
  };
});

vi.mock("@/lib/canva/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/canva/auth")>();
  return {
    ...actual,
    verifyCanvaUserToken: mocks.verifyCanvaUserTokenMock,
  };
});

import { createApp } from "@/api/app";
import * as policy from "@/api/auth/policy";
import { revokeOrganizationMembershipAccess } from "@/api/auth/workos-sync";
import type { AppType } from "@/api/typed-app";
import {
  CANVA_OAUTH_DEFAULT_TARGET_LOCALES,
  createCanvaConnection,
  listCanvaConnections,
} from "@/lib/canva/connections";
import {
  CANVA_OAUTH_REQUEST_COOKIE,
  createCanvaOauthAuthorizationRequest,
  digestCanvaOauthToken,
  listCanvaOauthConsentWorkspaces,
} from "@/lib/canva/oauth";
import { env } from "@/lib/env";
import { db, schema } from "@/lib/database/client";
import { createApiKeyTestFixture } from "@/api/routes/api-key/api-key.fixture";
import { createProjectTestFixture } from "@/api/routes/project/project.fixture";

const app = createApp();
const client = testClient<AppType>(app);
const apiKeyFixture = createApiKeyTestFixture();
const projectFixture = createProjectTestFixture();

const REDIRECT_URI = "https://www.canva.com/apps/oauth/authorized";
const VERIFIER = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~";
const publicAppOrigin = new URL(env.HYPERLOCALISE_PUBLIC_APP_URL!).origin;

function pkceChallenge(verifier: string) {
  return createHash("sha256").update(verifier).digest("base64url");
}

function basicAuthHeader() {
  return `Basic ${Buffer.from(`${env.CANVA_OAUTH_CLIENT_ID}:${env.CANVA_OAUTH_CLIENT_SECRET}`).toString("base64")}`;
}

function requestCookie() {
  return createCanvaOauthAuthorizationRequest({
    clientId: env.CANVA_OAUTH_CLIENT_ID ?? "test-canva-oauth-client",
    redirectUri: REDIRECT_URI,
    codeChallenge: pkceChallenge(VERIFIER),
    codeChallengeMethod: "S256",
    scope: "canva",
    state: "canva-state",
  });
}

async function createConnectedWorkspace() {
  const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
  await apiKeyFixture.authHeadersFor(identity);
  const auth = globalThis.__testApiAuthContext!;
  const { apiKey } = await apiKeyFixture.createOwnedApiKey(identity, {
    name: "Canva OAuth key",
  });
  const projectResponse = await projectFixture.createProjectViaApi(identity);
  const projectBody = (await projectResponse.json()) as { project: { id: string } };
  const created = await createCanvaConnection({
    organizationId: auth.organization.localOrganizationId,
    userId: auth.user.localUserId,
    displayName: "Canva OAuth",
    apiKeyId: apiKey.id,
    projectId: projectBody.project.id,
  });

  return { auth, created, identity };
}

async function consentCanvaAuthorizationCode(organizationId: string) {
  const consentResponse = await app.request("http://localhost/api/oauth/canva/consent", {
    method: "POST",
    headers: {
      cookie: `${CANVA_OAUTH_REQUEST_COOKIE}=${requestCookie()}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ organizationId }).toString(),
  });
  const code = new URL(consentResponse.headers.get("location") ?? "").searchParams.get("code");
  expect(code).toBeTruthy();
  return code ?? "";
}

async function exchangeCanvaAuthorizationCode(code: string) {
  return app.request("http://localhost/api/oauth/canva/token", {
    method: "POST",
    headers: {
      authorization: basicAuthHeader(),
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: REDIRECT_URI,
      code_verifier: VERIFIER,
    }).toString(),
  });
}

async function issueCanvaOauthTokens(organizationId: string) {
  const tokenResponse = await exchangeCanvaAuthorizationCode(
    await consentCanvaAuthorizationCode(organizationId),
  );
  expect(tokenResponse.status).toBe(200);
  return (await tokenResponse.json()) as {
    access_token: string;
    refresh_token: string;
  };
}

describe("canvaOauthRoutes", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await apiKeyFixture.cleanup();
    await projectFixture.cleanup();
  });

  it("lists write-capable workspaces for OAuth consent", async () => {
    const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
    await apiKeyFixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext!;

    const workspaces = await listCanvaOauthConsentWorkspaces(auth.user.localUserId);
    expect(
      workspaces.some(
        (workspace) => workspace.organizationId === auth.organization.localOrganizationId,
      ),
    ).toBe(true);
  });

  it("reuses an existing Canva connection when consent selects the workspace", async () => {
    const { auth, created } = await createConnectedWorkspace();

    const consentResponse = await app.request("http://localhost/api/oauth/canva/consent", {
      method: "POST",
      headers: {
        cookie: `${CANVA_OAUTH_REQUEST_COOKIE}=${requestCookie()}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        organizationId: auth.organization.localOrganizationId,
      }).toString(),
    });

    expect(consentResponse.status).toBe(302);
    expect(
      new URL(consentResponse.headers.get("location") ?? "").searchParams.get("code"),
    ).toBeTruthy();

    const connections = await listCanvaConnections({
      organizationId: auth.organization.localOrganizationId,
    });
    expect(connections).toHaveLength(1);
    expect(connections[0]?.id).toBe(created.connection.id);
  });

  it("publishes authorization server metadata", async () => {
    const response = await app.request(
      "http://localhost/api/oauth/canva/.well-known/oauth-authorization-server",
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(
      expect.objectContaining({
        authorization_endpoint: `${publicAppOrigin}/api/oauth/canva/authorize`,
        token_endpoint: `${publicAppOrigin}/api/oauth/canva/token`,
        revocation_endpoint: `${publicAppOrigin}/api/oauth/canva/revoke`,
        code_challenge_methods_supported: ["S256"],
        grant_types_supported: ["authorization_code", "refresh_token"],
      }),
    );
  });

  it("rejects authorize requests with an unknown client", async () => {
    const url = new URL("http://localhost/api/oauth/canva/authorize");
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", "unknown-client");
    url.searchParams.set("redirect_uri", REDIRECT_URI);
    url.searchParams.set("code_challenge", pkceChallenge(VERIFIER));
    url.searchParams.set("code_challenge_method", "S256");

    const response = await app.request(url);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "invalid_client" });
  });

  it("redirects unauthenticated users to sign-in on the public app origin", async () => {
    const url = new URL("http://localhost/api/oauth/canva/authorize");
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", env.CANVA_OAUTH_CLIENT_ID ?? "");
    url.searchParams.set("redirect_uri", REDIRECT_URI);
    url.searchParams.set("code_challenge", pkceChallenge(VERIFIER));
    url.searchParams.set("code_challenge_method", "S256");

    const response = await app.request(url);
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      `${publicAppOrigin}/auth/sign-in?returnTo=%2Fen%2Fconnect%2Fcanva%2Foauth`,
    );
  });

  it("redirects signed-in users to the consent page", async () => {
    const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
    await apiKeyFixture.authHeadersFor(identity);

    const url = new URL("http://localhost/api/oauth/canva/authorize");
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", env.CANVA_OAUTH_CLIENT_ID ?? "");
    url.searchParams.set("redirect_uri", REDIRECT_URI);
    url.searchParams.set("code_challenge", pkceChallenge(VERIFIER));
    url.searchParams.set("code_challenge_method", "S256");
    url.searchParams.set("state", "canva-state");

    const response = await app.request(url);
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toContain("/en/connect/canva/oauth");
    expect(response.headers.get("set-cookie")).toContain(CANVA_OAUTH_REQUEST_COOKIE);
  });

  it("issues, refreshes, and revokes Canva OAuth tokens", async () => {
    const { auth, created } = await createConnectedWorkspace();

    const consentResponse = await app.request("http://localhost/api/oauth/canva/consent", {
      method: "POST",
      headers: {
        cookie: `${CANVA_OAUTH_REQUEST_COOKIE}=${requestCookie()}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        organizationId: auth.organization.localOrganizationId,
      }).toString(),
    });

    expect(consentResponse.status).toBe(302);
    const consentLocation = new URL(consentResponse.headers.get("location") ?? "");
    expect(consentLocation.origin + consentLocation.pathname).toBe(REDIRECT_URI);
    expect(consentLocation.searchParams.get("state")).toBe("canva-state");
    const code = consentLocation.searchParams.get("code");
    expect(code).toBeTruthy();

    const tokenResponse = await app.request("http://localhost/api/oauth/canva/token", {
      method: "POST",
      headers: {
        authorization: basicAuthHeader(),
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: code ?? "",
        redirect_uri: REDIRECT_URI,
        code_verifier: VERIFIER,
      }).toString(),
    });

    expect(tokenResponse.status).toBe(200);
    const tokens = (await tokenResponse.json()) as {
      access_token: string;
      refresh_token: string;
      token_type: string;
      expires_in: number;
    };
    expect(tokens.token_type).toBe("Bearer");
    expect(tokens.access_token).toMatch(/^hl_canva_at_/);
    expect(tokens.refresh_token).toMatch(/^hl_canva_rt_/);
    expect(tokens.expires_in).toBe(3600);

    const replay = await app.request("http://localhost/api/oauth/canva/token", {
      method: "POST",
      headers: {
        authorization: basicAuthHeader(),
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: code ?? "",
        redirect_uri: REDIRECT_URI,
        code_verifier: VERIFIER,
      }).toString(),
    });
    expect(replay.status).toBe(400);

    const sessionResponse = await client.api.integrations.canva.session.$get(
      {},
      {
        headers: {
          "X-Hyperlocalise-Access-Token": tokens.access_token,
          Authorization: "Bearer canva-user-jwt",
        },
      },
    );
    expect(sessionResponse.status).toBe(200);
    const sessionBody = (await sessionResponse.json()) as {
      session: { connection: { id: string } };
    };
    expect(sessionBody.session.connection.id).toBe(created.connection.id);

    const refreshResponse = await app.request("http://localhost/api/oauth/canva/token", {
      method: "POST",
      headers: {
        authorization: basicAuthHeader(),
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: tokens.refresh_token,
      }).toString(),
    });
    expect(refreshResponse.status).toBe(200);
    const refreshed = (await refreshResponse.json()) as {
      access_token: string;
      refresh_token: string;
    };
    expect(refreshed.access_token).toMatch(/^hl_canva_at_/);
    expect(refreshed.refresh_token).not.toBe(tokens.refresh_token);

    const revokeResponse = await app.request("http://localhost/api/oauth/canva/revoke", {
      method: "POST",
      headers: {
        authorization: basicAuthHeader(),
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ token: refreshed.refresh_token }).toString(),
    });
    expect(revokeResponse.status).toBe(200);

    const revokedRefresh = await app.request("http://localhost/api/oauth/canva/token", {
      method: "POST",
      headers: {
        authorization: basicAuthHeader(),
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refreshed.refresh_token,
      }).toString(),
    });
    expect(revokedRefresh.status).toBe(400);
  });

  it("rejects refresh and access after the member leaves the organization", async () => {
    const { auth, created } = await createConnectedWorkspace();
    const tokens = await issueCanvaOauthTokens(auth.organization.localOrganizationId);

    await db
      .delete(schema.organizationMemberships)
      .where(
        and(
          eq(schema.organizationMemberships.userId, auth.user.localUserId),
          eq(schema.organizationMemberships.organizationId, auth.organization.localOrganizationId),
        ),
      );

    const sessionResponse = await client.api.integrations.canva.session.$get(
      {},
      {
        headers: {
          "X-Hyperlocalise-Access-Token": tokens.access_token,
          Authorization: "Bearer canva-user-jwt",
        },
      },
    );
    expect(sessionResponse.status).toBe(401);

    const refreshResponse = await app.request("http://localhost/api/oauth/canva/token", {
      method: "POST",
      headers: {
        authorization: basicAuthHeader(),
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: tokens.refresh_token,
      }).toString(),
    });
    expect(refreshResponse.status).toBe(400);

    const [revoked] = await db
      .select({ revokedAt: schema.canvaOauthTokens.revokedAt })
      .from(schema.canvaOauthTokens)
      .where(
        eq(schema.canvaOauthTokens.refreshTokenHash, digestCanvaOauthToken(tokens.refresh_token)),
      )
      .limit(1);
    expect(revoked?.revokedAt).not.toBeNull();
  });

  it("does not extend refresh token expiry when rotating tokens", async () => {
    const { auth, created } = await createConnectedWorkspace();
    const tokens = await issueCanvaOauthTokens(auth.organization.localOrganizationId);

    const [before] = await db
      .select({ refreshTokenExpiresAt: schema.canvaOauthTokens.refreshTokenExpiresAt })
      .from(schema.canvaOauthTokens)
      .where(
        eq(schema.canvaOauthTokens.refreshTokenHash, digestCanvaOauthToken(tokens.refresh_token)),
      )
      .limit(1);
    expect(before).toBeDefined();

    const refreshResponse = await app.request("http://localhost/api/oauth/canva/token", {
      method: "POST",
      headers: {
        authorization: basicAuthHeader(),
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: tokens.refresh_token,
      }).toString(),
    });
    expect(refreshResponse.status).toBe(200);
    const refreshed = (await refreshResponse.json()) as { refresh_token: string };

    const [after] = await db
      .select({ refreshTokenExpiresAt: schema.canvaOauthTokens.refreshTokenExpiresAt })
      .from(schema.canvaOauthTokens)
      .where(
        eq(
          schema.canvaOauthTokens.refreshTokenHash,
          digestCanvaOauthToken(refreshed.refresh_token),
        ),
      )
      .limit(1);
    expect(after?.refreshTokenExpiresAt.getTime()).toBe(before!.refreshTokenExpiresAt.getTime());
  });

  it("rejects refresh after the original 90-day lifetime even if expiry was previously slid", async () => {
    const { auth, created } = await createConnectedWorkspace();
    const tokens = await issueCanvaOauthTokens(auth.organization.localOrganizationId);

    await db
      .update(schema.canvaOauthTokens)
      .set({
        createdAt: new Date(Date.now() - 91 * 24 * 60 * 60 * 1000),
        refreshTokenExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      })
      .where(
        eq(schema.canvaOauthTokens.refreshTokenHash, digestCanvaOauthToken(tokens.refresh_token)),
      );

    const refreshResponse = await app.request("http://localhost/api/oauth/canva/token", {
      method: "POST",
      headers: {
        authorization: basicAuthHeader(),
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: tokens.refresh_token,
      }).toString(),
    });
    expect(refreshResponse.status).toBe(400);
  });

  it("rejects authorization-code exchange after membership removal", async () => {
    const { auth, identity } = await createConnectedWorkspace();
    const code = await consentCanvaAuthorizationCode(auth.organization.localOrganizationId);

    await revokeOrganizationMembershipAccess(db, {
      workosMembershipId: identity.membership.workosMembershipId,
      workosOrganizationId: identity.organization.workosOrganizationId,
      workosUserId: identity.user.workosUserId,
    });

    const tokenResponse = await exchangeCanvaAuthorizationCode(code);
    expect(tokenResponse.status).toBe(400);
  });

  it("does not leave an unrevoked Canva token when membership is removed during code exchange", async () => {
    const { auth, identity } = await createConnectedWorkspace();
    const code = await consentCanvaAuthorizationCode(auth.organization.localOrganizationId);

    const [tokenResponse] = await Promise.all([
      exchangeCanvaAuthorizationCode(code),
      revokeOrganizationMembershipAccess(db, {
        workosMembershipId: identity.membership.workosMembershipId,
        workosOrganizationId: identity.organization.workosOrganizationId,
        workosUserId: identity.user.workosUserId,
      }),
    ]);
    expect([200, 400]).toContain(tokenResponse.status);

    const leftover = await db
      .select({ revokedAt: schema.canvaOauthTokens.revokedAt })
      .from(schema.canvaOauthTokens)
      .where(
        and(
          eq(schema.canvaOauthTokens.userId, auth.user.localUserId),
          eq(schema.canvaOauthTokens.organizationId, auth.organization.localOrganizationId),
        ),
      );
    expect(leftover.some((token) => token.revokedAt === null)).toBe(false);
  });

  it("creates a PAT and Canva connection when consent has no connection", async () => {
    const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
    await apiKeyFixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext!;

    const firstConsent = await app.request("http://localhost/api/oauth/canva/consent", {
      method: "POST",
      headers: {
        cookie: `${CANVA_OAUTH_REQUEST_COOKIE}=${requestCookie()}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        organizationId: auth.organization.localOrganizationId,
      }).toString(),
    });

    expect(firstConsent.status).toBe(302);
    const firstLocation = new URL(firstConsent.headers.get("location") ?? "");
    expect(firstLocation.searchParams.get("code")).toBeTruthy();

    const created = await listCanvaConnections({
      organizationId: auth.organization.localOrganizationId,
    });
    expect(created).toHaveLength(1);
    expect(created[0]?.displayName).toBe("Canva");
    expect(created[0]?.enabled).toBe(true);
    expect(created[0]?.connectionTokenPrefix).toBeTruthy();

    const [apiKey] = await db
      .select({
        name: schema.organizationApiKeys.name,
        permissions: schema.organizationApiKeys.permissions,
      })
      .from(schema.organizationApiKeys)
      .where(eq(schema.organizationApiKeys.id, created[0]!.apiKeyId))
      .limit(1);
    expect(apiKey?.name).toBe("Canva");
    expect(apiKey?.permissions).toEqual(
      expect.arrayContaining(["files:read", "files:write", "jobs:read", "jobs:write"]),
    );
    expect(created[0]?.projectId).toBeNull();

    const [project] = await db
      .select({
        id: schema.projects.id,
        name: schema.projects.name,
        source: schema.projects.source,
        sourceLocale: schema.projects.sourceLocale,
        targetLocales: schema.projects.targetLocales,
      })
      .from(schema.projects)
      .where(
        and(
          eq(schema.projects.organizationId, auth.organization.localOrganizationId),
          eq(schema.projects.name, "Canva"),
          eq(schema.projects.source, "native"),
        ),
      )
      .limit(1);
    expect(project).toMatchObject({
      name: "Canva",
      source: "native",
      sourceLocale: "en-US",
      targetLocales: [...CANVA_OAUTH_DEFAULT_TARGET_LOCALES],
    });
  });

  it("does not bind a project when native projects already exist", async () => {
    const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
    await apiKeyFixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext!;
    await projectFixture.createProjectViaApi(identity, { name: "Existing native" });

    const consent = await app.request("http://localhost/api/oauth/canva/consent", {
      method: "POST",
      headers: {
        cookie: `${CANVA_OAUTH_REQUEST_COOKIE}=${requestCookie()}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        organizationId: auth.organization.localOrganizationId,
      }).toString(),
    });

    expect(consent.status).toBe(302);
    expect(new URL(consent.headers.get("location") ?? "").searchParams.get("code")).toBeTruthy();

    const connections = await listCanvaConnections({
      organizationId: auth.organization.localOrganizationId,
    });
    expect(connections).toHaveLength(1);
    expect(connections[0]?.projectId).toBeNull();
  });

  it("denies consent when a default project is required but projects:write is missing", async () => {
    const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
    await apiKeyFixture.authHeadersFor(identity);

    const originalHasCapability = policy.hasCapability;
    vi.spyOn(policy, "hasCapability").mockImplementation((role, capability) => {
      if (capability === "projects:write") {
        return false;
      }
      return originalHasCapability(role, capability);
    });

    const auth = globalThis.__testApiAuthContext!;

    const consent = await app.request("http://localhost/api/oauth/canva/consent", {
      method: "POST",
      headers: {
        cookie: `${CANVA_OAUTH_REQUEST_COOKIE}=${requestCookie()}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        organizationId: auth.organization.localOrganizationId,
      }).toString(),
    });

    expect(consent.status).toBe(302);
    const location = new URL(consent.headers.get("location") ?? "");
    expect(location.searchParams.get("error")).toBe("access_denied");
    expect(location.searchParams.get("error_description")).toContain("project");
  });

  it("denies consent when the user cancels", async () => {
    const response = await app.request("http://localhost/api/oauth/canva/deny", {
      method: "POST",
      headers: {
        cookie: `${CANVA_OAUTH_REQUEST_COOKIE}=${requestCookie()}`,
      },
    });

    expect(response.status).toBe(302);
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.searchParams.get("error")).toBe("access_denied");
    expect(location.searchParams.get("state")).toBe("canva-state");
  });
});
