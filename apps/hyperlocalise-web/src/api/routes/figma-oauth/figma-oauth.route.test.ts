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

import { createHash, randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { testClient } from "hono/testing";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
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

import { createApp } from "@/api/app";
import { revokeOrganizationMembershipAccess } from "@/api/auth/workos-sync";
import type { AppType } from "@/api/typed-app";
import { createFigmaConnection } from "@/lib/figma/connections";
import {
  FIGMA_OAUTH_REQUEST_COOKIE,
  createFigmaOauthAuthorizationRequest,
  digestFigmaOauthToken,
  listFigmaOauthConsentWorkspaces,
} from "@/lib/figma/oauth";
import { env } from "@/lib/env";
import { db, schema } from "@/lib/database/client";
import { createApiKeyTestFixture } from "@/api/routes/api-key/api-key.fixture";
import { createProjectTestFixture } from "@/api/routes/project/project.fixture";

const app = createApp();
const client = testClient<AppType>(app);
const apiKeyFixture = createApiKeyTestFixture();
const projectFixture = createProjectTestFixture();

const REDIRECT_URI = "https://www.figma.com/apps/oauth/authorized";
const VERIFIER = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~";
const publicAppOrigin = new URL(env.HYPERLOCALISE_PUBLIC_APP_URL!).origin;

function pkceChallenge(verifier: string) {
  return createHash("sha256").update(verifier).digest("base64url");
}

function basicAuthHeader() {
  return `Basic ${Buffer.from(`${env.FIGMA_OAUTH_CLIENT_ID ?? "test-figma-oauth-client"}:`).toString("base64")}`;
}

function requestCookie() {
  return createFigmaOauthAuthorizationRequest({
    clientId: env.FIGMA_OAUTH_CLIENT_ID ?? "test-figma-oauth-client",
    redirectUri: REDIRECT_URI,
    codeChallenge: pkceChallenge(VERIFIER),
    codeChallengeMethod: "S256",
    scope: "figma",
    state: "figma-state",
  });
}

async function createConnectedWorkspace() {
  const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
  await apiKeyFixture.authHeadersFor(identity);
  const auth = globalThis.__testApiAuthContext!;
  const { apiKey } = await apiKeyFixture.createOwnedApiKey(identity, {
    name: "Figma OAuth key",
  });
  const projectResponse = await projectFixture.createProjectViaApi(identity);
  const projectBody = (await projectResponse.json()) as { project: { id: string } };
  const created = await createFigmaConnection({
    organizationId: auth.organization.localOrganizationId,
    userId: auth.user.localUserId,
    displayName: "Figma OAuth",
    apiKeyId: apiKey.id,
  });
  void projectBody;

  return { auth, created, identity };
}

type ConsentTarget = { organizationId: string; id?: string };

function consentBody(target: ConsentTarget) {
  const body = new URLSearchParams({ organizationId: target.organizationId });
  if (target.id) {
    body.set("connectionId", target.id);
  }
  return body.toString();
}

function postConsent(target: ConsentTarget) {
  return app.request("http://localhost/api/oauth/figma/consent", {
    method: "POST",
    headers: {
      cookie: `${FIGMA_OAUTH_REQUEST_COOKIE}=${requestCookie()}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: consentBody(target),
  });
}

async function consentFigmaAuthorizationCode(target: ConsentTarget) {
  const consentResponse = await postConsent(target);
  const code = new URL(consentResponse.headers.get("location") ?? "").searchParams.get("code");
  expect(code).toBeTruthy();
  return code ?? "";
}

async function exchangeFigmaAuthorizationCode(code: string) {
  return app.request("http://localhost/api/oauth/figma/token", {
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

async function issueFigmaOauthTokens(target: ConsentTarget) {
  const tokenResponse = await exchangeFigmaAuthorizationCode(
    await consentFigmaAuthorizationCode(target),
  );
  expect(tokenResponse.status).toBe(200);
  return (await tokenResponse.json()) as {
    access_token: string;
    refresh_token: string;
  };
}

describe("figmaOauthRoutes", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await apiKeyFixture.cleanup();
    await projectFixture.cleanup();
  });

  it("lists workspaces the user can connect Figma to", async () => {
    const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
    await apiKeyFixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext!;

    const workspaces = await listFigmaOauthConsentWorkspaces(auth.user.localUserId);
    expect(
      workspaces.some(
        (workspace) => workspace.organizationId === auth.organization.localOrganizationId,
      ),
    ).toBe(true);
  });

  it("creates a connection and its key when the workspace has none", async () => {
    const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
    await apiKeyFixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext!;
    const organizationId = auth.organization.localOrganizationId;

    const tokens = await issueFigmaOauthTokens({ organizationId });
    expect(tokens.access_token).toBeTruthy();

    const connections = await db
      .select({ apiKeyId: schema.figmaConnections.apiKeyId })
      .from(schema.figmaConnections)
      .where(eq(schema.figmaConnections.organizationId, organizationId));
    expect(connections).toHaveLength(1);
    const [apiKey] = await db
      .select()
      .from(schema.organizationApiKeys)
      .where(eq(schema.organizationApiKeys.id, connections[0]!.apiKeyId));
    expect(apiKey?.revokedAt).toBeNull();
    expect(apiKey?.createdByUserId).toBe(auth.user.localUserId);
    expect(apiKey?.permissions).toEqual(
      expect.arrayContaining(["files:read", "files:write", "jobs:read", "jobs:write"]),
    );

    await consentFigmaAuthorizationCode({ organizationId });
    const afterSecondConsent = await db
      .select({ id: schema.figmaConnections.id })
      .from(schema.figmaConnections)
      .where(eq(schema.figmaConnections.organizationId, organizationId));
    expect(afterSecondConsent).toHaveLength(1);
  });

  it("gives the connection a new key when its key was revoked", async () => {
    const { created } = await createConnectedWorkspace();
    await db
      .update(schema.organizationApiKeys)
      .set({ revokedAt: new Date() })
      .where(eq(schema.organizationApiKeys.id, created.connection.apiKeyId));

    await consentFigmaAuthorizationCode(created.connection);

    const [connection] = await db
      .select({ apiKeyId: schema.figmaConnections.apiKeyId })
      .from(schema.figmaConnections)
      .where(eq(schema.figmaConnections.id, created.connection.id));
    expect(connection?.apiKeyId).not.toBe(created.connection.apiKeyId);
  });

  it("denies consent for a workspace the user cannot connect", async () => {
    const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
    await apiKeyFixture.authHeadersFor(identity);

    const response = await postConsent({ organizationId: randomUUID() });
    expect(response.status).toBe(302);
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.searchParams.get("error")).toBe("access_denied");
    expect(location.searchParams.get("code")).toBeNull();
  });

  it("publishes authorization server metadata", async () => {
    const response = await app.request(
      "http://localhost/api/oauth/figma/.well-known/oauth-authorization-server",
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(
      expect.objectContaining({
        authorization_endpoint: `${publicAppOrigin}/api/oauth/figma/authorize`,
        token_endpoint: `${publicAppOrigin}/api/oauth/figma/token`,
        revocation_endpoint: `${publicAppOrigin}/api/oauth/figma/revoke`,
        code_challenge_methods_supported: ["S256"],
        grant_types_supported: ["authorization_code", "refresh_token"],
        token_endpoint_auth_methods_supported: ["none"],
      }),
    );
  });

  it("completes OAuth through the server-side handoff", async () => {
    const handoffResponse = await app.request("http://localhost/api/oauth/figma/handoff", {
      method: "POST",
    });
    expect(handoffResponse.status).toBe(201);
    const handoff = (await handoffResponse.json()) as { readKey: string; writeKey: string };

    const completeResponse = await app.request(
      "http://localhost/api/oauth/figma/handoff/complete",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          writeKey: handoff.writeKey,
          code: "oauth-code-from-browser",
        }),
      },
    );
    expect(completeResponse.status).toBe(200);

    const pollResponse = await app.request(
      `http://localhost/api/oauth/figma/handoff/${encodeURIComponent(handoff.readKey)}`,
    );
    expect(pollResponse.status).toBe(200);
    await expect(pollResponse.json()).resolves.toEqual({
      status: "done",
      code: "oauth-code-from-browser",
    });

    const replayPoll = await app.request(
      `http://localhost/api/oauth/figma/handoff/${encodeURIComponent(handoff.readKey)}`,
    );
    expect(replayPoll.status).toBe(200);
    await expect(replayPoll.json()).resolves.toEqual({ status: "expired" });
  });

  it("rejects authorize requests with an unknown client", async () => {
    const url = new URL("http://localhost/api/oauth/figma/authorize");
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
    const url = new URL("http://localhost/api/oauth/figma/authorize");
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", env.FIGMA_OAUTH_CLIENT_ID ?? "");
    url.searchParams.set("redirect_uri", REDIRECT_URI);
    url.searchParams.set("code_challenge", pkceChallenge(VERIFIER));
    url.searchParams.set("code_challenge_method", "S256");

    const response = await app.request(url);
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      `${publicAppOrigin}/auth/sign-in?returnTo=%2Fen%2Fconnect%2Ffigma%2Foauth`,
    );
  });

  it("redirects signed-in users to the consent page", async () => {
    const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
    await apiKeyFixture.authHeadersFor(identity);

    const url = new URL("http://localhost/api/oauth/figma/authorize");
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", env.FIGMA_OAUTH_CLIENT_ID ?? "");
    url.searchParams.set("redirect_uri", REDIRECT_URI);
    url.searchParams.set("code_challenge", pkceChallenge(VERIFIER));
    url.searchParams.set("code_challenge_method", "S256");
    url.searchParams.set("state", "figma-state");

    const response = await app.request(url);
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toContain("/en/connect/figma/oauth");
    expect(response.headers.get("set-cookie")).toContain(FIGMA_OAUTH_REQUEST_COOKIE);
  });

  it("rejects authorization codes when the PKCE verifier does not match", async () => {
    const { created } = await createConnectedWorkspace();

    const consentResponse = await app.request("http://localhost/api/oauth/figma/consent", {
      method: "POST",
      headers: {
        cookie: `${FIGMA_OAUTH_REQUEST_COOKIE}=${requestCookie()}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: consentBody(created.connection),
    });
    const code = new URL(consentResponse.headers.get("location") ?? "").searchParams.get("code");
    expect(code).toBeTruthy();

    const response = await app.request("http://localhost/api/oauth/figma/token", {
      method: "POST",
      headers: {
        authorization: basicAuthHeader(),
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: code ?? "",
        redirect_uri: REDIRECT_URI,
        code_verifier: `${VERIFIER.slice(0, -1)}x`,
      }).toString(),
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "invalid_grant" });
  });

  it("issues, refreshes, and revokes Figma OAuth tokens", async () => {
    const { created } = await createConnectedWorkspace();

    const consentResponse = await app.request("http://localhost/api/oauth/figma/consent", {
      method: "POST",
      headers: {
        cookie: `${FIGMA_OAUTH_REQUEST_COOKIE}=${requestCookie()}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: consentBody(created.connection),
    });

    expect(consentResponse.status).toBe(302);
    const consentLocation = new URL(consentResponse.headers.get("location") ?? "");
    expect(consentLocation.origin + consentLocation.pathname).toBe(REDIRECT_URI);
    expect(consentLocation.searchParams.get("state")).toBe("figma-state");
    const code = consentLocation.searchParams.get("code");
    expect(code).toBeTruthy();

    const tokenResponse = await app.request("http://localhost/api/oauth/figma/token", {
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
    expect(tokens.access_token).toMatch(/^hl_figma_at_/);
    expect(tokens.refresh_token).toMatch(/^hl_figma_rt_/);
    expect(tokens.expires_in).toBe(3600);

    const replay = await app.request("http://localhost/api/oauth/figma/token", {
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

    const sessionResponse = await client.api.integrations.figma.session.$get(
      {},
      {
        headers: {
          "X-Hyperlocalise-Access-Token": tokens.access_token,
        },
      },
    );
    expect(sessionResponse.status).toBe(200);
    const sessionBody = (await sessionResponse.json()) as {
      session: { connection: { id: string } };
    };
    expect(sessionBody.session.connection.id).toBe(created.connection.id);

    const refreshResponse = await app.request("http://localhost/api/oauth/figma/token", {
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
    expect(refreshed.access_token).toMatch(/^hl_figma_at_/);
    expect(refreshed.refresh_token).not.toBe(tokens.refresh_token);

    const revokeResponse = await app.request("http://localhost/api/oauth/figma/revoke", {
      method: "POST",
      headers: {
        authorization: basicAuthHeader(),
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ token: refreshed.refresh_token }).toString(),
    });
    expect(revokeResponse.status).toBe(200);

    const revokedRefresh = await app.request("http://localhost/api/oauth/figma/token", {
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

  it("allows only one concurrent refresh to succeed", async () => {
    const { created } = await createConnectedWorkspace();

    const consentResponse = await app.request("http://localhost/api/oauth/figma/consent", {
      method: "POST",
      headers: {
        cookie: `${FIGMA_OAUTH_REQUEST_COOKIE}=${requestCookie()}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: consentBody(created.connection),
    });
    const consentLocation = new URL(consentResponse.headers.get("location") ?? "");
    const code = consentLocation.searchParams.get("code");
    expect(code).toBeTruthy();

    const tokenResponse = await app.request("http://localhost/api/oauth/figma/token", {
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
    const tokens = (await tokenResponse.json()) as { refresh_token: string };

    const [firstRefresh, secondRefresh] = await Promise.all([
      app.request("http://localhost/api/oauth/figma/token", {
        method: "POST",
        headers: {
          authorization: basicAuthHeader(),
          "content-type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: tokens.refresh_token,
        }).toString(),
      }),
      app.request("http://localhost/api/oauth/figma/token", {
        method: "POST",
        headers: {
          authorization: basicAuthHeader(),
          "content-type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: tokens.refresh_token,
        }).toString(),
      }),
    ]);

    const statuses = [firstRefresh.status, secondRefresh.status].toSorted(
      (left, right) => left - right,
    );
    expect(statuses).toEqual([200, 400]);
  });

  it("rejects refresh and access after the member leaves the organization", async () => {
    const { auth, created } = await createConnectedWorkspace();
    const tokens = await issueFigmaOauthTokens(created.connection);

    await db
      .delete(schema.organizationMemberships)
      .where(
        and(
          eq(schema.organizationMemberships.userId, auth.user.localUserId),
          eq(schema.organizationMemberships.organizationId, auth.organization.localOrganizationId),
        ),
      );

    const sessionResponse = await client.api.integrations.figma.session.$get(
      {},
      {
        headers: {
          "X-Hyperlocalise-Access-Token": tokens.access_token,
        },
      },
    );
    expect(sessionResponse.status).toBe(401);

    const refreshResponse = await app.request("http://localhost/api/oauth/figma/token", {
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
      .select({ revokedAt: schema.figmaOauthTokens.revokedAt })
      .from(schema.figmaOauthTokens)
      .where(
        eq(schema.figmaOauthTokens.refreshTokenHash, digestFigmaOauthToken(tokens.refresh_token)),
      )
      .limit(1);
    expect(revoked?.revokedAt).not.toBeNull();
  });

  it("does not extend refresh token expiry when rotating tokens", async () => {
    const { created } = await createConnectedWorkspace();
    const tokens = await issueFigmaOauthTokens(created.connection);

    const [before] = await db
      .select({ refreshTokenExpiresAt: schema.figmaOauthTokens.refreshTokenExpiresAt })
      .from(schema.figmaOauthTokens)
      .where(
        eq(schema.figmaOauthTokens.refreshTokenHash, digestFigmaOauthToken(tokens.refresh_token)),
      )
      .limit(1);
    expect(before).toBeDefined();

    const refreshResponse = await app.request("http://localhost/api/oauth/figma/token", {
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
      .select({ refreshTokenExpiresAt: schema.figmaOauthTokens.refreshTokenExpiresAt })
      .from(schema.figmaOauthTokens)
      .where(
        eq(
          schema.figmaOauthTokens.refreshTokenHash,
          digestFigmaOauthToken(refreshed.refresh_token),
        ),
      )
      .limit(1);
    expect(after?.refreshTokenExpiresAt.getTime()).toBe(before!.refreshTokenExpiresAt.getTime());
  });

  it("rejects refresh after the original 90-day lifetime even if expiry was previously slid", async () => {
    const { created } = await createConnectedWorkspace();
    const tokens = await issueFigmaOauthTokens(created.connection);

    await db
      .update(schema.figmaOauthTokens)
      .set({
        createdAt: new Date(Date.now() - 91 * 24 * 60 * 60 * 1000),
        refreshTokenExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      })
      .where(
        eq(schema.figmaOauthTokens.refreshTokenHash, digestFigmaOauthToken(tokens.refresh_token)),
      );

    const refreshResponse = await app.request("http://localhost/api/oauth/figma/token", {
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
    const { created, identity } = await createConnectedWorkspace();
    const code = await consentFigmaAuthorizationCode(created.connection);

    await revokeOrganizationMembershipAccess(db, {
      workosMembershipId: identity.membership.workosMembershipId,
      workosOrganizationId: identity.organization.workosOrganizationId,
      workosUserId: identity.user.workosUserId,
    });

    const tokenResponse = await exchangeFigmaAuthorizationCode(code);
    expect(tokenResponse.status).toBe(400);
  });

  it("does not leave an unrevoked Figma token when membership is removed during code exchange", async () => {
    const { auth, created, identity } = await createConnectedWorkspace();
    const code = await consentFigmaAuthorizationCode(created.connection);

    const [tokenResponse] = await Promise.all([
      exchangeFigmaAuthorizationCode(code),
      revokeOrganizationMembershipAccess(db, {
        workosMembershipId: identity.membership.workosMembershipId,
        workosOrganizationId: identity.organization.workosOrganizationId,
        workosUserId: identity.user.workosUserId,
      }),
    ]);
    expect([200, 400]).toContain(tokenResponse.status);

    const leftover = await db
      .select({ revokedAt: schema.figmaOauthTokens.revokedAt })
      .from(schema.figmaOauthTokens)
      .where(
        and(
          eq(schema.figmaOauthTokens.userId, auth.user.localUserId),
          eq(schema.figmaOauthTokens.organizationId, auth.organization.localOrganizationId),
        ),
      );
    expect(leftover.some((token) => token.revokedAt === null)).toBe(false);
  });

  it("denies consent when the user cancels", async () => {
    const response = await app.request("http://localhost/api/oauth/figma/deny", {
      method: "POST",
      headers: {
        cookie: `${FIGMA_OAUTH_REQUEST_COOKIE}=${requestCookie()}`,
      },
    });

    expect(response.status).toBe(302);
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.searchParams.get("error")).toBe("access_denied");
    expect(location.searchParams.get("state")).toBe("figma-state");
  });
});
