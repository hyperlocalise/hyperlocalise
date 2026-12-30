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
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { OAuthProtectedResourceMetadataSchema } from "@modelcontextprotocol/sdk/shared/auth.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ListToolsResult } from "@modelcontextprotocol/sdk/types.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { organizationIssueService } from "@/lib/projects/issue-sheet/organization-issue-service";
import { IssueSheetService } from "@/lib/projects/issue-sheet/issue-sheet-service";
import { IssueSheetCommentService } from "@/lib/projects/issue-sheet/issue-sheet-comment-service";
import { normalizeTranslationMemorySourceText } from "@/lib/translation/normalizeTranslationMemorySourceText";

import {
  createAuthorizationCode,
  createMcpAuthorizationRequest,
  createMcpConsentGrant,
  generateMcpToken,
  hashMcpToken,
  MCP_AUTH_REQUEST_COOKIE,
  MCP_CONSENT_COOKIE,
  parseMcpAuthorizationRequest,
} from "@/api/auth/mcp";
import { listMcpConsentWorkspaces } from "@/api/auth/mcp-consent";
import { createMcpTestApp } from "@/api/routes/mcp/mcp.fixture";
import { createApp } from "@/api/app";
import { db, schema } from "@/lib/database/client";
import { env } from "@/lib/env";

import { createProjectTestFixture } from "../project/project.fixture";
import {
  insertCompletedPublicFileJob,
  insertPublicTranslationJob,
  insertStoredSourceFile,
} from "../public-jobs/public-jobs.fixture";
import {
  createRepositorySourceFileVersion,
  ensureRepositorySourceFile,
} from "@/lib/file-storage/records";
import {
  setProjectTranslationKeysHidden,
  upsertProjectTranslationKeysFromEntries,
} from "@/lib/projects/translations/project-translation-service";
import { projectBranchService } from "@/lib/projects/branches/project-branch-service";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { setCatSegmentLocks } from "@/lib/projects/content-editor/content-editor-segment-lock-service";
import { PRODUCT_USAGE_ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { serverAnalytics } from "@/lib/analytics/server";
import { maxPublicUploadBytes } from "@/api/routes/public-files/public-files.schema";
import { NativeGlossary } from "@/lib/glossary/native-glossary";
import { err, ok } from "@/lib/primitives/result/results";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import type { UploadedGuidelinesContext } from "@/lib/knowledge-memory/uploaded-guidelines-context";

const { resolveApiAuthContextFromSessionMock, resolveWorkspaceKnowledgeFlagMock } = vi.hoisted(
  () => ({
    resolveApiAuthContextFromSessionMock: vi.fn(
      (options) =>
        globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
        globalThis.__testApiAuthContext ??
        null,
    ),
    resolveWorkspaceKnowledgeFlagMock: vi.fn(async () => true),
  }),
);

vi.mock("@/lib/activity-log/query-events", () => ({
  enqueueQueryCreatedActivity: vi.fn(),
  enqueueQueryDeletedActivity: vi.fn(),
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return {
    ...actual,
    resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock,
  };
});

vi.mock("@/lib/flags/workspace-flags", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/flags/workspace-flags")>();

  return {
    ...actual,
    resolveWorkspaceKnowledgeFlag: resolveWorkspaceKnowledgeFlagMock,
  };
});

const { guidelineInternalCheckMock } = vi.hoisted(() => ({
  guidelineInternalCheckMock: vi.fn(),
}));

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({
    guidelines: { internalCheck: guidelineInternalCheckMock },
  }),
}));

const loadSourceFormatDownloadMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/projects/files/source-format-translation-download", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/lib/projects/files/source-format-translation-download")
  >()),
  loadProjectSourceFormatTranslationDownload: loadSourceFormatDownloadMock,
}));

const loadUploadedGuidelinesContextMock = vi.hoisted(() =>
  vi.fn(async (): Promise<UploadedGuidelinesContext> => ({ text: "", documents: [] })),
);

vi.mock("@/lib/knowledge-memory/uploaded-guidelines-context", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/knowledge-memory/uploaded-guidelines-context")>();
  return {
    ...actual,
    loadUploadedGuidelinesContext: loadUploadedGuidelinesContextMock,
  };
});

const { resolveMcpClientMetadataMock } = vi.hoisted(() => ({
  resolveMcpClientMetadataMock: vi.fn(),
}));

vi.mock("@/api/auth/mcp-client-metadata", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/mcp-client-metadata")>();

  return {
    ...actual,
    resolveMcpClientMetadata: resolveMcpClientMetadataMock,
  };
});

const { translationJobEnqueueMock } = vi.hoisted(() => ({
  translationJobEnqueueMock: vi.fn(async () => ({
    ids: ["workflow_run_mcp_string"],
  })),
}));

vi.mock("@/lib/workflow/queues", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/workflow/queues")>();

  return {
    ...actual,
    createTranslationJobEventQueue: () => ({
      enqueue: translationJobEnqueueMock,
    }),
  };
});

const { ensureAiFeaturesAllowedMock, isAutumnBooleanFeatureEnabledMock } = vi.hoisted(() => ({
  ensureAiFeaturesAllowedMock:
    vi.fn<typeof import("@/lib/billing/ai-features").ensureAiFeaturesAllowed>(),
  isAutumnBooleanFeatureEnabledMock:
    vi.fn<
      typeof import("@/lib/billing/autumn-boolean-feature-access").isAutumnBooleanFeatureEnabled
    >(),
}));

vi.mock("@/lib/billing/ai-features", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/billing/ai-features")>();

  return {
    ...actual,
    ensureAiFeaturesAllowed: ensureAiFeaturesAllowedMock,
  };
});

vi.mock("@/lib/billing/autumn-boolean-feature-access", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/billing/autumn-boolean-feature-access")>();

  return {
    ...actual,
    isAutumnBooleanFeatureEnabled: isAutumnBooleanFeatureEnabledMock,
  };
});

const app = createMcpTestApp();
const mcpClient = testClient(app);
const apiApp = createApp();
const fixture = createProjectTestFixture();
const originalMcpAuthEnabled = env.MCP_AUTH_ENABLED;
const originalMcpAllowDynamicRegistration = env.MCP_ALLOW_DYNAMIC_REGISTRATION;
const originalMcpZernioToolsEnabled = env.MCP_ZERNIO_TOOLS_ENABLED;

function setMcpZernioToolsEnabled(value: boolean) {
  Object.defineProperty(env, "MCP_ZERNIO_TOOLS_ENABLED", { configurable: true, value });
}

function setMcpAllowDynamicRegistration(value: boolean) {
  Object.defineProperty(env, "MCP_ALLOW_DYNAMIC_REGISTRATION", {
    configurable: true,
    value,
  });
}

function pkceChallenge(verifier: string) {
  return createHash("sha256").update(verifier).digest("base64url");
}

async function exchangeCode(input: { code: string; verifier: string }) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: input.code,
    client_id: "test-client",
    redirect_uri: "http://localhost:8787/callback",
    code_verifier: input.verifier,
  });

  return app.request("http://localhost/mcp/token", {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
    },
    body,
  });
}

async function refreshToken(refreshToken: string) {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: "test-client",
  });

  return app.request("http://localhost/mcp/token", {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
    },
    body,
  });
}

async function authenticatedMcpHeaders(identity = fixture.createWorkosIdentity()) {
  const headers = await fixture.authHeadersFor(identity);

  const accessToken = generateMcpToken();
  const refreshToken = generateMcpToken();

  const auth = globalThis.__testApiAuthContext;
  if (!auth) {
    throw new Error("expected test auth context");
  }

  await db.insert(schema.mcpSessions).values({
    userId: auth.user.localUserId,
    organizationId: auth.organization.localOrganizationId,
    scope: "mcp",
    accessTokenHash: hashMcpToken(accessToken),
    refreshTokenHash: hashMcpToken(refreshToken),
    expiresAt: new Date(Date.now() + 60_000),
    refreshExpiresAt: new Date(Date.now() + 120_000),
  });

  return {
    ...headers,
    authorization: `Bearer ${accessToken}`,
  };
}

async function callMcpTool(
  headers: Record<string, string>,
  name: string,
  arguments_: Record<string, unknown>,
) {
  return mcpClient.mcp.$post(
    {},
    {
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      init: {
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name,
            arguments: arguments_,
          },
        }),
      },
    },
  );
}

async function callCreateGlossaryConcept(
  headers: Record<string, string>,
  arguments_: {
    glossaryId: string;
    sourceLocale?: string;
    sourceTerm?: string;
    targetLocale?: string;
    targetTerm?: string;
    description?: string;
    partOfSpeech?: string;
    forbidden?: boolean;
  },
) {
  return callMcpTool(headers, "create_glossary_concept", {
    sourceLocale: "en-US",
    sourceTerm: "workspace",
    targetLocale: "vi-VN",
    targetTerm: "không gian làm việc",
    ...arguments_,
  });
}

async function readMcpToolResult(response: Response) {
  expect(response.status).toBe(200);

  const body = (await response.json()) as {
    result?: {
      isError?: boolean;
      content?: Array<{ text?: string }>;
    };
  };

  const text = body.result?.content?.[0]?.text;
  expect(text).toBeDefined();

  return {
    isError: body.result?.isError === true,
    output: JSON.parse(text ?? "{}") as Record<string, unknown>,
  };
}

function setMcpAuthEnabled(value: boolean) {
  Object.defineProperty(env, "MCP_AUTH_ENABLED", {
    configurable: true,
    value,
  });
}

describe("mcpRoutes", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  beforeEach(() => {
    translationJobEnqueueMock.mockClear();
    ensureAiFeaturesAllowedMock.mockReset();
    ensureAiFeaturesAllowedMock.mockResolvedValue(ok(undefined));
    isAutumnBooleanFeatureEnabledMock.mockReset();
    isAutumnBooleanFeatureEnabledMock.mockResolvedValue(true);
    resolveWorkspaceKnowledgeFlagMock.mockReset();
    resolveWorkspaceKnowledgeFlagMock.mockResolvedValue(true);
    guidelineInternalCheckMock.mockReset();
    loadSourceFormatDownloadMock.mockReset();
    loadUploadedGuidelinesContextMock.mockReset();
    loadUploadedGuidelinesContextMock.mockResolvedValue({ text: "", documents: [] });
  });

  afterEach(async () => {
    resolveMcpClientMetadataMock.mockReset();
    setMcpAuthEnabled(originalMcpAuthEnabled);
    setMcpAllowDynamicRegistration(originalMcpAllowDynamicRegistration);
    setMcpZernioToolsEnabled(originalMcpZernioToolsEnabled);
    await fixture.cleanup();
    await db.delete(schema.usedAuthorizationCodes);
    await db.delete(schema.mcpOAuthClients);
  });

  it("returns OAuth authorization server metadata", async () => {
    const response = await app.request("http://localhost/.well-known/oauth-authorization-server");

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      issuer: "http://localhost",
      authorization_endpoint: "http://localhost/mcp/authorize",
      token_endpoint: "http://localhost/mcp/token",
      code_challenge_methods_supported: ["S256"],
      authorization_response_iss_parameter_supported: true,
      client_id_metadata_document_supported: true,
    });
  });

  it("does not advertise dynamic registration when disabled", async () => {
    setMcpAllowDynamicRegistration(false);

    const response = await app.request("http://localhost/.well-known/oauth-authorization-server");
    const metadata = await response.json();

    expect(metadata).not.toHaveProperty("registration_endpoint");
  });

  it("advertises dynamic registration when enabled", async () => {
    setMcpAllowDynamicRegistration(true);

    const response = await app.request("http://localhost/.well-known/oauth-authorization-server");

    await expect(response.json()).resolves.toMatchObject({
      registration_endpoint: "http://localhost/mcp/register",
    });
  });

  it("returns an absolute OAuth metadata URI on bearer challenges", async () => {
    const response = await app.request("http://localhost/mcp");

    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe(
      'Bearer resource_metadata="http://localhost/.well-known/oauth-protected-resource", scope="mcp"',
    );
  });

  it("returns the protected-resource challenge for invalid bearer tokens", async () => {
    const response = await app.request("http://localhost/mcp", {
      headers: {
        authorization: "Bearer invalid-token",
      },
    });

    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe(
      'Bearer resource_metadata="http://localhost/.well-known/oauth-protected-resource", scope="mcp"',
    );
  });

  it("returns OAuth protected resource metadata", async () => {
    const response = await app.request("http://localhost/.well-known/oauth-protected-resource");

    expect(response.status).toBe(200);

    const metadata = OAuthProtectedResourceMetadataSchema.parse(await response.json());

    expect(metadata).toMatchObject({
      resource: "http://localhost/mcp",
      authorization_servers: ["http://localhost"],
      scopes_supported: ["mcp"],
    });
  });

  it.each([
    {
      state: "expired",
      expiresAt: new Date(0),
      revokedAt: null,
    },
    {
      state: "revoked",
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: new Date(),
    },
  ])(
    "returns the protected-resource challenge for $state tokens",
    async ({ expiresAt, revokedAt }) => {
      const identity = fixture.createWorkosIdentity();
      await fixture.authHeadersFor(identity);

      const auth = globalThis.__testApiAuthContext;
      if (!auth) {
        throw new Error("expected test auth context");
      }

      const accessToken = generateMcpToken();
      const refreshToken = generateMcpToken();

      await db.insert(schema.mcpSessions).values({
        userId: auth.user.localUserId,
        organizationId: auth.organization.localOrganizationId,
        scope: "mcp",
        accessTokenHash: hashMcpToken(accessToken),
        refreshTokenHash: hashMcpToken(refreshToken),
        expiresAt,
        refreshExpiresAt: new Date(Date.now() + 60_000),
        revokedAt,
      });

      const response = await app.request("http://localhost/mcp", {
        headers: {
          authorization: `Bearer ${accessToken}`,
        },
      });

      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toBe(
        'Bearer resource_metadata="http://localhost/.well-known/oauth-protected-resource", scope="mcp"',
      );
    },
  );

  it("rejects unsupported token request bodies as invalid requests", async () => {
    const response = await app.request("http://localhost/mcp/token", {
      method: "POST",
      headers: {
        "content-type": "text/plain",
      },
      body: "not form data",
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "invalid_request" });
  });

  it("rejects malformed JSON token request bodies as invalid requests", async () => {
    const response = await app.request("http://localhost/mcp/token", {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: "{",
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "invalid_request" });
  });

  it("disables MCP OAuth endpoints when MCP auth is disabled", async () => {
    setMcpAuthEnabled(false);

    const authorizeUrl = new URL("http://localhost/mcp/authorize");
    authorizeUrl.searchParams.set("response_type", "code");
    authorizeUrl.searchParams.set("client_id", "test-client");
    authorizeUrl.searchParams.set("redirect_uri", "http://localhost:8787/callback");
    authorizeUrl.searchParams.set("code_challenge", pkceChallenge("a".repeat(64)));
    authorizeUrl.searchParams.set("code_challenge_method", "S256");

    const responses = await Promise.all([
      app.request("http://localhost/mcp/register", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({
          redirect_uris: ["http://localhost:8787/callback"],
        }),
      }),
      app.request(authorizeUrl),
      app.request("http://localhost/mcp/token", {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: "test-refresh-token",
        }),
      }),
    ]);

    for (const response of responses) {
      expect(response.status).toBe(503);
      await expect(response.json()).resolves.toEqual({ error: "mcp_auth_disabled" });
    }
  });

  it("persists dynamic client registrations for redirect URI validation", async () => {
    const response = await app.request("http://localhost/mcp/register", {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        client_name: "Test MCP client",
        redirect_uris: ["http://localhost:8787/callback"],
      }),
    });

    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.client_id).toMatch(/^mcp_/);

    const [client] = await db
      .select()
      .from(schema.mcpOAuthClients)
      .where(eq(schema.mcpOAuthClients.clientId, body.client_id))
      .limit(1);

    expect(client).toMatchObject({
      clientName: "Test MCP client",
      redirectUris: ["http://localhost:8787/callback"],
      grantTypes: ["authorization_code", "refresh_token"],
      responseTypes: ["code"],
      scope: "mcp",
    });
  });

  it("rejects authorize requests with unregistered redirect URIs", async () => {
    const registerResponse = await app.request("http://localhost/mcp/register", {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        redirect_uris: ["http://localhost:8787/callback"],
      }),
    });
    const { client_id: clientId } = await registerResponse.json();
    const authorizeUrl = new URL("http://localhost/mcp/authorize");
    authorizeUrl.searchParams.set("response_type", "code");
    authorizeUrl.searchParams.set("client_id", clientId);
    authorizeUrl.searchParams.set("redirect_uri", "https://attacker.example/callback");
    authorizeUrl.searchParams.set("code_challenge", pkceChallenge("a".repeat(64)));
    authorizeUrl.searchParams.set("code_challenge_method", "S256");

    const response = await app.request(authorizeUrl);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "invalid_client" });
  });

  it.each(["localhost", "127.0.0.1", "[::1]"])(
    "keeps the requested port on %s through sign-in",
    async (host) => {
      const registerResponse = await app.request("http://localhost/mcp/register", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({
          redirect_uris: [`http://${host}/callback`],
        }),
      });
      expect(registerResponse.status).toBe(201);
      const { client_id: clientId } = await registerResponse.json();
      const redirectUri = `http://${host}:60351/callback`;
      const authorizeUrl = new URL("http://localhost/mcp/authorize");
      authorizeUrl.searchParams.set("response_type", "code");
      authorizeUrl.searchParams.set("client_id", clientId);
      authorizeUrl.searchParams.set("redirect_uri", redirectUri);
      authorizeUrl.searchParams.set("code_challenge", pkceChallenge("a".repeat(64)));
      authorizeUrl.searchParams.set("code_challenge_method", "S256");

      const response = await app.request(authorizeUrl);

      expect(response.status).toBe(302);
      const signInUrl = new URL(response.headers.get("location") ?? "");
      const callbackUrl = new URL(signInUrl.searchParams.get("returnTo") ?? "", signInUrl);
      expect(callbackUrl.searchParams.get("redirect_uri")).toBe(redirectUri);
    },
  );

  it.each([
    "http://client.example/callback",
    "http://[::2]/callback",
    "http://[::1].attacker.example/callback",
    "http://localhost.attacker.example/callback",
    "http://[::1]@attacker.example/callback",
    "example-app://callback",
  ])("refuses to register or authorize %s", async (redirectUri) => {
    const registerResponse = await app.request("http://localhost/mcp/register", {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({ redirect_uris: [redirectUri] }),
    });

    expect(registerResponse.status).toBe(400);

    // Even a client that already has the address saved must not sign in with it.
    const clientId = `mcp_${randomUUID()}`;
    await db.insert(schema.mcpOAuthClients).values({ clientId, redirectUris: [redirectUri] });
    const authorizeUrl = new URL("http://localhost/mcp/authorize");
    authorizeUrl.searchParams.set("response_type", "code");
    authorizeUrl.searchParams.set("client_id", clientId);
    authorizeUrl.searchParams.set("redirect_uri", redirectUri);
    authorizeUrl.searchParams.set("code_challenge", pkceChallenge("a".repeat(64)));
    authorizeUrl.searchParams.set("code_challenge_method", "S256");

    const response = await app.request(authorizeUrl);

    expect(response.status).toBe(400);
  });

  it("does not expose MCP through the API alias", async () => {
    const response = await apiApp.request("http://localhost/api/mcp");

    expect(response.status).toBe(404);
  });

  it("exchanges a PKCE-bound authorization code for persisted MCP tokens", async () => {
    const identity = fixture.createWorkosIdentity();
    await fixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const verifier = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~";
    const code = createAuthorizationCode({
      clientId: "test-client",
      redirectUri: "http://localhost:8787/callback",
      codeChallenge: pkceChallenge(verifier),
      codeChallengeMethod: "S256",
      scope: "mcp",
      userId: auth.user.localUserId,
      organizationId: auth.organization.localOrganizationId,
    });

    const response = await exchangeCode({ code, verifier });

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      token_type: "Bearer",
      expires_in: 3600,
      scope: "mcp",
    });
    expect(body.access_token).toMatch(/^hl_mcp_/);
    expect(body.refresh_token).toMatch(/^hl_mcp_/);

    const [session] = await db
      .select()
      .from(schema.mcpSessions)
      .where(eq(schema.mcpSessions.accessTokenHash, hashMcpToken(body.access_token)))
      .limit(1);

    expect(session).toMatchObject({
      userId: auth.user.localUserId,
      organizationId: auth.organization.localOrganizationId,
      scope: "mcp",
      refreshTokenHash: hashMcpToken(body.refresh_token),
    });
  });

  it.each([
    {
      client: "a hosted client named by an HTTPS document",
      clientId: "https://agents.example/oauth/client.json",
      redirectUri: "https://app.agents.example/callback",
      clientName: " Example agent ",
      expected: { clientName: "Example agent", clientHost: "app.agents.example" },
    },
    {
      client: "a program on the person's computer that uses the same document",
      clientId: "https://agents.example/oauth/client.json",
      redirectUri: "http://localhost:8787/callback",
      clientName: "Example agent",
      expected: { clientName: "Example agent", clientHost: "localhost" },
    },
    {
      client: "a registered client without a name",
      clientId: "mcp_registered",
      redirectUri: "http://localhost:8787/callback",
      clientName: undefined,
      expected: { clientName: null, clientHost: "localhost" },
    },
  ])(
    "stores what $client is called and where it is",
    async ({ clientId, redirectUri, clientName, expected }) => {
      await fixture.authHeadersFor(fixture.createWorkosIdentity());
      const auth = globalThis.__testApiAuthContext!;
      const verifier = "a".repeat(64);
      const code = createAuthorizationCode({
        clientId,
        clientName,
        redirectUri,
        codeChallenge: pkceChallenge(verifier),
        codeChallengeMethod: "S256",
        scope: "mcp",
        userId: auth.user.localUserId,
        organizationId: auth.organization.localOrganizationId,
      });

      const response = await app.request("http://localhost/mcp/token", {
        method: "POST",
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          client_id: clientId,
          redirect_uri: redirectUri,
          code_verifier: verifier,
        }),
      });

      expect(response.status).toBe(200);
      const [session] = await db
        .select({
          clientName: schema.mcpSessions.clientName,
          clientHost: schema.mcpSessions.clientHost,
          lastUsedAt: schema.mcpSessions.lastUsedAt,
        })
        .from(schema.mcpSessions)
        .where(
          eq(
            schema.mcpSessions.accessTokenHash,
            hashMcpToken((await response.json()).access_token),
          ),
        );
      expect(session).toEqual({ ...expected, lastUsedAt: null });
    },
  );

  it("rejects an authorization code after it has been exchanged once", async () => {
    const identity = fixture.createWorkosIdentity();
    await fixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const verifier = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~";
    const code = createAuthorizationCode({
      clientId: "test-client",
      redirectUri: "http://localhost:8787/callback",
      codeChallenge: pkceChallenge(verifier),
      codeChallengeMethod: "S256",
      scope: "mcp",
      userId: auth.user.localUserId,
      organizationId: auth.organization.localOrganizationId,
    });

    expect((await exchangeCode({ code, verifier })).status).toBe(200);
    expect((await exchangeCode({ code, verifier })).status).toBe(400);
  });

  it("redirects callback to consent when the user has not approved the client", async () => {
    const identity = fixture.createWorkosIdentity();
    const headers = await fixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    await db.insert(schema.mcpOAuthClients).values({
      clientId: "test-client",
      redirectUris: ["http://localhost:8787/callback"],
      grantTypes: ["authorization_code", "refresh_token"],
      responseTypes: ["code"],
      scope: "mcp",
    });

    const verifier = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~";
    const challenge = pkceChallenge(verifier);
    const authRequest = createMcpAuthorizationRequest({
      clientId: "test-client",
      redirectUri: "http://localhost:8787/callback",
      codeChallenge: challenge,
      codeChallengeMethod: "S256",
      scope: "mcp",
    });

    const callbackUrl = new URL("http://localhost/mcp/callback");
    callbackUrl.searchParams.set("response_type", "code");
    callbackUrl.searchParams.set("client_id", "test-client");
    callbackUrl.searchParams.set("redirect_uri", "http://localhost:8787/callback");
    callbackUrl.searchParams.set("code_challenge", challenge);
    callbackUrl.searchParams.set("code_challenge_method", "S256");

    const response = await app.request(callbackUrl, {
      headers: {
        ...headers,
        cookie: `${MCP_AUTH_REQUEST_COOKIE}=${authRequest}`,
      },
      redirect: "manual",
    });

    expect(response.status).toBe(302);
    const location = response.headers.get("location");
    expect(location).toContain("/connect/mcp/oauth?");
    expect(location).not.toContain("code=");
  });

  it("issues an authorization code after explicit consent", async () => {
    const identity = fixture.createWorkosIdentity();
    const headers = await fixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    await db.insert(schema.mcpOAuthClients).values({
      clientId: "test-client",
      redirectUris: ["http://localhost:8787/callback"],
      grantTypes: ["authorization_code", "refresh_token"],
      responseTypes: ["code"],
      scope: "mcp",
    });

    const verifier = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~";
    const challenge = pkceChallenge(verifier);
    const authRequestPayload = {
      clientId: "test-client",
      redirectUri: "http://localhost:8787/callback",
      codeChallenge: challenge,
      codeChallengeMethod: "S256" as const,
      scope: "mcp",
    };
    const authRequest = createMcpAuthorizationRequest(authRequestPayload);
    const parsedRequest = parseMcpAuthorizationRequest(authRequest);
    if (!parsedRequest) {
      throw new Error("expected parsed MCP authorization request");
    }
    const consentGrant = createMcpConsentGrant({
      requestNonce: parsedRequest.nonce,
      userId: auth.user.localUserId,
      organizationId: auth.organization.localOrganizationId,
    });

    const callbackUrl = new URL("http://localhost/mcp/callback");
    callbackUrl.searchParams.set("response_type", "code");
    callbackUrl.searchParams.set("client_id", "test-client");
    callbackUrl.searchParams.set("redirect_uri", "http://localhost:8787/callback");
    callbackUrl.searchParams.set("code_challenge", challenge);
    callbackUrl.searchParams.set("code_challenge_method", "S256");

    const response = await app.request(callbackUrl, {
      headers: {
        ...headers,
        cookie: `${MCP_AUTH_REQUEST_COOKIE}=${authRequest}; ${MCP_CONSENT_COOKIE}=${consentGrant}`,
      },
      redirect: "manual",
    });

    expect(response.status).toBe(302);
    const location = response.headers.get("location");
    expect(location).toMatch(/^http:\/\/localhost:8787\/callback\?code=/);
    // Clients compare this with the issuer in the server metadata, character for character.
    expect(new URL(location!).searchParams.get("iss")).toBe("http://localhost");
  });

  it("returns the persisted session scope when refreshing tokens", async () => {
    const identity = fixture.createWorkosIdentity();
    await fixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const verifier = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~";
    const scope = "mcp repositories:read";
    const code = createAuthorizationCode({
      clientId: "test-client",
      redirectUri: "http://localhost:8787/callback",
      codeChallenge: pkceChallenge(verifier),
      codeChallengeMethod: "S256",
      scope,
      userId: auth.user.localUserId,
      organizationId: auth.organization.localOrganizationId,
    });

    const codeResponse = await exchangeCode({ code, verifier });
    expect(codeResponse.status).toBe(200);
    const codeBody = await codeResponse.json();

    const refreshResponse = await refreshToken(codeBody.refresh_token);

    expect(refreshResponse.status).toBe(200);
    await expect(refreshResponse.json()).resolves.toMatchObject({ scope });
  });
  it("accepts a client identified by a Client ID Metadata Document", async () => {
    const clientId = "https://client.example/oauth/metadata.json";
    const redirectUri = "http://localhost:3000/callback";

    resolveMcpClientMetadataMock.mockResolvedValue({
      ok: true,
      value: {
        clientId,
        clientName: "Example MCP Client",
        redirectUris: [redirectUri],
      },
    });

    const authorizeUrl = new URL("http://localhost/mcp/authorize");
    authorizeUrl.searchParams.set("response_type", "code");
    authorizeUrl.searchParams.set("client_id", clientId);
    authorizeUrl.searchParams.set("redirect_uri", redirectUri);
    authorizeUrl.searchParams.set("code_challenge", pkceChallenge("a".repeat(64)));
    authorizeUrl.searchParams.set("code_challenge_method", "S256");

    const response = await app.request(authorizeUrl);

    expect(resolveMcpClientMetadataMock).toHaveBeenCalledWith({
      clientId,
      redirectUri,
    });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toContain("/auth/sign-in");
  });

  it("rejects authorization requests whose signed cookie would exceed browser limits", async () => {
    const clientId = `https://client.example/${"a".repeat(2_000)}`;
    const redirectUri = `https://client.example/callback?state=${"b".repeat(1_900)}`;

    resolveMcpClientMetadataMock.mockResolvedValue({
      ok: true,
      value: {
        clientId,
        clientName: "Example MCP Client",
        redirectUris: [redirectUri],
      },
    });

    const authorizeUrl = new URL("http://localhost/mcp/authorize");
    authorizeUrl.searchParams.set("response_type", "code");
    authorizeUrl.searchParams.set("client_id", clientId);
    authorizeUrl.searchParams.set("redirect_uri", redirectUri);
    authorizeUrl.searchParams.set("code_challenge", pkceChallenge("a".repeat(64)));
    authorizeUrl.searchParams.set("code_challenge_method", "S256");

    const response = await app.request(authorizeUrl);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "invalid_request",
    });
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it.each([
    ["canonical endpoint", "/mcp"],
    ["legacy streamable path", "/mcp/sse"],
    ["compatibility alias", "/mcp/message"],
  ])("returns 405 for an authenticated GET to the $0", async (_label, endpoint) => {
    const headers = await authenticatedMcpHeaders();

    const response = await app.request(`http://localhost${endpoint}`, {
      method: "GET",
      headers,
    });

    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
  });

  describe("sign-in binding", () => {
    const verifier = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~";
    const redirectUri = "http://localhost:8787/callback";
    const CONSENT_PAGE_PATH = "/en/connect/mcp/oauth";

    async function signInFixture() {
      const headers = await fixture.authHeadersFor(fixture.createWorkosIdentity());
      const auth = globalThis.__testApiAuthContext;
      if (!auth) {
        throw new Error("expected test auth context");
      }
      await db.insert(schema.mcpOAuthClients).values({
        clientId: "test-client",
        redirectUris: [redirectUri],
        grantTypes: ["authorization_code", "refresh_token"],
        responseTypes: ["code"],
        scope: "mcp",
      });
      return { headers, auth };
    }

    function authorize(params: Record<string, string> = {}) {
      const url = new URL("http://localhost/mcp/authorize");
      for (const [key, value] of Object.entries({
        response_type: "code",
        client_id: "test-client",
        redirect_uri: redirectUri,
        code_challenge: pkceChallenge(verifier),
        code_challenge_method: "S256",
        ...params,
      })) {
        url.searchParams.set(key, value);
      }
      return app.request(url);
    }

    function cookieFrom(response: Response, name: string) {
      const cookie = response.headers
        .getSetCookie()
        .map((value) => value.split(";")[0])
        .find((value) => value?.startsWith(`${name}=`));
      expect(cookie).toBeDefined();
      return cookie!;
    }

    async function startSignIn(params: Record<string, string> = {}) {
      const response = await authorize(params);
      expect(response.status).toBe(302);
      const signInUrl = new URL(response.headers.get("location")!);
      return {
        callbackUrl: new URL(signInUrl.searchParams.get("returnTo")!, signInUrl),
        requestCookie: cookieFrom(response, MCP_AUTH_REQUEST_COOKIE),
      };
    }

    function postConsent(url: URL, headers: Record<string, string>, organizationId: string) {
      return app.request(url, {
        method: "POST",
        headers: { ...headers, "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ organizationId }),
      });
    }

    function consentUrlFor(callbackUrl: URL) {
      const url = new URL(callbackUrl);
      url.pathname = "/mcp/consent";
      return url;
    }

    function postDeny(callbackUrl: URL, headers: Record<string, string>) {
      const url = new URL(callbackUrl);
      url.pathname = "/mcp/deny";
      return app.request(url, { method: "POST", headers });
    }

    function postToken(params: Record<string, string>, origin = "http://localhost") {
      return app.request(`${origin}/mcp/token`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(params),
      });
    }

    function codeFor(auth: NonNullable<typeof globalThis.__testApiAuthContext>, resource?: string) {
      return createAuthorizationCode({
        clientId: "test-client",
        redirectUri,
        codeChallenge: pkceChallenge(verifier),
        codeChallengeMethod: "S256",
        scope: "mcp",
        resource,
        userId: auth.user.localUserId,
        organizationId: auth.organization.localOrganizationId,
      });
    }

    const codeParams = (code: string) => ({
      grant_type: "authorization_code",
      code,
      client_id: "test-client",
      redirect_uri: redirectUri,
      code_verifier: verifier,
    });

    it.each([
      ["the resource it sent", { resource: "http://localhost/mcp" }],
      ["the server's resource when it sent none", {} as Record<string, string>],
    ])("completes sign-in with %s", async (_label, resourceParam) => {
      const { headers, auth } = await signInFixture();
      const state = "a+b/c=& %2B é";
      const { callbackUrl, requestCookie } = await startSignIn({ state, ...resourceParam });
      const signedHeaders = { ...headers, cookie: requestCookie };

      const toConsent = await app.request(callbackUrl, { headers: signedHeaders });
      const pageUrl = new URL(toConsent.headers.get("location")!);
      expect(pageUrl.pathname).toBe(CONSENT_PAGE_PATH);
      const consentUrl = consentUrlFor(pageUrl);

      const approved = await postConsent(
        consentUrl,
        signedHeaders,
        auth.organization.localOrganizationId,
      );
      const finished = await app.request(approved.headers.get("location")!, {
        headers: {
          ...headers,
          cookie: `${requestCookie}; ${cookieFrom(approved, MCP_CONSENT_COOKIE)}`,
        },
      });
      const clientUrl = new URL(finished.headers.get("location")!);
      expect(clientUrl.searchParams.get("state")).toBe(state);

      const tokens = await postToken({
        ...codeParams(clientUrl.searchParams.get("code")!),
        ...resourceParam,
      });
      expect(tokens.status).toBe(200);
      const { access_token: accessToken } = await tokens.json();
      const [session] = await db
        .select()
        .from(schema.mcpSessions)
        .where(eq(schema.mcpSessions.accessTokenHash, hashMcpToken(accessToken)));
      expect(session).toMatchObject({ resource: "http://localhost/mcp", scope: "mcp" });
    });

    describe.each([
      ["state", "changed"],
      ["scope", "mcp admin"],
      ["organizationSlug", "another-workspace"],
      ["resource", "http://localhost/other"],
      ["code_challenge", "b".repeat(43)],
      ["code_challenge_method", "plain"],
      ["response_type", "token"],
      ["client_id", "another-client"],
      ["redirect_uri", "http://localhost:9999/callback"],
    ])("when %s changes after sign-in starts", (field, value) => {
      it.each(["changed", "removed"])("refuses it on every page when %s", async (kind) => {
        const { headers, auth } = await signInFixture();
        const { callbackUrl, requestCookie } = await startSignIn({
          state: "original",
          organizationSlug: auth.organization.slug!,
          resource: "http://localhost/mcp",
        });
        if (kind === "removed") {
          // A missing scope means the default, which is what was signed.
          if (field === "scope") return;
          callbackUrl.searchParams.delete(field);
        } else {
          callbackUrl.searchParams.set(field, value);
        }
        const nonce = parseMcpAuthorizationRequest(requestCookie.split("=")[1]!)!.nonce;
        const consent = createMcpConsentGrant({
          requestNonce: nonce,
          userId: auth.user.localUserId,
          organizationId: auth.organization.localOrganizationId,
        });
        const signedHeaders = {
          ...headers,
          cookie: `${requestCookie}; ${MCP_CONSENT_COOKIE}=${consent}`,
        };
        const consentUrl = consentUrlFor(callbackUrl);

        for (const response of [
          await app.request(callbackUrl, { headers: signedHeaders }),
          await postConsent(consentUrl, signedHeaders, auth.organization.localOrganizationId),
          await postDeny(callbackUrl, signedHeaders),
        ]) {
          expect(response.status).toBe(400);
          await expect(response.json()).resolves.toEqual({ error: "invalid_request" });
        }
      });
    });

    it("shows consent again when the person cannot connect the workspace they chose", async () => {
      const { headers } = await signInFixture();
      const { callbackUrl, requestCookie } = await startSignIn();

      const response = await postConsent(
        consentUrlFor(callbackUrl),
        { ...headers, cookie: requestCookie },
        "00000000-0000-4000-8000-000000000000",
      );

      expect(response.status).toBe(303);
      expect(new URL(response.headers.get("location")!).pathname).toBe(CONSENT_PAGE_PATH);
      expect(response.headers.getSetCookie()).toEqual([]);
    });

    it("opens the consent page in the person's language", async () => {
      const { headers } = await signInFixture();
      const { callbackUrl, requestCookie } = await startSignIn();

      const response = await app.request(callbackUrl, {
        headers: { ...headers, cookie: requestCookie, "accept-language": "fr-FR" },
      });

      expect(new URL(response.headers.get("location")!).pathname).toBe("/fr-FR/connect/mcp/oauth");
    });

    async function twoWorkspacesFixture() {
      const { headers } = await signInFixture();
      const first = fixture.createWorkosIdentity();
      const other = fixture.createWorkosIdentity();
      const second = { ...other, user: first.user };
      const { cookie, organizations } = await fixture.authHeadersForOrganizations([first, second]);
      return {
        headers: { ...headers, cookie },
        second,
        active: organizations[0]!,
        inactive: organizations[1]!,
      };
    }

    /** Approves this workspace and returns the one the client's token is for. */
    async function connectTo(organizationId: string, headers: Record<string, string>) {
      const { callbackUrl, requestCookie } = await startSignIn();
      const signedHeaders = { ...headers, cookie: requestCookie };
      const approved = await postConsent(consentUrlFor(callbackUrl), signedHeaders, organizationId);
      const finished = await app.request(approved.headers.get("location")!, {
        headers: {
          ...headers,
          cookie: `${requestCookie}; ${cookieFrom(approved, MCP_CONSENT_COOKIE)}`,
        },
      });
      const code = new URL(finished.headers.get("location")!).searchParams.get("code")!;
      const { access_token: accessToken } = await (await postToken(codeParams(code))).json();
      const [session] = await db
        .select({ organizationId: schema.mcpSessions.organizationId })
        .from(schema.mcpSessions)
        .where(eq(schema.mcpSessions.accessTokenHash, hashMcpToken(accessToken)));
      return session?.organizationId;
    }

    it("connects the workspace the person chose, not the active one", async () => {
      const { headers, active, inactive } = await twoWorkspacesFixture();

      for (const { localOrganizationId } of [inactive, active]) {
        expect(await connectTo(localOrganizationId, headers)).toBe(localOrganizationId);
      }
    });

    it("lists every workspace, or only the one the request names", async () => {
      const { active, inactive } = await twoWorkspacesFixture();
      const userId = globalThis.__testApiAuthContext!.user.localUserId;
      const ids = async (organizationSlug?: string) =>
        (await listMcpConsentWorkspaces({ userId, organizationSlug })).map(
          ({ organizationId }) => organizationId,
        );

      expect((await ids()).toSorted()).toEqual(
        [active.localOrganizationId, inactive.localOrganizationId].toSorted(),
      );
      expect(await ids(inactive.slug!)).toEqual([inactive.localOrganizationId]);
      expect(await ids("not-a-workspace-of-theirs")).toEqual([]);
    });

    it("does not offer or connect a workspace where the person is a vendor", async () => {
      const { headers, second, active, inactive } = await twoWorkspacesFixture();
      await fixture.joinVendorTeam(second);
      const userId = globalThis.__testApiAuthContext!.user.localUserId;

      expect(
        (await listMcpConsentWorkspaces({ userId })).map(({ organizationId }) => organizationId),
      ).toEqual([active.localOrganizationId]);
      const { callbackUrl, requestCookie } = await startSignIn();
      const response = await postConsent(
        consentUrlFor(callbackUrl),
        { ...headers, cookie: requestCookie },
        inactive.localOrganizationId,
      );
      expect(response.status).toBe(303);
      expect(response.headers.getSetCookie()).toEqual([]);
    });

    it("tells the client when the person denies access", async () => {
      const { headers } = await signInFixture();
      const { callbackUrl, requestCookie } = await startSignIn({ state: "original" });

      const response = await postDeny(callbackUrl, { ...headers, cookie: requestCookie });

      expect(response.status).toBe(302);
      const clientUrl = new URL(response.headers.get("location")!);
      expect(`${clientUrl.origin}${clientUrl.pathname}`).toBe(redirectUri);
      expect(Object.fromEntries(clientUrl.searchParams)).toEqual({
        error: "access_denied",
        iss: "http://localhost",
        state: "original",
      });
      expect(cookieFrom(response, MCP_AUTH_REQUEST_COOKIE)).toBe(`${MCP_AUTH_REQUEST_COOKIE}=`);
    });

    it.each([
      ["invalid_scope", { scope: "mcp admin" }],
      ["invalid_target", { resource: "https://attacker.example/mcp" }],
    ])("answers %s at authorize", async (error, params) => {
      await signInFixture();

      const response = await authorize(params as unknown as Record<string, string>);

      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({ error });
      expect(response.headers.getSetCookie()).toEqual([]);
    });

    it("refuses to exchange a code for another resource, and keeps the code usable", async () => {
      const { auth } = await signInFixture();
      const code = codeFor(auth, "http://localhost/mcp");

      const wrongTarget = await postToken({
        ...codeParams(code),
        resource: "https://attacker.example/mcp",
      });
      expect(wrongTarget.status).toBe(400);
      await expect(wrongTarget.json()).resolves.toEqual({ error: "invalid_target" });
      const wrongServer = await postToken(codeParams(code), "http://other.localhost");
      expect(wrongServer.status).toBe(400);
      await expect(wrongServer.json()).resolves.toEqual({ error: "invalid_grant" });

      expect((await postToken(codeParams(code))).status).toBe(200);
    });

    it("keeps tokens to the server they were issued for", async () => {
      const { auth } = await signInFixture();
      const tokens = await (
        await postToken(codeParams(codeFor(auth, "http://localhost/mcp")))
      ).json();
      const get = (origin: string) =>
        app.request(`${origin}/mcp`, {
          headers: { authorization: `Bearer ${tokens.access_token}` },
        });
      const refresh = {
        grant_type: "refresh_token",
        refresh_token: tokens.refresh_token,
        client_id: "test-client",
      };

      // 405 is the answer to an authenticated GET.
      expect((await get("http://localhost")).status).toBe(405);
      expect((await get("http://other.localhost")).status).toBe(401);
      expect((await postToken(refresh, "http://other.localhost")).status).toBe(400);
      const wrongTarget = await postToken({ ...refresh, resource: "https://attacker.example/mcp" });
      await expect(wrongTarget.json()).resolves.toEqual({ error: "invalid_target" });
      expect((await postToken({ ...refresh, resource: "http://localhost/mcp" })).status).toBe(200);
    });

    it("refreshes tokens only for the client they were issued to", async () => {
      const { auth } = await signInFixture();
      const tokens = await (
        await postToken(codeParams(codeFor(auth, "http://localhost/mcp")))
      ).json();
      const refresh = { grant_type: "refresh_token", refresh_token: tokens.refresh_token };

      for (const params of [refresh, { ...refresh, client_id: "another-client" }]) {
        const refused = await postToken(params);
        expect(refused.status).toBe(400);
        await expect(refused.json()).resolves.toEqual({ error: "invalid_grant" });
      }

      const refreshed = await postToken({ ...refresh, client_id: "test-client" });
      expect(refreshed.status).toBe(200);
      const next = { ...refresh, refresh_token: (await refreshed.json()).refresh_token };
      expect((await postToken({ ...next, client_id: "another-client" })).status).toBe(400);
      expect((await postToken({ ...next, client_id: "test-client" })).status).toBe(200);
    });

    it("refuses both tokens of a disconnected agent, and keeps the person's other agent", async () => {
      const { auth } = await signInFixture();
      const connect = async () =>
        (await postToken(codeParams(codeFor(auth, "http://localhost/mcp")))).json();
      const lost = await connect();
      const kept = await connect();
      const status = async (accessToken: string) =>
        (
          await app.request("http://localhost/mcp", {
            headers: { authorization: `Bearer ${accessToken}` },
          })
        ).status;
      // 405 is the answer to an authenticated GET.
      expect(await status(lost.access_token)).toBe(405);

      // As go-svc does when the person selects Disconnect.
      await db
        .update(schema.mcpSessions)
        .set({ revokedAt: new Date() })
        .where(eq(schema.mcpSessions.accessTokenHash, hashMcpToken(lost.access_token)));

      expect(await status(lost.access_token)).toBe(401);
      const refused = await refreshToken(lost.refresh_token);
      expect(refused.status).toBe(400);
      await expect(refused.json()).resolves.toEqual({ error: "invalid_grant" });

      expect(await status(kept.access_token)).toBe(405);
      const refreshed = await refreshToken(kept.refresh_token);
      expect(refreshed.status).toBe(200);
      const [session] = await db
        .select({ lastUsedAt: schema.mcpSessions.lastUsedAt })
        .from(schema.mcpSessions)
        .where(
          eq(
            schema.mcpSessions.accessTokenHash,
            hashMcpToken((await refreshed.json()).access_token),
          ),
        );
      expect(session?.lastUsedAt).toBeInstanceOf(Date);
    });

    it("keeps an older session signed in and ties it to the resource and client on refresh", async () => {
      const { auth } = await signInFixture();
      const accessToken = generateMcpToken();
      const oldRefreshToken = generateMcpToken();
      await db.insert(schema.mcpSessions).values({
        userId: auth.user.localUserId,
        organizationId: auth.organization.localOrganizationId,
        accessTokenHash: hashMcpToken(accessToken),
        refreshTokenHash: hashMcpToken(oldRefreshToken),
        expiresAt: new Date(Date.now() + 60_000),
        refreshExpiresAt: new Date(Date.now() + 120_000),
      });

      const before = await app.request("http://localhost/mcp", {
        headers: { authorization: `Bearer ${accessToken}` },
      });
      expect(before.status).toBe(405);
      const refreshed = await refreshToken(oldRefreshToken);
      expect(refreshed.status).toBe(200);
      const { access_token: newAccessToken } = await refreshed.json();

      const [session] = await db
        .select({ resource: schema.mcpSessions.resource, clientId: schema.mcpSessions.clientId })
        .from(schema.mcpSessions)
        .where(eq(schema.mcpSessions.accessTokenHash, hashMcpToken(newAccessToken)));
      expect(session).toEqual({ resource: "http://localhost/mcp", clientId: "test-client" });
    });
  });

  describe("tool labels", () => {
    async function listTools() {
      const headers = await authenticatedMcpHeaders();
      const response = await app.request("http://localhost/mcp", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      });
      const body = (await response.json()) as { result: ListToolsResult };
      return body.result.tools;
    }

    // The Claude and ChatGPT directories refuse a server whose tools miss any of these.
    it("gives every tool a unique title and explicit hints", async () => {
      setMcpZernioToolsEnabled(true);
      const tools = await listTools();

      expect(tools.length).toBeGreaterThan(0);
      for (const tool of tools) {
        expect(tool, tool.name).toMatchObject({
          title: expect.stringMatching(/\S/),
          description: expect.stringMatching(/\S/),
          annotations: {
            readOnlyHint: expect.any(Boolean),
            destructiveHint: expect.any(Boolean),
            openWorldHint: expect.any(Boolean),
          },
        });
      }
      expect(new Set(tools.map((tool) => tool.title)).size).toBe(tools.length);
    });

    it("marks tools that can replace or stop existing work as destructive", async () => {
      const destructive = (await listTools()).filter((tool) => tool.annotations?.destructiveHint);

      expect(destructive.map((tool) => tool.name)).toEqual(
        expect.arrayContaining([
          "cancel_job",
          "run_workflow",
          "set_translation_status",
          "update_issue",
          "update_job",
          "update_translation",
          "update_translations",
          "upload_sources",
        ]),
      );
      expect(destructive.filter((tool) => tool.annotations?.readOnlyHint)).toEqual([]);
    });

    it("leaves out the Zernio tools unless they are turned on", async () => {
      const names = (await listTools()).map((tool) => tool.name);

      expect(names.filter((name) => name.startsWith("zernio_"))).toEqual([]);
    });
  });

  it("closes the MCP server when POST handling fails", async () => {
    const headers = await authenticatedMcpHeaders();

    const handleRequestSpy = vi
      .spyOn(WebStandardStreamableHTTPServerTransport.prototype, "handleRequest")
      .mockRejectedValueOnce(new Error("transport failure"));

    const closeSpy = vi.spyOn(McpServer.prototype, "close");

    try {
      const response = await app.request("http://localhost/mcp", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
        }),
      });

      expect(response.status).toBe(500);
      expect(handleRequestSpy).toHaveBeenCalledOnce();
      expect(closeSpy).toHaveBeenCalledOnce();
    } finally {
      handleRequestSpy.mockRestore();
      closeSpy.mockRestore();
    }
  });

  it("closes the MCP server after a successful JSON POST response", async () => {
    const headers = await authenticatedMcpHeaders();
    const closeSpy = vi.spyOn(McpServer.prototype, "close");

    try {
      const response = await app.request("http://localhost/mcp", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
        }),
      });

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toContain("application/json");

      await expect(response.json()).resolves.toMatchObject({
        jsonrpc: "2.0",
        id: 1,
        result: {
          tools: expect.any(Array),
        },
      });

      expect(closeSpy).toHaveBeenCalledOnce();
    } finally {
      closeSpy.mockRestore();
    }
  });

  it("supports the stateless MCP POST lifecycle on the canonical endpoint", async () => {
    const headers = await authenticatedMcpHeaders();

    const postMcp = (message: unknown) =>
      app.request("http://localhost/mcp", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify(message),
      });

    const initializeResponse = await postMcp({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: {
          name: "HL-608 integration test",
          version: "1.0.0",
        },
      },
    });

    expect(initializeResponse.status).toBe(200);
    await expect(initializeResponse.json()).resolves.toMatchObject({
      jsonrpc: "2.0",
      id: 1,
      result: {
        protocolVersion: "2025-11-25",
      },
    });

    const initializedResponse = await postMcp({
      jsonrpc: "2.0",
      method: "notifications/initialized",
      params: {},
    });

    expect(initializedResponse.status).toBe(202);

    const toolsListResponse = await postMcp({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
      params: {},
    });

    expect(toolsListResponse.status).toBe(200);
    await expect(toolsListResponse.json()).resolves.toMatchObject({
      jsonrpc: "2.0",
      id: 2,
      result: {
        tools: expect.any(Array),
      },
    });

    const toolsCallResponse = await postMcp({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "list_projects",
        arguments: {
          limit: 1,
        },
      },
    });

    expect(toolsCallResponse.status).toBe(200);
    await expect(toolsCallResponse.json()).resolves.toMatchObject({
      jsonrpc: "2.0",
      id: 3,
      result: {
        content: expect.any(Array),
      },
    });
  });

  it.each(["/mcp/sse", "/mcp/message"])(
    "keeps %s as a POST compatibility alias",
    async (endpoint) => {
      const headers = await authenticatedMcpHeaders();

      const response = await app.request(`http://localhost${endpoint}`, {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: {},
        }),
      });

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toMatchObject({
        jsonrpc: "2.0",
        id: 1,
        result: {
          tools: expect.any(Array),
        },
      });
    },
  );

  it("works with a real Streamable HTTP MCP client without GET reconnects or errors", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);

    const requestMethods: string[] = [];
    const transportErrors: Error[] = [];

    const transport = new StreamableHTTPClientTransport(new URL("http://localhost/mcp"), {
      requestInit: {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
      },
      fetch: async (url, init) => {
        requestMethods.push(init?.method ?? "GET");
        return app.request(String(url), init);
      },
    });

    transport.onerror = (error) => {
      transportErrors.push(error);
    };

    const client = new Client(
      {
        name: "HL-608 integration test",
        version: "1.0.0",
      },
      {
        capabilities: {},
      },
    );

    try {
      await client.connect(transport);

      const tools = await client.listTools();
      expect(tools.tools.length).toBeGreaterThan(0);

      const result = await client.callTool({
        name: "list_projects",
        arguments: {
          limit: 1,
        },
      });

      const createResult = await client.callTool({
        name: "create_issue",
        arguments: {
          projectId: stored.project.id,
          title: "Created through the MCP SDK",
          description: "SDK integration coverage",
          priority: "P1",
          idempotencyKey: "sdk-create-read-back",
        },
      });

      const createContent = (
        createResult as {
          content?: Array<{
            type?: string;
            text?: string;
          }>;
        }
      ).content?.find((item) => item.type === "text");

      if (!createContent?.text) {
        throw new Error("expected create_issue text content");
      }

      const createdIssue = JSON.parse(createContent.text) as {
        id: string;
        projectId: string;
        title: string;
        identifier: string;
      };

      expect(createdIssue).toMatchObject({
        projectId: stored.project.id,
        title: "Created through the MCP SDK",
      });

      const updateResult = await client.callTool({
        name: "update_issue",
        arguments: {
          projectId: stored.project.id,
          issueId: createdIssue.identifier,
          title: "Updated through the MCP SDK",
          status: "in_progress",
          priority: "P0",
        },
      });

      const updateContent = (
        updateResult as {
          content?: Array<{
            type?: string;
            text?: string;
          }>;
        }
      ).content?.find((item) => item.type === "text");

      if (!updateContent?.text) {
        throw new Error("expected update_issue text content");
      }

      const updatedIssue = JSON.parse(updateContent.text) as {
        outcome: "updated" | "unchanged";
        issue: {
          id: string;
          title: string;
          status: string;
          values: Record<string, unknown>;
        };
      };

      expect(updatedIssue).toMatchObject({
        outcome: "updated",
        issue: {
          id: createdIssue.id,
          title: "Updated through the MCP SDK",
          status: "in_progress",
          values: {
            priority: "P0",
          },
        },
      });

      const getIssueResult = await client.callTool({
        name: "get_issue",
        arguments: {
          projectId: stored.project.id,
          issueId: createdIssue.identifier,
        },
      });

      const getIssueContent = (
        getIssueResult as {
          content?: Array<{
            type?: string;
            text?: string;
          }>;
        }
      ).content?.find((item) => item.type === "text");

      if (!getIssueContent?.text) {
        throw new Error("expected get_issue text content");
      }

      const getIssueOutput = JSON.parse(getIssueContent.text) as {
        issue: {
          id: string;
          title: string;
          description: string;
          status: string;
          values: Record<string, unknown>;
        };
      };

      expect(getIssueOutput.issue).toMatchObject({
        id: createdIssue.id,
        title: "Updated through the MCP SDK",
        description: "SDK integration coverage",
        status: "in_progress",
        values: {
          priority: "P0",
        },
      });

      const issuesResult = await client.callTool({
        name: "list_issues",
        arguments: {
          projectId: stored.project.id,
          limit: 10,
          offset: 0,
        },
      });

      const issuesContent = (
        issuesResult as {
          content?: Array<{
            type?: string;
            text?: string;
          }>;
        }
      ).content?.find((item) => item.type === "text");

      if (!issuesContent?.text) {
        throw new Error("expected list_issues text content");
      }

      const issuesOutput = JSON.parse(issuesContent.text) as {
        total: number;
        pagination: {
          limit: number;
          offset: number;
          hasMore: boolean;
          nextOffset: number | null;
        };
        issues: unknown[];
      };

      expect(issuesOutput).toMatchObject({
        total: 1,
        summary: {
          total: 1,
          inProgress: 1,
        },
        pagination: {
          limit: 10,
          offset: 0,
          hasMore: false,
          nextOffset: null,
        },
        issues: [
          expect.objectContaining({
            id: createdIssue.id,
            projectId: stored.project.id,
            title: "Updated through the MCP SDK",
            priority: "P0",
          }),
        ],
      });

      const createCommentResult = await client.callTool({
        name: "create_issue_comment",
        arguments: {
          projectId: stored.project.id,
          issueId: createdIssue.identifier,
          body: "Comment created for MCP SDK coverage",
        },
      });

      const createCommentContent = (
        createCommentResult as {
          content?: Array<{
            type?: string;
            text?: string;
          }>;
        }
      ).content?.find((item) => item.type === "text");

      if (!createCommentContent?.text) {
        throw new Error("expected create_issue_comment text content");
      }

      const sdkComment = JSON.parse(createCommentContent.text) as {
        id: string;
        body: string;
        author: { userId: string } | null;
        parentId: string | null;
      };

      expect(sdkComment).toMatchObject({
        id: expect.any(String),
        body: "Comment created for MCP SDK coverage",
        author: {
          userId: expect.any(String),
        },
        parentId: null,
      });

      const commentsResult = await client.callTool({
        name: "list_issue_comments",
        arguments: {
          projectId: stored.project.id,
          issueId: createdIssue.identifier,
        },
      });

      const commentsContent = (
        commentsResult as {
          content?: Array<{
            type?: string;
            text?: string;
          }>;
        }
      ).content?.find((item) => item.type === "text");

      if (!commentsContent?.text) {
        throw new Error("expected list_issue_comments text content");
      }

      const commentsOutput = JSON.parse(commentsContent.text) as {
        comments: Array<{
          id: string;
          body: string;
          parentId: string | null;
        }>;
        nextCursor: string | null;
      };

      expect(commentsOutput).toEqual({
        comments: [
          expect.objectContaining({
            id: sdkComment.id,
            body: "Comment created for MCP SDK coverage",
            parentId: null,
          }),
        ],
        nextCursor: null,
      });

      expect(result.content).toEqual(expect.any(Array));
      expect(requestMethods.filter((method) => method === "POST")).toHaveLength(10);
      expect(requestMethods.filter((method) => method === "GET")).toHaveLength(1);
      expect(requestMethods.every((method) => method === "POST" || method === "GET")).toBe(true);
      expect(transportErrors).toEqual([]);
    } finally {
      await client.close();
    }
  });

  it("preserves MCP protocol-version validation for POST requests", async () => {
    const headers = await authenticatedMcpHeaders();

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
        "mcp-protocol-version": "unsupported-version",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {},
      }),
    });

    expect(response.status).toBe(400);
  });

  it("advertises the list_issues tool with a bounded input schema", async () => {
    const headers = await authenticatedMcpHeaders();

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {},
      }),
    });
    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        tools?: Array<{
          name: string;
          description?: string;
          inputSchema?: {
            properties?: Record<string, unknown>;
          };
        }>;
      };
    };

    const tool = body.result?.tools?.find(({ name }) => name === "list_issues");

    expect(tool).toBeDefined();
    expect(tool?.description).toContain("organization");
    expect(tool?.inputSchema?.properties).toMatchObject({
      projectId: expect.any(Object),
      view: expect.any(Object),
      status: expect.any(Object),
      issueType: expect.any(Object),
      priority: expect.any(Object),
      locale: expect.any(Object),
      assignee: expect.any(Object),
      search: expect.any(Object),
      sort: expect.any(Object),
      sortDir: expect.any(Object),
      limit: expect.any(Object),
      offset: expect.any(Object),
    });
    expect(tool?.inputSchema?.properties).toMatchObject({
      projectId: {
        type: "string",
        minLength: 1,
        maxLength: 128,
      },
      locale: {
        type: "string",
        minLength: 1,
        maxLength: 32,
      },
      search: {
        type: "string",
        maxLength: 200,
      },
      limit: {
        type: "integer",
        minimum: 1,
        maximum: 100,
        default: 50,
      },
      offset: {
        type: "integer",
        minimum: 0,
        default: 0,
      },
    });
  });

  it("returns compact issues with pagination metadata", async () => {
    const headers = await authenticatedMcpHeaders();
    const description = "x".repeat(600);

    const listSpy = vi.spyOn(organizationIssueService, "list").mockResolvedValueOnce({
      total: 3,
      summary: {
        total: 3,
        open: 2,
        inProgress: 1,
        resolved: 0,
        wontFix: 0,
      },
      issues: [
        {
          id: "issue-id",
          identifier: "HL-123",
          number: 123,
          projectId: "project-id",
          projectName: "Example project",
          title: "Example issue",
          description,
          issueType: "qa_failure",
          status: "open",
          targetLocale: "fr-FR",
          sourcePath: "src/messages.json",
          segmentId: "segment-id",
          linkKind: null,
          linkLabel: null,
          linkUrl: null,
          templateKey: null,
          reporter: null,
          assignee: "Thomas",
          assigneeUserId: "user-id",
          key: "homepage.title",
          sourceText: "Welcome",
          priority: "P0",
          createdAt: "2026-08-28T00:00:00.000Z",
          updatedAt: "2026-08-28T01:00:00.000Z",
          resolvedAt: null,
        },
      ],
    });

    try {
      const response = await app.request("http://localhost/mcp", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "list_issues",
            arguments: {
              projectId: "project-id",
              view: "qa_triage",
              status: "open",
              issueType: "qa_failure",
              priority: "P0",
              locale: "fr-FR",
              assignee: "me",
              search: "Example",
              sort: "created_at",
              sortDir: "asc",
              limit: 1,
              offset: 1,
            },
          },
        }),
      });

      expect(response.status).toBe(200);

      const body = (await response.json()) as {
        result?: {
          content?: Array<{
            type: string;
            text?: string;
          }>;
        };
      };

      const text = body.result?.content?.[0]?.text;
      expect(text).toBeDefined();

      const output = JSON.parse(text!) as {
        total: number;
        pagination: {
          limit: number;
          offset: number;
          hasMore: boolean;
          nextOffset: number | null;
        };
        issues: Array<{
          id: string;
          description: string;
        }>;
      };

      expect(output).toMatchObject({
        total: 3,
        pagination: {
          limit: 1,
          offset: 1,
          hasMore: true,
          nextOffset: 2,
        },
      });
      expect(output.issues[0]).toMatchObject({
        id: "issue-id",
        description: "x".repeat(500),
      });

      expect(listSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          organization: expect.any(Object),
          user: expect.any(Object),
        }),
        {
          projectId: "project-id",
          view: "qa_triage",
          status: "open",
          issueType: "qa_failure",
          priority: "P0",
          locale: "fr-FR",
          assignee: "me",
          search: "Example",
          sort: "created_at",
          sortDir: "asc",
          limit: 1,
          offset: 1,
        },
      );
    } finally {
      listSpy.mockRestore();
    }
  });

  it.each([
    ["out-of-range pagination", { limit: 101, offset: -1 }],
    ["a type-invalid status", { status: 1 }],
    ["a type-invalid search", { search: [] }],
  ])("returns invalid_issue_query for %s", async (_label, args) => {
    const headers = await authenticatedMcpHeaders();

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "list_issues",
          arguments: args,
        },
      }),
    });
    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{
          type: string;
          text?: string;
        }>;
      };
    };

    expect(body.result?.isError).toBe(true);

    const text = body.result?.content?.[0]?.text;
    expect(text).toBeDefined();
    expect(text).toContain("invalid_issue_query");
  });

  it("advertises the get_issue tool with issue identifier validation", async () => {
    const headers = await authenticatedMcpHeaders();

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {},
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        tools?: Array<{
          name: string;
          description?: string;
          inputSchema?: {
            required?: string[];
            properties?: Record<string, unknown>;
          };
        }>;
      };
    };

    const tool = body.result?.tools?.find(({ name }) => name === "get_issue");

    expect(tool).toBeDefined();
    expect(tool?.description).toContain("issue");
    expect(tool?.inputSchema?.required).toEqual(["projectId", "issueId"]);
    expect(tool?.inputSchema?.properties).toMatchObject({
      projectId: {
        type: "string",
        minLength: 1,
        maxLength: 128,
      },
      issueId: {
        type: "string",
      },
    });
  });

  it("advertises the update_issue tool with bounded mutable fields", async () => {
    const headers = await authenticatedMcpHeaders();

    const response = await app.request("http://localhost/mcp/sse", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {},
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        tools?: Array<{
          name: string;
          description?: string;
          inputSchema?: {
            required?: string[];
            properties?: Record<string, unknown>;
          };
        }>;
      };
    };

    const tool = body.result?.tools?.find(({ name }) => name === "update_issue");

    expect(tool).toBeDefined();
    expect(tool?.description).toContain("issue");
    expect(tool?.inputSchema?.required).toEqual(expect.arrayContaining(["projectId", "issueId"]));

    expect(tool?.inputSchema?.properties).toMatchObject({
      projectId: {
        type: "string",
        minLength: 1,
        maxLength: 128,
      },
      issueId: {
        type: "string",
      },
      title: {
        type: "string",
        minLength: 1,
        maxLength: 300,
      },
      description: {
        type: "string",
        maxLength: 20_000,
      },
      issueType: expect.any(Object),
      status: expect.any(Object),
      targetLocale: expect.any(Object),
      sourcePath: expect.any(Object),
      segmentId: expect.any(Object),
      translationKeyId: expect.any(Object),
      assigneeUserId: expect.any(Object),
      priority: expect.any(Object),
    });

    expect(tool?.inputSchema?.properties).not.toHaveProperty("values");
    expect(tool?.inputSchema?.properties).not.toHaveProperty("linkKind");
    expect(tool?.inputSchema?.properties).not.toHaveProperty("linkLabel");
    expect(tool?.inputSchema?.properties).not.toHaveProperty("linkUrl");
  });

  it("rejects an empty update_issue request", async () => {
    const headers = await authenticatedMcpHeaders();
    const updateSpy = vi.spyOn(IssueSheetService.prototype, "updateIssue");
    const prioritySpy = vi.spyOn(IssueSheetService.prototype, "setPriority");

    try {
      const response = await app.request("http://localhost/mcp/sse", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "update_issue",
            arguments: {
              projectId: "project-id",
              issueId: "HL-1",
            },
          },
        }),
      });

      expect(response.status).toBe(200);

      const body = (await response.json()) as {
        result?: {
          isError?: boolean;
          content?: Array<{ text?: string }>;
        };
      };

      expect(body.result?.isError).toBe(true);

      const text = body.result?.content?.[0]?.text;
      expect(text).toBeDefined();
      expect(text).toContain("invalid_issue_update");

      expect(updateSpy).not.toHaveBeenCalled();
      expect(prioritySpy).not.toHaveBeenCalled();
    } finally {
      updateSpy.mockRestore();
      prioritySpy.mockRestore();
    }
  });

  it.each([
    ["a type-invalid title", { title: 123 }],
    ["an overlong title", { title: "x".repeat(301) }],
    ["an invalid assignee UUID", { assigneeUserId: "not-a-uuid" }],
    ["an invalid priority", { priority: "P3" }],
  ])("returns invalid_issue_update for %s", async (_label, updates) => {
    const headers = await authenticatedMcpHeaders();
    const updateSpy = vi.spyOn(IssueSheetService.prototype, "updateIssue");
    const prioritySpy = vi.spyOn(IssueSheetService.prototype, "setPriority");

    try {
      const response = await app.request("http://localhost/mcp/sse", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "update_issue",
            arguments: {
              projectId: "project-id",
              issueId: "HL-1",
              ...updates,
            },
          },
        }),
      });

      expect(response.status).toBe(200);

      const body = (await response.json()) as {
        result?: {
          isError?: boolean;
          content?: Array<{ text?: string }>;
        };
      };

      expect(body.result?.isError).toBe(true);

      const text = body.result?.content?.[0]?.text;
      expect(text).toBeDefined();
      expect(text).toContain("invalid_issue_update");
      expect(updateSpy).not.toHaveBeenCalled();
      expect(prioritySpy).not.toHaveBeenCalled();
    } finally {
      updateSpy.mockRestore();
      prioritySpy.mockRestore();
    }
  });

  it("updates core issue fields as the MCP-authenticated user", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const service = new IssueSheetService();

    const created = await service.createIssue({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      actorUserId: auth.user.localUserId,
      body: {
        title: "Original title",
        description: "Original description",
        issueType: "translation_mistake",
        status: "open",
      },
    });

    const response = await app.request("http://localhost/mcp/sse", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "update_issue",
          arguments: {
            projectId: stored.project.id,
            issueId: created.identifier,
            title: "Updated through MCP",
            description: "Updated description",
            issueType: "qa_failure",
            status: "in_progress",
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const responseBody = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(responseBody.result?.isError).not.toBe(true);

    const text = responseBody.result?.content?.[0]?.text;
    expect(text).toBeDefined();

    const output = JSON.parse(text!) as {
      outcome: string;
      issue: {
        id: string;
        title: string;
        description: string;
        issueType: string;
        status: string;
      };
    };

    expect(output).toMatchObject({
      outcome: "updated",
      issue: {
        id: created.id,
        title: "Updated through MCP",
        description: "Updated description",
        issueType: "qa_failure",
        status: "in_progress",
      },
    });

    const activities = await db
      .select({
        actorUserId: schema.issueSheetActivities.actorUserId,
        type: schema.issueSheetActivities.type,
      })
      .from(schema.issueSheetActivities)
      .where(
        and(
          eq(schema.issueSheetActivities.issueId, created.id),
          eq(schema.issueSheetActivities.type, "status_changed"),
        ),
      );

    expect(activities).toEqual([
      {
        actorUserId: auth.user.localUserId,
        type: "status_changed",
      },
    ]);

    const issueTypeActivities = await db
      .select({
        actorUserId: schema.issueSheetActivities.actorUserId,
        type: schema.issueSheetActivities.type,
      })
      .from(schema.issueSheetActivities)
      .where(
        and(
          eq(schema.issueSheetActivities.issueId, created.id),
          eq(schema.issueSheetActivities.type, "issue_type_changed"),
        ),
      );

    expect(issueTypeActivities).toEqual([
      {
        actorUserId: auth.user.localUserId,
        type: "issue_type_changed",
      },
    ]);
  });

  it("reports title-only updates and repeated no-op updates correctly", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const service = new IssueSheetService();
    const created = await service.createIssue({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      actorUserId: auth.user.localUserId,
      body: {
        title: "Original title",
      },
    });

    const updateTitle = async () => {
      const response = await app.request("http://localhost/mcp/sse", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "update_issue",
            arguments: {
              projectId: stored.project.id,
              issueId: created.identifier,
              title: "Updated title",
            },
          },
        }),
      });

      expect(response.status).toBe(200);

      const body = (await response.json()) as {
        result?: {
          isError?: boolean;
          content?: Array<{ text?: string }>;
        };
      };

      expect(body.result?.isError).not.toBe(true);

      const text = body.result?.content?.[0]?.text;
      expect(text).toBeDefined();

      return JSON.parse(text!) as {
        outcome: "updated" | "unchanged";
        issue: {
          id: string;
          title: string;
        };
      };
    };

    await expect(updateTitle()).resolves.toMatchObject({
      outcome: "updated",
      issue: {
        id: created.id,
        title: "Updated title",
      },
    });

    await expect(updateTitle()).resolves.toMatchObject({
      outcome: "unchanged",
      issue: {
        id: created.id,
        title: "Updated title",
      },
    });
  });

  it("rolls back core fields when a combined priority update fails", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const service = new IssueSheetService();
    const created = await service.createIssue({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      actorUserId: auth.user.localUserId,
      body: {
        title: "Original atomic title",
      },
    });

    await service.ensureStarterColumns({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      actorUserId: auth.user.localUserId,
    });
    await db
      .update(schema.issueSheetColumns)
      .set({
        config: {
          options: [{ id: "P1", label: "P1", color: "amber" }],
        },
      })
      .where(
        and(
          eq(schema.issueSheetColumns.organizationId, auth.organization.localOrganizationId),
          eq(schema.issueSheetColumns.projectId, stored.project.id),
          eq(schema.issueSheetColumns.key, "priority"),
        ),
      );

    const response = await app.request("http://localhost/mcp/sse", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "update_issue",
          arguments: {
            projectId: stored.project.id,
            issueId: created.identifier,
            title: "Must roll back",
            priority: "P0",
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };
    expect(body.result?.isError).toBe(true);
    expect(body.result?.content?.[0]?.text).toContain("invalid_issue_update");

    const [persisted] = await db
      .select({ title: schema.issueSheetIssues.title })
      .from(schema.issueSheetIssues)
      .where(eq(schema.issueSheetIssues.id, created.id))
      .limit(1);

    expect(persisted?.title).toBe("Original atomic title");

    const priorityActivities = await db
      .select({ id: schema.issueSheetActivities.id })
      .from(schema.issueSheetActivities)
      .where(
        and(
          eq(schema.issueSheetActivities.issueId, created.id),
          eq(schema.issueSheetActivities.type, "priority_changed"),
        ),
      );

    expect(priorityActivities).toHaveLength(0);
  });

  it("clears nullable update_issue fields and preserves omitted fields", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const service = new IssueSheetService();

    const [translationKey] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId: auth.organization.localOrganizationId,
        projectId: stored.project.id,
        key: "update.nullable",
        sourceText: "Nullable source",
        normalizedSourceText: "Nullable source",
      })
      .returning({
        id: schema.projectTranslationKeys.id,
      });

    if (!translationKey) {
      throw new Error("expected translation key fixture");
    }

    const created = await service.createIssue({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      actorUserId: auth.user.localUserId,
      body: {
        title: "Nullable fields issue",
        description: "Description must remain",
        targetLocale: "fr-FR",
        sourcePath: "src/messages.json",
        segmentId: "nullable-segment",
        translationKeyId: translationKey.id,
        assigneeUserId: auth.user.localUserId,
      },
    });

    const clearFields = async () => {
      const response = await app.request("http://localhost/mcp/sse", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "update_issue",
            arguments: {
              projectId: stored.project.id,
              issueId: created.identifier,
              targetLocale: null,
              sourcePath: null,
              segmentId: null,
              translationKeyId: null,
              assigneeUserId: null,
            },
          },
        }),
      });

      expect(response.status).toBe(200);

      const responseBody = (await response.json()) as {
        result?: {
          isError?: boolean;
          content?: Array<{ text?: string }>;
        };
      };

      expect(responseBody.result?.isError).not.toBe(true);

      const text = responseBody.result?.content?.[0]?.text;
      expect(text).toBeDefined();

      return JSON.parse(text!) as {
        outcome: "updated" | "unchanged";
        issue: {
          id: string;
          description: string;
          targetLocale: string | null;
          sourcePath: string | null;
          segmentId: string | null;
          translationKeyId: string | null;
          assigneeUserId: string | null;
          linkedTranslationKey: {
            id: string;
            key: string;
            sourceText: string;
          } | null;
        };
      };
    };

    const first = await clearFields();

    expect(first).toMatchObject({
      outcome: "updated",
      issue: {
        id: created.id,
        description: "Description must remain",
        targetLocale: null,
        sourcePath: null,
        segmentId: null,
        translationKeyId: null,
        assigneeUserId: null,
        linkedTranslationKey: null,
      },
    });

    const retry = await clearFields();

    expect(retry).toMatchObject({
      outcome: "unchanged",
      issue: {
        id: created.id,
        description: "Description must remain",
        targetLocale: null,
        sourcePath: null,
        segmentId: null,
        translationKeyId: null,
        assigneeUserId: null,
        linkedTranslationKey: null,
      },
    });

    const activities = await db
      .select({
        actorUserId: schema.issueSheetActivities.actorUserId,
        type: schema.issueSheetActivities.type,
      })
      .from(schema.issueSheetActivities)
      .where(
        and(
          eq(schema.issueSheetActivities.issueId, created.id),
          eq(schema.issueSheetActivities.type, "assignee_changed"),
        ),
      );

    expect(activities).toHaveLength(2);
    expect(activities).toEqual(
      expect.arrayContaining([
        {
          actorUserId: auth.user.localUserId,
          type: "assignee_changed",
        },
      ]),
    );
    expect(
      activities.every(
        (activity) =>
          activity.actorUserId === auth.user.localUserId && activity.type === "assignee_changed",
      ),
    ).toBe(true);
  });

  it.each([
    ["assignee_not_assignable", "assignee_not_assignable"],
    ["translation_key_not_found", "translation_key_not_found"],
    ["invalid_issue_transition", "invalid_issue_transition"],
    ["invalid_issue_sheet_select_value", "invalid_issue_update"],
    ["issue_sheet_column_not_found", "invalid_issue_update"],
  ])("maps update issue failure %s to %s", async (serviceError, expectedCode) => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);

    const updateSpy = vi
      .spyOn(IssueSheetService.prototype, "updateIssue")
      .mockRejectedValueOnce(new Error(serviceError));

    try {
      const response = await app.request("http://localhost/mcp/sse", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "update_issue",
            arguments: {
              projectId: stored.project.id,
              issueId: "HL-1",
              title: "Updated title",
            },
          },
        }),
      });

      expect(response.status).toBe(200);

      const body = (await response.json()) as {
        result?: {
          isError?: boolean;
          content?: Array<{ type: string; text?: string }>;
        };
      };

      expect(body.result?.isError).toBe(true);

      const text = body.result?.content?.[0]?.text;
      expect(text).toBeDefined();
      expect(JSON.parse(text!)).toMatchObject({
        error: expectedCode,
      });
    } finally {
      updateSpy.mockRestore();
    }
  });

  it("rejects MCP issue tools when Autumn queries-board is disabled", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    isAutumnBooleanFeatureEnabledMock.mockResolvedValue(false);

    const createResponse = await callMcpTool(headers, "create_issue", {
      projectId: stored.project.id,
      title: "Should be plan-gated",
    });
    const createResult = await readMcpToolResult(createResponse);
    expect(createResult.isError).toBe(true);
    expect(createResult.output).toMatchObject({
      error: "feature_unavailable",
      message: "Queries is not included in your current plan.",
    });

    const listResponse = await callMcpTool(headers, "list_issues", {
      limit: 10,
      offset: 0,
    });
    const listResult = await readMcpToolResult(listResponse);
    expect(listResult.isError).toBe(true);
    expect(listResult.output).toMatchObject({
      error: "feature_unavailable",
    });

    expect(isAutumnBooleanFeatureEnabledMock).toHaveBeenCalled();
  });

  it("advertises the create_issue tool with a bounded input schema", async () => {
    const headers = await authenticatedMcpHeaders();

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {},
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        tools?: Array<{
          name: string;
          description?: string;
          inputSchema?: {
            required?: string[];
            properties?: Record<string, unknown>;
          };
        }>;
      };
    };

    const tool = body.result?.tools?.find(({ name }) => name === "create_issue");

    expect(tool).toBeDefined();
    expect(tool?.description).toContain("issue");
    expect(tool?.inputSchema?.required).toEqual(expect.arrayContaining(["projectId", "title"]));

    expect(tool?.inputSchema?.properties).toMatchObject({
      projectId: expect.any(Object),
      title: {
        type: "string",
        minLength: 1,
        maxLength: 300,
      },
      description: {
        type: "string",
        maxLength: 20_000,
      },
      issueType: expect.any(Object),
      status: expect.any(Object),
      targetLocale: {
        type: "string",
        minLength: 1,
        maxLength: 32,
      },
      sourcePath: {
        type: "string",
        minLength: 1,
        maxLength: 2048,
      },
      segmentId: {
        type: "string",
        minLength: 1,
        maxLength: 512,
      },
      translationKeyId: expect.any(Object),
      assigneeUserId: expect.any(Object),
      priority: expect.any(Object),
      idempotencyKey: {
        type: "string",
        minLength: 1,
        maxLength: 512,
      },
    });

    expect(tool?.inputSchema?.properties).not.toHaveProperty("externalRef");

    expect(tool?.inputSchema?.properties).toMatchObject({
      projectId: {
        description: expect.stringContaining("accessible Hyperlocalise project"),
      },
      title: {
        description: expect.stringContaining("issue title"),
      },
      description: {
        description: expect.stringContaining("detailed issue description"),
      },
      issueType: {
        description: expect.stringContaining("classification"),
      },
      status: {
        description: expect.stringContaining("initial issue status"),
      },
      targetLocale: {
        description: expect.stringContaining("target locale"),
      },
      sourcePath: {
        description: expect.stringContaining("source file"),
      },
      segmentId: {
        description: expect.stringContaining("segment identifier"),
      },
      translationKeyId: {
        description: expect.stringContaining("translation key"),
      },
      assigneeUserId: {
        description: expect.stringContaining("project member"),
      },
      priority: {
        description: expect.stringContaining("priority"),
      },
      idempotencyKey: {
        description: expect.stringContaining("retry key"),
      },
    });
  });

  it("advertises the list_issue_comments tool with bounded pagination input", async () => {
    const headers = await authenticatedMcpHeaders();
    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {},
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        tools?: Array<{
          name: string;
          description?: string;
          inputSchema?: {
            required?: string[];
            properties?: Record<string, unknown>;
          };
        }>;
      };
    };

    const tool = body.result?.tools?.find(({ name }) => name === "list_issue_comments");

    expect(tool).toBeDefined();
    expect(tool?.description).toContain("comment");
    expect(tool?.inputSchema?.required).toEqual(expect.arrayContaining(["projectId", "issueId"]));
    expect(tool?.inputSchema?.properties).toMatchObject({
      projectId: {
        type: "string",
      },
      issueId: {
        type: "string",
      },
      limit: {
        minimum: 1,
        maximum: 100,
      },
      cursor: {
        type: "string",
        minLength: 1,
        maxLength: 512,
      },
    });
  });

  it("returns an empty comment page for an accessible issue without comments", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const issue = await new IssueSheetService().createIssue({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      actorUserId: auth.user.localUserId,
      body: {
        title: "Issue without comments",
        issueType: "general_question",
      },
    });

    const listFeedSpy = vi.spyOn(IssueSheetService.prototype, "listFeed");

    try {
      const response = await app.request("http://localhost/mcp", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "list_issue_comments",
            arguments: {
              projectId: stored.project.id,
              issueId: issue.identifier,
            },
          },
        }),
      });

      expect(response.status).toBe(200);

      const body = (await response.json()) as {
        result?: {
          isError?: boolean;
          content?: Array<{
            type: string;
            text?: string;
          }>;
        };
      };

      expect(body.result?.isError).not.toBe(true);

      const text = body.result?.content?.[0]?.text;
      expect(text).toBeDefined();

      const output = JSON.parse(text!) as {
        comments: unknown[];
        nextCursor: string | null;
      };

      expect(output).toEqual({
        comments: [],
        nextCursor: null,
      });

      expect(listFeedSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: auth.organization.localOrganizationId,
          projectId: stored.project.id,
          issueId: issue.identifier,
          actorUserId: auth.user.localUserId,
        }),
      );
    } finally {
      listFeedSpy.mockRestore();
    }
  });

  it("returns root comments and replies without feed activities", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const issueService = new IssueSheetService();
    const commentService = new IssueSheetCommentService();

    const issue = await issueService.createIssue({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      actorUserId: auth.user.localUserId,
      body: {
        title: "Issue with discussion",
        issueType: "general_question",
      },
    });

    const root = await commentService.create({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      issueId: issue.id,
      actorUserId: auth.user.localUserId,
      role: auth.membership.role,
      auth,
      body: {
        body: "Root comment",
        mentionedUserIds: [auth.user.localUserId],
        mentionedIssueIds: [issue.id],
      },
    });

    expect(root.ok).toBe(true);

    if (!root.ok) {
      throw new Error("expected root comment creation to succeed");
    }

    const reply = await commentService.create({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      issueId: issue.id,
      actorUserId: auth.user.localUserId,
      role: auth.membership.role,
      auth,
      body: {
        body: "Reply comment",
        parentId: root.value.id,
      },
    });

    expect(reply.ok).toBe(true);

    if (!reply.ok) {
      throw new Error("expected reply creation to succeed");
    }

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "list_issue_comments",
          arguments: {
            projectId: stored.project.id,
            issueId: issue.identifier,
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{
          type: string;
          text?: string;
        }>;
      };
    };

    expect(body.result?.isError).not.toBe(true);

    const text = body.result?.content?.[0]?.text;
    expect(text).toBeDefined();

    const output = JSON.parse(text!) as {
      comments: Array<{
        id: string;
        body: string;
        parentId: string | null;
        author: {
          userId: string;
          displayName: string;
          email: string | null;
          avatarUrl: string | null;
        } | null;
        mentionedUserIds: string[];
        mentionedIssueIds: string[];
        createdAt: string;
        updatedAt: string;
      }>;
      nextCursor: string | null;
    };

    expect(output.comments).toHaveLength(2);
    expect(output.comments[0]).toMatchObject({
      id: root.value.id,
      body: "Root comment",
      parentId: null,
      author: {
        userId: auth.user.localUserId,
        displayName: expect.any(String),
      },
      mentionedUserIds: [auth.user.localUserId],
      mentionedIssueIds: [issue.id],
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });

    expect(output.comments[1]).toMatchObject({
      body: "Reply comment",
      parentId: root.value.id,
    });

    expect(output.comments.map((comment) => comment.id)).toEqual([root.value.id, reply.value.id]);
    expect(output.nextCursor).toBeNull();

    expect(output.comments[0]).not.toHaveProperty("organizationId");
    expect(output.comments[0]).not.toHaveProperty("projectId");
    expect(output.comments[0]).not.toHaveProperty("issueId");
    expect(output.comments[0]).not.toHaveProperty("path");
    expect(output.comments[0]).not.toHaveProperty("depth");
    expect(output.comments[0]).not.toHaveProperty("canEdit");
    expect(output.comments[0]).not.toHaveProperty("canDelete");
  });

  it("does not return deleted comments", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const issueService = new IssueSheetService();
    const commentService = new IssueSheetCommentService();

    const issue = await issueService.createIssue({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      actorUserId: auth.user.localUserId,
      body: {
        title: "Issue with deleted comment",
        issueType: "general_question",
      },
    });

    const comment = await commentService.create({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      issueId: issue.id,
      actorUserId: auth.user.localUserId,
      role: auth.membership.role,
      auth,
      body: {
        body: "Comment to delete",
      },
    });

    expect(comment.ok).toBe(true);

    if (!comment.ok) {
      throw new Error("expected comment creation to succeed");
    }

    const deleted = await commentService.delete({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      issueId: issue.id,
      commentId: comment.value.id,
      actorUserId: auth.user.localUserId,
      role: auth.membership.role,
    });

    expect(deleted).toEqual({ ok: true });

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "list_issue_comments",
          arguments: {
            projectId: stored.project.id,
            issueId: issue.identifier,
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{
          type: string;
          text?: string;
        }>;
      };
    };

    expect(body.result?.isError).not.toBe(true);

    const text = body.result?.content?.[0]?.text;
    expect(text).toBeDefined();

    const output = JSON.parse(text!) as {
      comments: Array<{
        id: string;
        body: string;
      }>;
      nextCursor: string | null;
    };

    expect(output).toEqual({
      comments: [],
      nextCursor: null,
    });

    expect(output.comments.some((item) => item.id === comment.value.id)).toBe(false);
  });

  it("paginates comments after the cursor comment is deleted", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const issueService = new IssueSheetService();
    const commentService = new IssueSheetCommentService();

    const issue = await issueService.createIssue({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      actorUserId: auth.user.localUserId,
      body: {
        title: "Issue with paginated comments",
        issueType: "general_question",
      },
    });

    const firstComment = await commentService.create({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      issueId: issue.id,
      actorUserId: auth.user.localUserId,
      role: auth.membership.role,
      auth,
      body: {
        body: "First comment",
      },
    });

    expect(firstComment.ok).toBe(true);

    if (!firstComment.ok) {
      throw new Error("expected first comment creation to succeed");
    }

    const secondComment = await commentService.create({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      issueId: issue.id,
      actorUserId: auth.user.localUserId,
      role: auth.membership.role,
      auth,
      body: {
        body: "Second comment",
      },
    });

    expect(secondComment.ok).toBe(true);

    if (!secondComment.ok) {
      throw new Error("expected second comment creation to succeed");
    }

    // Give the comments deterministic ordering even if PostgreSQL assigned
    // equal timestamps during this fast test.
    const sharedCreatedAt = new Date(Date.now() + 60_000);

    await db
      .update(schema.issueSheetComments)
      .set({
        createdAt: sharedCreatedAt,
        updatedAt: sharedCreatedAt,
      })
      .where(eq(schema.issueSheetComments.id, firstComment.value.id));

    await db
      .update(schema.issueSheetComments)
      .set({
        createdAt: sharedCreatedAt,
        updatedAt: sharedCreatedAt,
      })
      .where(eq(schema.issueSheetComments.id, secondComment.value.id));

    const expectedComments = [
      {
        id: firstComment.value.id,
        body: "First comment",
      },
      {
        id: secondComment.value.id,
        body: "Second comment",
      },
    ].sort((left, right) => left.id.localeCompare(right.id));

    const callListIssueComments = async (cursor?: string) => {
      const response = await app.request("http://localhost/mcp", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "list_issue_comments",
            arguments: {
              projectId: stored.project.id,
              issueId: issue.identifier,
              limit: 1,
              ...(cursor ? { cursor } : {}),
            },
          },
        }),
      });

      expect(response.status).toBe(200);

      const body = (await response.json()) as {
        result?: {
          isError?: boolean;
          content?: Array<{
            type: string;
            text?: string;
          }>;
        };
      };

      expect(body.result?.isError).not.toBe(true);

      const text = body.result?.content?.[0]?.text;
      expect(text).toBeDefined();

      return JSON.parse(text!) as {
        comments: Array<{
          id: string;
          body: string;
        }>;
        nextCursor: string | null;
      };
    };

    const firstPage = await callListIssueComments();

    expect(firstPage.comments).toEqual([expect.objectContaining(expectedComments[0])]);

    expect(firstPage.nextCursor).toEqual(expect.any(String));

    const deleted = await commentService.delete({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      issueId: issue.id,
      commentId: firstPage.comments[0]!.id,
      actorUserId: auth.user.localUserId,
      role: auth.membership.role,
    });

    expect(deleted).toEqual({ ok: true });

    const secondPage = await callListIssueComments(firstPage.nextCursor!);

    expect(secondPage.comments).toEqual([expect.objectContaining(expectedComments[1])]);

    expect(secondPage.nextCursor).toBeNull();

    expect([firstPage.comments[0]?.id, secondPage.comments[0]?.id]).toEqual(
      expectedComments.map((comment) => comment.id),
    );
  });

  it("rejects a comment cursor belonging to another issue", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const issueService = new IssueSheetService();
    const commentService = new IssueSheetCommentService();

    const issueA = await issueService.createIssue({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      actorUserId: auth.user.localUserId,
      body: {
        title: "Issue A",
        issueType: "general_question",
      },
    });

    const issueB = await issueService.createIssue({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      actorUserId: auth.user.localUserId,
      body: {
        title: "Issue B",
        issueType: "general_question",
      },
    });

    for (const body of ["First issue A comment", "Second issue A comment"]) {
      const comment = await commentService.create({
        organizationId: auth.organization.localOrganizationId,
        projectId: stored.project.id,
        issueId: issueA.id,
        actorUserId: auth.user.localUserId,
        role: auth.membership.role,
        auth,
        body: { body },
      });

      expect(comment.ok).toBe(true);

      if (!comment.ok) {
        throw new Error("expected comment creation to succeed");
      }
    }

    const callListIssueComments = async (input: {
      issueId: string;
      cursor?: string;
      limit?: number;
    }) => {
      const response = await app.request("http://localhost/mcp", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "list_issue_comments",
            arguments: {
              projectId: stored.project.id,
              issueId: input.issueId,
              limit: input.limit ?? 1,
              ...(input.cursor ? { cursor: input.cursor } : {}),
            },
          },
        }),
      });

      expect(response.status).toBe(200);

      return (await response.json()) as {
        result?: {
          isError?: boolean;
          content?: Array<{
            type: string;
            text?: string;
          }>;
        };
      };
    };

    const issueAResponse = await callListIssueComments({
      issueId: issueA.identifier,
      limit: 1,
    });

    expect(issueAResponse.result?.isError).not.toBe(true);

    const firstPageText = issueAResponse.result?.content?.[0]?.text;

    expect(firstPageText).toBeDefined();

    const firstPage = JSON.parse(firstPageText!) as {
      comments: Array<{ id: string }>;
      nextCursor: string | null;
    };

    expect(firstPage.comments).toHaveLength(1);
    expect(firstPage.nextCursor).toEqual(expect.any(String));

    const issueBResponse = await callListIssueComments({
      issueId: issueB.identifier,
      cursor: firstPage.nextCursor!,
    });

    expect(issueBResponse.result?.isError).toBe(true);

    const errorText = issueBResponse.result?.content?.[0]?.text;

    expect(errorText).toBeDefined();
    expect(errorText).toContain("invalid_comment_cursor");
  });

  it("returns invalid_comment_cursor for a malformed cursor", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const issue = await new IssueSheetService().createIssue({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      actorUserId: auth.user.localUserId,
      body: {
        title: "Issue with invalid cursor",
        issueType: "general_question",
      },
    });

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "list_issue_comments",
          arguments: {
            projectId: stored.project.id,
            issueId: issue.identifier,
            cursor: "not-a-valid-cursor",
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{
          type: string;
          text?: string;
        }>;
      };
    };

    expect(body.result?.isError).toBe(true);
    expect(body.result?.content?.[0]?.text).toContain("invalid_comment_cursor");
  });

  it.each([
    {
      label: "wrong JSON type",
      cursor: 123,
    },
    {
      label: "overlong value",
      cursor: "x".repeat(513),
    },
  ])("returns invalid_comment_cursor for a $label cursor", async ({ cursor }) => {
    const headers = await authenticatedMcpHeaders();
    const listFeedSpy = vi.spyOn(IssueSheetService.prototype, "listFeed");

    try {
      const response = await app.request("http://localhost/mcp", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "list_issue_comments",
            arguments: {
              projectId: "project-id",
              issueId: "HL-1",
              cursor,
            },
          },
        }),
      });

      expect(response.status).toBe(200);

      const body = (await response.json()) as {
        result?: {
          isError?: boolean;
          content?: Array<{
            type: string;
            text?: string;
          }>;
        };
      };

      expect(body.result?.isError).toBe(true);
      expect(body.result?.content?.[0]?.text).toContain("invalid_comment_cursor");
      expect(listFeedSpy).not.toHaveBeenCalled();
    } finally {
      listFeedSpy.mockRestore();
    }
  });

  it("advertises the create_issue_comment tool with bounded input", async () => {
    const headers = await authenticatedMcpHeaders();

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {},
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        tools?: Array<{
          name: string;
          description?: string;
          inputSchema?: {
            required?: string[];
            properties?: Record<string, unknown>;
          };
        }>;
      };
    };

    const tool = body.result?.tools?.find(({ name }) => name === "create_issue_comment");

    expect(tool).toBeDefined();
    expect(tool?.description).toContain("issue");
    expect(tool?.inputSchema?.required).toEqual(
      expect.arrayContaining(["projectId", "issueId", "body"]),
    );

    expect(tool?.inputSchema?.properties).toMatchObject({
      projectId: {
        type: "string",
        minLength: 1,
        maxLength: 128,
        description: expect.any(String),
      },
      issueId: {
        type: "string",
        description: expect.any(String),
      },
      body: {
        type: "string",
        minLength: 1,
        maxLength: 32_000,
        description: expect.any(String),
      },
      parentId: {
        type: "string",
        format: "uuid",
        description: expect.any(String),
      },
      mentionedUserIds: {
        type: "array",
        maxItems: 50,
        items: {
          type: "string",
          format: "uuid",
        },
        description: expect.any(String),
      },
      mentionedIssueIds: {
        type: "array",
        maxItems: 50,
        items: {
          type: "string",
          format: "uuid",
        },
        description: expect.any(String),
      },
    });

    expect(tool?.inputSchema?.properties).not.toHaveProperty("author");
    expect(tool?.inputSchema?.properties).not.toHaveProperty("authorUserId");
  });

  it("creates a root issue comment as the MCP-authenticated user", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const issueService = new IssueSheetService();

    const issue = await issueService.createIssue({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      actorUserId: auth.user.localUserId,
      body: {
        title: "Issue receiving an MCP comment",
        issueType: "general_question",
      },
    });

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "create_issue_comment",
          arguments: {
            projectId: stored.project.id,
            issueId: issue.identifier,
            body: "**Please review this translation.**",
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const responseBody = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{
          type: string;
          text?: string;
        }>;
      };
    };

    expect(responseBody.result?.isError).not.toBe(true);

    const text = responseBody.result?.content?.[0]?.text;

    expect(text).toBeDefined();

    const comment = JSON.parse(text!) as {
      id: string;
      body: string;
      author: {
        userId: string;
        displayName: string;
      } | null;
      parentId: string | null;
      mentionedUserIds: string[];
      mentionedIssueIds: string[];
      createdAt: string;
      updatedAt: string;
    };

    expect(comment).toMatchObject({
      id: expect.any(String),
      body: "**Please review this translation.**",
      author: {
        userId: auth.user.localUserId,
        displayName: expect.any(String),
      },
      parentId: null,
      mentionedUserIds: [],
      mentionedIssueIds: [],
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
  });

  it("creates a reply to an existing issue comment", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const issueService = new IssueSheetService();
    const commentService = new IssueSheetCommentService();

    const issue = await issueService.createIssue({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      actorUserId: auth.user.localUserId,
      body: {
        title: "Issue with a reply",
        issueType: "general_question",
      },
    });

    const root = await commentService.create({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      issueId: issue.id,
      actorUserId: auth.user.localUserId,
      role: auth.membership.role,
      auth,
      body: {
        body: "Root comment",
      },
    });

    expect(root.ok).toBe(true);

    if (!root.ok) {
      throw new Error("expected root comment creation to succeed");
    }

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "create_issue_comment",
          arguments: {
            projectId: stored.project.id,
            issueId: issue.identifier,
            body: "Reply created through MCP",
            parentId: root.value.id,
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const responseBody = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{
          type: string;
          text?: string;
        }>;
      };
    };

    expect(responseBody.result?.isError).not.toBe(true);

    const text = responseBody.result?.content?.[0]?.text;
    expect(text).toBeDefined();

    const comment = JSON.parse(text!) as {
      id: string;
      body: string;
      author: {
        userId: string;
        displayName: string;
      } | null;
      parentId: string | null;
      mentionedUserIds: string[];
      mentionedIssueIds: string[];
      createdAt: string;
      updatedAt: string;
    };

    expect(comment).toMatchObject({
      id: expect.any(String),
      body: "Reply created through MCP",
      author: {
        userId: auth.user.localUserId,
        displayName: expect.any(String),
      },
      parentId: root.value.id,
      mentionedUserIds: [],
      mentionedIssueIds: [],
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });

    expect(comment).not.toHaveProperty("path");
    expect(comment).not.toHaveProperty("depth");
    expect(comment).not.toHaveProperty("organizationId");
    expect(comment).not.toHaveProperty("projectId");
    expect(comment).not.toHaveProperty("issueId");
  });

  it("creates an issue comment with user and issue mentions", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const issueService = new IssueSheetService();

    const issue = await issueService.createIssue({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      actorUserId: auth.user.localUserId,
      body: {
        title: "Issue receiving an MCP comment with mentions",
        issueType: "general_question",
      },
    });

    const createCommentSpy = vi.spyOn(IssueSheetCommentService.prototype, "create");

    try {
      const response = await app.request("http://localhost/mcp", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "create_issue_comment",
            arguments: {
              projectId: stored.project.id,
              issueId: issue.identifier,
              body: "Please review this mentioned issue.",
              mentionedUserIds: [auth.user.localUserId],
              mentionedIssueIds: [issue.id],
            },
          },
        }),
      });

      expect(response.status).toBe(200);

      const responseBody = (await response.json()) as {
        result?: {
          isError?: boolean;
          content?: Array<{
            type: string;
            text?: string;
          }>;
        };
      };

      expect(responseBody.result?.isError).not.toBe(true);

      const text = responseBody.result?.content?.[0]?.text;
      expect(text).toBeDefined();

      const comment = JSON.parse(text!) as {
        id: string;
        body: string;
        author: {
          userId: string;
          displayName: string;
        } | null;
        parentId: string | null;
        mentionedUserIds: string[];
        mentionedIssueIds: string[];
        createdAt: string;
        updatedAt: string;
      };

      expect(comment).toMatchObject({
        id: expect.any(String),
        body: "Please review this mentioned issue.",
        author: {
          userId: auth.user.localUserId,
          displayName: expect.any(String),
        },
        parentId: null,
        mentionedUserIds: [auth.user.localUserId],
        mentionedIssueIds: [issue.id],
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });

      expect(createCommentSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: auth.organization.localOrganizationId,
          projectId: stored.project.id,
          issueId: issue.identifier,
          actorUserId: auth.user.localUserId,
          role: auth.membership.role,
          auth: expect.objectContaining({
            organization: expect.objectContaining({
              localOrganizationId: auth.organization.localOrganizationId,
            }),
            user: expect.objectContaining({
              localUserId: auth.user.localUserId,
            }),
          }),
          body: {
            body: "Please review this mentioned issue.",
            mentionedUserIds: [auth.user.localUserId],
            mentionedIssueIds: [issue.id],
          },
        }),
      );
    } finally {
      createCommentSpy.mockRestore();
    }
  });

  it.each([
    {
      label: "missing parent",
      extraArguments: {
        parentId: "00000000-0000-4000-8000-000000000000",
      },
      expectedError: "parent_not_found",
    },
    {
      label: "invalid mentioned user",
      extraArguments: {
        mentionedUserIds: ["00000000-0000-4000-8000-000000000001"],
      },
      expectedError: "invalid_mentioned_users",
    },
    {
      label: "invalid mentioned issue",
      extraArguments: {
        mentionedIssueIds: ["00000000-0000-4000-8000-000000000002"],
      },
      expectedError: "invalid_mentioned_issues",
    },
  ])("returns a stable error for a $label", async ({ extraArguments, expectedError }) => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const issue = await new IssueSheetService().createIssue({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      actorUserId: auth.user.localUserId,
      body: {
        title: "Issue rejecting an invalid comment reference",
        issueType: "general_question",
      },
    });

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "create_issue_comment",
          arguments: {
            projectId: stored.project.id,
            issueId: issue.identifier,
            body: "Comment with an invalid reference",
            ...extraArguments,
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const responseBody = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ type: string; text?: string }>;
      };
    };

    expect(responseBody.result?.isError).toBe(true);
    expect(responseBody.result?.content?.[0]?.text).toContain(expectedError);
  });

  it.each([
    { label: "empty", body: "   " },
    { label: "oversized", body: "x".repeat(32_001) },
  ])("rejects an $label issue comment body", async ({ body: commentBody }) => {
    const headers = await authenticatedMcpHeaders();
    const createCommentSpy = vi.spyOn(IssueSheetCommentService.prototype, "create");

    try {
      const response = await app.request("http://localhost/mcp", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "create_issue_comment",
            arguments: {
              projectId: "project-id",
              issueId: "HL-1",
              body: commentBody,
            },
          },
        }),
      });

      expect(response.status).toBe(200);

      const responseBody = (await response.json()) as {
        result?: { isError?: boolean };
      };

      expect(responseBody.result?.isError).toBe(true);
      expect(createCommentSpy).not.toHaveBeenCalled();
    } finally {
      createCommentSpy.mockRestore();
    }
  });

  it("maps a forbidden comment creation to comment_not_allowed", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const createCommentSpy = vi
      .spyOn(IssueSheetCommentService.prototype, "create")
      .mockResolvedValueOnce({ ok: false, error: { code: "forbidden" } });

    try {
      const response = await app.request("http://localhost/mcp", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "create_issue_comment",
            arguments: {
              projectId: stored.project.id,
              issueId: "HL-1",
              body: "Comment creation must be rejected",
            },
          },
        }),
      });

      expect(response.status).toBe(200);

      const responseBody = (await response.json()) as {
        result?: {
          isError?: boolean;
          content?: Array<{ type: string; text?: string }>;
        };
      };

      expect(responseBody.result?.isError).toBe(true);
      expect(responseBody.result?.content?.[0]?.text).toContain("comment_not_allowed");
    } finally {
      createCommentSpy.mockRestore();
    }
  });

  it("rejects get_issue calls with a non-UUID issue ID", async () => {
    const headers = await authenticatedMcpHeaders();
    const getIssueSpy = vi.spyOn(IssueSheetService.prototype, "getIssue");

    try {
      const response = await app.request("http://localhost/mcp", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "get_issue",
            arguments: {
              projectId: "project-id",
              issueId: "not-a-uuid",
            },
          },
        }),
      });

      expect(response.status).toBe(200);

      const body = (await response.json()) as {
        result?: {
          isError?: boolean;
        };
      };

      expect(body.result?.isError).toBe(true);
      expect(getIssueSpy).not.toHaveBeenCalled();
    } finally {
      getIssueSpy.mockRestore();
    }
  });

  it("returns the complete accessible issue detail", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const service = new IssueSheetService();

    const [translationKey] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId: auth.organization.localOrganizationId,
        projectId: stored.project.id,
        key: "home.title",
        sourceText: "Welcome",
        normalizedSourceText: "Welcome",
      })
      .returning({
        id: schema.projectTranslationKeys.id,
      });

    if (!translationKey) {
      throw new Error("expected translation key fixture");
    }

    const created = await service.createIssue({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      actorUserId: auth.user.localUserId,
      body: {
        title: "Detailed MCP issue",
        description: "Full issue description",
        issueType: "translation_mistake",
        status: "open",
        targetLocale: "fr-FR",
        sourcePath: "src/messages.json",
        segmentId: "homepage.title",
        priority: "P1",
        translationKeyId: translationKey.id,
      },
    });

    await service.setValue({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      issueId: created.id,
      body: {
        columnKey: "owner_note",
        value: "Needs linguistic review",
      },
    });

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "get_issue",
          arguments: {
            projectId: stored.project.id,
            issueId: created.id,
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).not.toBe(true);

    const text = body.result?.content?.[0]?.text;
    expect(text).toBeDefined();

    const output = JSON.parse(text!) as {
      issue: Record<string, unknown>;
    };

    expect(output.issue).toMatchObject({
      id: created.id,
      identifier: created.identifier,
      title: "Detailed MCP issue",
      description: "Full issue description",
      issueType: "translation_mistake",
      status: "open",
      targetLocale: "fr-FR",
      sourcePath: "src/messages.json",
      segmentId: "homepage.title",
      translationKeyId: translationKey.id,
      linkedTranslationKey: {
        id: translationKey.id,
        key: "home.title",
        sourceText: "Welcome",
      },
      assigneeUserId: null,
      resolvedAt: null,
      isWatching: true,
      values: {
        priority: "P1",
        owner_note: "Needs linguistic review",
      },
      number: created.number,
      reporter: created.reporter,
      assignee: null,
      linkedCommentId: null,
      linkedAgentRunId: null,
      linkKind: null,
      linkLabel: null,
      linkUrl: null,
      externalRef: null,
      templateKey: null,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
    });

    expect(output.issue).not.toHaveProperty("key");
    expect(output.issue).not.toHaveProperty("sourceText");
  });

  it.each([
    ["title length", { title: "x".repeat(301) }],
    [
      "description length",
      {
        title: "Valid title",
        description: "x".repeat(20_001),
      },
    ],
    [
      "locale length",
      {
        title: "Valid title",
        targetLocale: "x".repeat(33),
      },
    ],
    [
      "invalid priority",
      {
        title: "Valid title",
        priority: "P3",
      },
    ],
    [
      "invalid assignee UUID",
      {
        title: "Valid title",
        assigneeUserId: "not-a-uuid",
      },
    ],
    [
      "invalid translation key UUID",
      {
        title: "Valid title",
        translationKeyId: "not-a-uuid",
      },
    ],
    [
      "idempotency key length",
      {
        title: "Valid title",
        idempotencyKey: "x".repeat(513),
      },
    ],
  ])("rejects create_issue input with invalid %s", async (_label, invalidInput) => {
    const headers = await authenticatedMcpHeaders();

    const createSpy = vi.spyOn(IssueSheetService.prototype, "createIssue");

    try {
      const response = await app.request("http://localhost/mcp", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "create_issue",
            arguments: {
              projectId: "project-id",
              ...invalidInput,
            },
          },
        }),
      });

      expect(response.status).toBe(200);

      const body = (await response.json()) as {
        result?: {
          isError?: boolean;
        };
      };

      expect(body.result?.isError).toBe(true);
      expect(createSpy).not.toHaveBeenCalled();
    } finally {
      createSpy.mockRestore();
    }
  });

  it("creates an issue as the MCP-authenticated user", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const createSpy = vi.spyOn(IssueSheetService.prototype, "createIssue").mockResolvedValueOnce({
      id: "00000000-0000-4000-8000-000000000123",
      identifier: "HL-123",
      number: 123,
      title: "Incorrect French translation",
      description: "The CTA is mistranslated",
      issueType: "translation_mistake",
      status: "open",
      targetLocale: "fr-FR",
      sourcePath: "src/messages.json",
      segmentId: null,
      translationKeyId: null,
      linkedCommentId: null,
      linkedAgentRunId: null,
      linkKind: "manual",
      linkLabel: "MCP",
      linkUrl: null,
      externalRef: "mcp:request-123",
      templateKey: null,
      assigneeUserId: null,
      reporter: "Thomas",
      assignee: null,
      key: null,
      sourceText: null,
      createdAt: "2026-08-31T00:00:00.000Z",
      updatedAt: "2026-08-31T00:00:00.000Z",
      resolvedAt: null,
      values: {
        priority: "P1",
      },
      isWatching: true,
    });

    try {
      const response = await app.request("http://localhost/mcp", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "create_issue",
            arguments: {
              projectId: stored.project.id,
              title: "Incorrect French translation",
              description: "The CTA is mistranslated",
              issueType: "translation_mistake",
              targetLocale: "fr-FR",
              sourcePath: "src/messages.json",
              priority: "P1",
              idempotencyKey: "request-123",
            },
          },
        }),
      });

      expect(response.status).toBe(200);

      expect(createSpy).toHaveBeenCalledWith({
        organizationId: auth.organization.localOrganizationId,
        projectId: stored.project.id,
        actorUserId: auth.user.localUserId,
        deduplicateLinkedIssues: false,
        metadata: {
          mcpCreateIssueFingerprint: expect.stringMatching(/^[a-f0-9]{64}$/),
        },
        body: {
          title: "Incorrect French translation",
          description: "The CTA is mistranslated",
          issueType: "translation_mistake",
          targetLocale: "fr-FR",
          sourcePath: "src/messages.json",
          priority: "P1",
          linkKind: "manual",
          linkLabel: "MCP",
          externalRef: "mcp:request-123",
        },
      });

      const body = (await response.json()) as {
        result?: {
          isError?: boolean;
          content?: Array<{ type: string; text?: string }>;
        };
      };

      expect(body.result?.isError).not.toBe(true);

      const text = body.result?.content?.[0]?.text;
      expect(text).toBeDefined();
      expect(JSON.parse(text!)).toMatchObject({
        id: "00000000-0000-4000-8000-000000000123",
        projectId: stored.project.id,
        title: "Incorrect French translation",
        priority: "P1",
      });
    } finally {
      createSpy.mockRestore();
    }
  });

  it("does not deduplicate new MCP issues by segment and locale", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const service = new IssueSheetService();
    const existing = await service.createIssue({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      actorUserId: auth.user.localUserId,
      body: {
        title: "Existing linked issue",
        targetLocale: "fr-FR",
        segmentId: "shared-segment",
        linkKind: "manual",
      },
    });

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "create_issue",
          arguments: {
            projectId: stored.project.id,
            title: "New MCP issue",
            targetLocale: "fr-FR",
            segmentId: "shared-segment",
            idempotencyKey: "new-segment-issue",
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const responseBody = (await response.json()) as {
      result?: { content?: Array<{ text?: string }> };
    };
    const text = responseBody.result?.content?.[0]?.text;
    expect(text).toBeDefined();

    const created = JSON.parse(text!) as { id: string; title: string };
    expect(created).toMatchObject({ title: "New MCP issue" });
    expect(created.id).not.toBe(existing.id);

    const rows = await db
      .select({ id: schema.issueSheetIssues.id })
      .from(schema.issueSheetIssues)
      .where(
        and(
          eq(schema.issueSheetIssues.projectId, stored.project.id),
          eq(schema.issueSheetIssues.segmentId, "shared-segment"),
          eq(schema.issueSheetIssues.targetLocale, "fr-FR"),
        ),
      );

    expect(rows).toHaveLength(2);
  });

  it("reuses an issue for an equivalent retry and rejects a conflicting payload", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const callCreateIssue = async (title: string) =>
      app.request("http://localhost/mcp", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "create_issue",
            arguments: {
              projectId: stored.project.id,
              title,
              description: "Retry-safe description",
              issueType: "general_question",
              priority: "P1",
              idempotencyKey: "retry-123",
            },
          },
        }),
      });

    const readToolResult = async (response: Response) => {
      expect(response.status).toBe(200);

      const body = (await response.json()) as {
        result?: {
          isError?: boolean;
          content?: Array<{ type: string; text?: string }>;
        };
      };

      const text = body.result?.content?.[0]?.text;
      expect(text).toBeDefined();

      return {
        isError: body.result?.isError === true,
        output: JSON.parse(text!),
      };
    };

    const first = await readToolResult(await callCreateIssue("Retry-safe issue"));

    await db
      .update(schema.issueSheetIssues)
      .set({ title: "Edited after the original request", status: "in_progress" })
      .where(eq(schema.issueSheetIssues.id, first.output.id));

    const retry = await readToolResult(await callCreateIssue("Retry-safe issue"));

    expect(first.isError).toBe(false);
    expect(retry.isError).toBe(false);
    expect(retry.output.id).toBe(first.output.id);

    const rows = await db
      .select({ id: schema.issueSheetIssues.id })
      .from(schema.issueSheetIssues)
      .where(
        and(
          eq(schema.issueSheetIssues.projectId, stored.project.id),
          eq(schema.issueSheetIssues.externalRef, "mcp:retry-123"),
        ),
      );

    expect(rows).toHaveLength(1);

    const [persistedIssue] = await db
      .select({
        reporterUserId: schema.issueSheetIssues.reporterUserId,
      })
      .from(schema.issueSheetIssues)
      .where(eq(schema.issueSheetIssues.id, first.output.id))
      .limit(1);

    expect(persistedIssue).toEqual({
      reporterUserId: auth.user.localUserId,
    });

    const createdActivities = await db
      .select({
        actorUserId: schema.issueSheetActivities.actorUserId,
        type: schema.issueSheetActivities.type,
      })
      .from(schema.issueSheetActivities)
      .where(
        and(
          eq(schema.issueSheetActivities.issueId, first.output.id),
          eq(schema.issueSheetActivities.type, "issue_created"),
        ),
      );

    expect(createdActivities).toEqual([
      {
        actorUserId: auth.user.localUserId,
        type: "issue_created",
      },
    ]);

    const conflict = await readToolResult(await callCreateIssue("Different retry payload"));

    expect(conflict.isError).toBe(true);
    expect(conflict.output).toMatchObject({
      error: "issue_already_exists",
    });
  });

  it.each([
    ["assignee_not_assignable", "assignee_not_assignable"],
    ["translation_key_not_found", "translation_key_not_found"],
    ["duplicate external reference", "issue_already_exists"],
  ])("maps create issue failure %s to %s", async (serviceError, expectedCode) => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);

    const createSpy = vi
      .spyOn(IssueSheetService.prototype, "createIssue")
      .mockRejectedValueOnce(new Error(serviceError));

    try {
      const response = await app.request("http://localhost/mcp", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "create_issue",
            arguments: {
              projectId: stored.project.id,
              title: "Example issue",
            },
          },
        }),
      });

      expect(response.status).toBe(200);

      const body = (await response.json()) as {
        result?: {
          isError?: boolean;
          content?: Array<{ type: string; text?: string }>;
        };
      };

      expect(body.result?.isError).toBe(true);

      const text = body.result?.content?.[0]?.text;
      expect(text).toBeDefined();
      expect(JSON.parse(text!)).toMatchObject({
        error: expectedCode,
      });
    } finally {
      createSpy.mockRestore();
    }
  });

  it("advertises the get_job tool with jobId validation", async () => {
    const headers = await authenticatedMcpHeaders();

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {},
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        tools?: Array<{
          name: string;
          description?: string;
          inputSchema?: {
            required?: string[];
            properties?: Record<string, unknown>;
          };
        }>;
      };
    };

    const tool = body.result?.tools?.find(({ name }) => name === "get_job");

    expect(tool).toBeDefined();
    expect(tool?.description).toContain("job");
    expect(tool?.inputSchema?.required).toEqual(["jobId"]);
    expect(tool?.inputSchema?.properties).toMatchObject({
      jobId: {
        type: "string",
        minLength: 1,
        maxLength: 128,
      },
    });
  });

  it.each([
    ["queued", { status: "queued" as const, lastError: null, completedAt: null }],
    ["running", { status: "running" as const, lastError: null, completedAt: null }],
    [
      "succeeded",
      {
        status: "succeeded" as const,
        lastError: null,
        completedAt: new Date("2026-03-01T12:00:00.000Z"),
      },
    ],
    [
      "failed",
      {
        status: "failed" as const,
        lastError: "Provider timed out",
        completedAt: new Date("2026-03-01T12:00:00.000Z"),
      },
    ],
  ])("returns a distinguishable %s job envelope", async (_label, jobState) => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const job = await insertPublicTranslationJob({
      organizationId: stored.organization.id,
      projectId: stored.project.id,
      ...jobState,
    });

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "get_job",
          arguments: {
            jobId: job.id,
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).not.toBe(true);

    const output = JSON.parse(body.result?.content?.[0]?.text ?? "") as {
      job: Record<string, unknown>;
    };

    expect(output.job).toEqual({
      id: job.id,
      projectId: stored.project.id,
      type: "string",
      kind: "translation",
      status: jobState.status,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
      completedAt: jobState.completedAt ? expect.any(String) : null,
      lastError: jobState.lastError,
      outputFiles: null,
      failedLocales: [],
      incompleteFiles: [],
      followUpJobId: null,
    });
    expect(output.job).not.toHaveProperty("inputPayload");
    expect(output.job).not.toHaveProperty("outcomePayload");
    expect(output.job).not.toHaveProperty("workflowRunId");
    expect(output.job).not.toHaveProperty("organizationId");
  });

  it("includes output file ids for a completed file job", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const job = await insertCompletedPublicFileJob({
      organizationId: stored.organization.id,
      projectId: stored.project.id,
      outputFiles: [
        {
          fileId: "file_output_fr",
          locale: "fr-FR",
          filename: "source.fr-FR.xliff",
        },
      ],
    });

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "get_job",
          arguments: {
            jobId: job.id,
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).not.toBe(true);

    const output = JSON.parse(body.result?.content?.[0]?.text ?? "") as {
      job: { status: string; outputFiles: unknown };
    };

    expect(output.job.status).toBe("succeeded");
    expect(output.job.outputFiles).toEqual([
      {
        fileId: "file_output_fr",
        locale: "fr-FR",
        filename: "source.fr-FR.xliff",
      },
    ]);
  });

  it.each(["missing", "cross-organization"])(
    "returns job_not_found for a %s job id",
    async (scenario) => {
      const stored = await fixture.createStoredProjectFixture();
      const headers = await authenticatedMcpHeaders(stored.identity);
      const other = await fixture.createStoredProjectFixture();
      const otherJob = await insertPublicTranslationJob({
        organizationId: other.organization.id,
        projectId: other.project.id,
        status: "queued",
      });

      const response = await app.request("http://localhost/mcp", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "get_job",
            arguments: {
              jobId: scenario === "missing" ? "job_does_not_exist" : otherJob.id,
            },
          },
        }),
      });

      expect(response.status).toBe(200);

      const body = (await response.json()) as {
        result?: {
          isError?: boolean;
          content?: Array<{ text?: string }>;
        };
      };

      expect(body.result?.isError).toBe(true);
      expect(JSON.parse(body.result?.content?.[0]?.text ?? "")).toEqual({
        error: "job_not_found",
        message: "Job not found",
      });
    },
  );

  it("advertises the get_project_status tool with a bounded input schema", async () => {
    const headers = await authenticatedMcpHeaders();

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {},
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        tools?: Array<{
          name: string;
          description?: string;
          inputSchema?: {
            required?: string[];
            properties?: Record<string, unknown>;
          };
        }>;
      };
    };

    const tool = body.result?.tools?.find(({ name }) => name === "get_project_status");

    expect(tool).toBeDefined();
    expect(tool?.description).toContain("locale coverage");
    expect(tool?.inputSchema?.required).toEqual(expect.arrayContaining(["projectId"]));
    expect(tool?.inputSchema?.properties).toMatchObject({
      projectId: expect.any(Object),
      sourcePath: {
        type: "string",
        minLength: 1,
        maxLength: 2048,
      },
    });
  });

  it("returns locale coverage for an accessible project", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "get_project_status",
          arguments: {
            projectId: stored.project.id,
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ type: string; text?: string }>;
      };
    };

    expect(body.result?.isError).toBeFalsy();
    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      projectId: stored.project.id,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      coverageSource: "native_overlay",
      locales: [
        {
          locale: "fr-FR",
          total: 0,
          translated: 0,
          untranslated: 0,
          needsReview: 0,
          approved: 0,
          hidden: 0,
        },
      ],
    });
  });

  it("returns project_not_found for an inaccessible project", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const outsider = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(outsider.identity);

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "get_project_status",
          arguments: {
            projectId: stored.project.id,
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ type: string; text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);
    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "project_not_found",
    });
  });

  it("advertises get_translation with bounded inputs", async () => {
    const headers = await authenticatedMcpHeaders();

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {},
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        tools?: Array<{
          name: string;
          description?: string;
          inputSchema?: {
            required?: string[];
            properties?: Record<string, unknown>;
          };
        }>;
      };
    };

    const tool = body.result?.tools?.find(({ name }) => name === "get_translation");

    expect(tool).toBeDefined();
    expect(tool?.description).toContain("translation");
    expect(tool?.inputSchema?.required).toEqual(
      expect.arrayContaining(["projectId", "translationKeyId", "targetLocale"]),
    );
    expect(tool?.inputSchema?.properties).toMatchObject({
      translationKeyId: {
        type: "string",
        format: "uuid",
      },
      targetLocale: {
        type: "string",
      },
    });
  });

  it("returns complete native translation detail", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    await db
      .update(schema.projects)
      .set({
        sourceLocale: "en-AU",
        targetLocales: ["fr-FR", "de-DE"],
      })
      .where(eq(schema.projects.id, stored.project.id));

    const sourceFile = await ensureRepositorySourceFile({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      sourcePath: "locales/home.json",
    });

    await upsertProjectTranslationKeysFromEntries({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [
        {
          key: "home.title",
          text: "Welcome",
          context: "Homepage heading",
          maxLength: 30,
        },
      ],
    });

    const [translationKey] = await db
      .select({
        id: schema.projectTranslationKeys.id,
      })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id))
      .limit(1);

    if (!translationKey) {
      throw new Error("expected translation key fixture");
    }

    await db.insert(schema.projectTranslations).values({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      translationKeyId: translationKey.id,
      targetLocale: "fr-FR",
      text: "Bienvenue",
      status: "needs_review",
    });

    const issueService = new IssueSheetService();

    const linkedIssue = await issueService.createIssue({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      actorUserId: auth.user.localUserId,
      body: {
        title: "Review homepage translation",
        issueType: "translation_mistake",
        translationKeyId: translationKey.id,
        targetLocale: "fr-FR",
        sourcePath: "locales/home.json",
      },
    });

    await issueService.createIssue({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      actorUserId: auth.user.localUserId,
      body: {
        title: "Review German homepage translation",
        issueType: "translation_mistake",
        translationKeyId: translationKey.id,
        targetLocale: "de-DE",
        sourcePath: "locales/home.json",
      },
    });

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "get_translation",
          arguments: {
            projectId: stored.project.id,
            translationKeyId: translationKey.id,
            targetLocale: "fr-FR",
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).not.toBe(true);

    const output = JSON.parse(body.result?.content?.[0]?.text ?? "{}");

    expect(output).toMatchObject({
      id: translationKey.id,
      key: "home.title",
      sourcePath: "locales/home.json",
      sourceText: "Welcome",
      sourceLocale: "en-AU",
      targetLocale: "fr-FR",
      targetText: "Bienvenue",
      status: "needs_review",
      context: "Homepage heading",
      maxLength: 30,
      linkedIssues: [
        {
          id: linkedIssue.id,
          identifier: linkedIssue.identifier,
        },
      ],
    });
  });

  it("returns translation_not_found for a missing translation key", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);

    await db
      .update(schema.projects)
      .set({ targetLocales: ["fr-FR"] })
      .where(eq(schema.projects.id, stored.project.id));

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "get_translation",
          arguments: {
            projectId: stored.project.id,
            translationKeyId: crypto.randomUUID(),
            targetLocale: "fr-FR",
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);
    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "translation_not_found",
    });
  });

  it("returns invalid_translation for placeholder and ICU failures without saving", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    await db
      .update(schema.projects)
      .set({
        sourceLocale: "en-AU",
        targetLocales: ["fr-FR"],
      })
      .where(eq(schema.projects.id, stored.project.id));

    const sourceFile = await ensureRepositorySourceFile({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      sourcePath: "locales/validation.json",
    });

    await upsertProjectTranslationKeysFromEntries({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [
        {
          key: "inbox.summary",
          text: "Hello {name}, you have {count, plural, one {# message} other {# messages}}.",
          context: null,
        },
      ],
    });

    const [translationKey] = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id))
      .limit(1);

    if (!translationKey) {
      throw new Error("expected translation key fixture");
    }

    const cases = [
      {
        targetText: "Vous avez {count, plural, one {# message} other {# messages}}.",
        expectedIssue: { kind: "missing-token", tokens: ["{name}"] },
      },
      {
        targetText: "Bonjour {name}, vous avez {count, plural, one {# message}",
        expectedIssue: { kind: "parse-error", parseTarget: "target" },
      },
    ];

    for (const testCase of cases) {
      const response = await mcpClient.mcp.$post(
        {},
        {
          headers: {
            ...headers,
            accept: "application/json, text/event-stream",
            "content-type": "application/json",
          },
          init: {
            body: JSON.stringify({
              jsonrpc: "2.0",
              id: 1,
              method: "tools/call",
              params: {
                name: "update_translation",
                arguments: {
                  projectId: stored.project.id,
                  translationKeyId: translationKey.id,
                  targetLocale: "fr-FR",
                  targetText: testCase.targetText,
                },
              },
            }),
          },
        },
      );

      expect(response.status).toBe(200);

      const body = (await response.json()) as {
        result?: {
          isError?: boolean;
          content?: Array<{ text?: string }>;
        };
      };

      expect(body.result?.isError).toBe(true);
      expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
        error: "invalid_translation",
        issues: expect.arrayContaining([expect.objectContaining(testCase.expectedIssue)]),
      });
    }

    const [saved] = await db
      .select({ id: schema.projectTranslations.id })
      .from(schema.projectTranslations)
      .where(eq(schema.projectTranslations.translationKeyId, translationKey.id))
      .limit(1);

    expect(saved).toBeUndefined();
  });

  it("returns translation_not_found for a translation key from another project", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const [secondProject] = await db
      .insert(schema.projects)
      .values({
        id: `project_${crypto.randomUUID()}`,
        identifier: uniqueTestProjectIdentifier(),
        organizationId: stored.organization.id,
        teamId: stored.project.teamId,
        createdByUserId: stored.user.id,
        name: "Second project",
        description: "",
        translationContext: "",
        sourceLocale: "en-AU",
        targetLocales: ["fr-FR"],
      })
      .returning();

    if (!secondProject) {
      throw new Error("expected second project fixture");
    }

    const sourceFile = await ensureRepositorySourceFile({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      sourcePath: "locales/home.json",
    });

    await upsertProjectTranslationKeysFromEntries({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [
        {
          key: "home.title",
          text: "Welcome",
          context: "Homepage heading",
          maxLength: 30,
        },
      ],
    });

    const [translationKey] = await db
      .select({
        id: schema.projectTranslationKeys.id,
      })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id))
      .limit(1);

    if (!translationKey) {
      throw new Error("expected translation key fixture");
    }

    await db.insert(schema.projectTranslations).values({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      translationKeyId: translationKey.id,
      targetLocale: "fr-FR",
      text: "Bienvenue",
      status: "needs_review",
    });

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "get_translation",
          arguments: {
            projectId: secondProject.id,
            translationKeyId: translationKey.id,
            targetLocale: "fr-FR",
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);

    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "translation_not_found",
    });
  });

  it("returns translation_not_found for a hidden translation key", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    await db
      .update(schema.projects)
      .set({
        sourceLocale: "en-AU",
        targetLocales: ["fr-FR"],
      })
      .where(eq(schema.projects.id, stored.project.id));

    const sourceFile = await ensureRepositorySourceFile({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      sourcePath: "locales/home.json",
    });

    await upsertProjectTranslationKeysFromEntries({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [
        {
          key: "home.title",
          text: "Welcome",
          context: "Homepage heading",
          maxLength: 30,
        },
      ],
    });

    const [translationKey] = await db
      .select({
        id: schema.projectTranslationKeys.id,
      })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id))
      .limit(1);

    if (!translationKey) {
      throw new Error("expected translation key fixture");
    }

    await setProjectTranslationKeysHidden({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      translationKeyIds: [translationKey.id],
      isHidden: true,
      actor: { actorKind: "system" },
    });

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "get_translation",
          arguments: {
            projectId: stored.project.id,
            translationKeyId: translationKey.id,
            targetLocale: "fr-FR",
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);

    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "translation_not_found",
    });
  });

  it("returns translation_not_found for an unsupported target locale", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    await db
      .update(schema.projects)
      .set({
        sourceLocale: "en-AU",
        targetLocales: ["fr-FR"],
      })
      .where(eq(schema.projects.id, stored.project.id));

    const sourceFile = await ensureRepositorySourceFile({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      sourcePath: "locales/home.json",
    });

    await upsertProjectTranslationKeysFromEntries({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [
        {
          key: "home.title",
          text: "Welcome",
          context: "Homepage heading",
          maxLength: 30,
        },
      ],
    });

    const [translationKey] = await db
      .select({
        id: schema.projectTranslationKeys.id,
      })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id))
      .limit(1);

    if (!translationKey) {
      throw new Error("expected translation key fixture");
    }

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "get_translation",
          arguments: {
            projectId: stored.project.id,
            translationKeyId: translationKey.id,
            targetLocale: "de-DE",
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);

    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "translation_not_found",
    });
  });

  it("returns provider_cat_unsupported for a provider-only CAT project", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "get_translation",
          arguments: {
            projectId: "ext:crowdin:42",
            translationKeyId: crypto.randomUUID(),
            targetLocale: "fr-FR",
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);

    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "provider_cat_unsupported",
    });
  });

  it("returns translation detail when the target is untranslated", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    await db
      .update(schema.projects)
      .set({
        sourceLocale: "en-AU",
        targetLocales: ["fr-FR"],
      })
      .where(eq(schema.projects.id, stored.project.id));

    const sourceFile = await ensureRepositorySourceFile({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      sourcePath: "locales/home.json",
    });

    await upsertProjectTranslationKeysFromEntries({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [
        {
          key: "home.subtitle",
          text: "Translate this text",
          context: "Homepage subtitle",
          maxLength: 50,
        },
      ],
    });

    const [translationKey] = await db
      .select({
        id: schema.projectTranslationKeys.id,
      })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id))
      .limit(1);

    if (!translationKey) {
      throw new Error("expected translation key fixture");
    }

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "get_translation",
          arguments: {
            projectId: stored.project.id,
            translationKeyId: translationKey.id,
            targetLocale: "fr-FR",
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).not.toBe(true);

    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      id: translationKey.id,
      key: "home.subtitle",
      sourcePath: "locales/home.json",
      sourceText: "Translate this text",
      sourceLocale: "en-AU",
      targetLocale: "fr-FR",
      targetText: null,
      status: null,
      context: "Homepage subtitle",
      maxLength: 50,
      linkedIssues: [],
    });
  });

  it("returns translation detail for an external TMS project with a native overlay", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    await db
      .update(schema.projects)
      .set({
        source: "external_tms",
        externalProviderKind: "crowdin",
        externalProjectId: "42",
        sourceLocale: "en-AU",
        targetLocales: ["fr-FR"],
      })
      .where(eq(schema.projects.id, stored.project.id));

    const sourceFile = await ensureRepositorySourceFile({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      sourcePath: "locales/home.json",
    });

    await upsertProjectTranslationKeysFromEntries({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [
        {
          key: "home.title",
          text: "Welcome",
          context: "Homepage heading",
          maxLength: 30,
        },
      ],
    });

    const [translationKey] = await db
      .select({
        id: schema.projectTranslationKeys.id,
      })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id))
      .limit(1);

    if (!translationKey) {
      throw new Error("expected translation key fixture");
    }

    await db.insert(schema.projectTranslations).values({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      translationKeyId: translationKey.id,
      targetLocale: "fr-FR",
      text: "Bienvenue",
      status: "needs_review",
    });

    const issueService = new IssueSheetService();

    const linkedIssue = await issueService.createIssue({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      actorUserId: auth.user.localUserId,
      body: {
        title: "Review homepage translation",
        issueType: "translation_mistake",
        translationKeyId: translationKey.id,
        targetLocale: "fr-FR",
        sourcePath: "locales/home.json",
      },
    });

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "get_translation",
          arguments: {
            projectId: stored.project.id,
            translationKeyId: translationKey.id,
            targetLocale: "fr-FR",
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).not.toBe(true);

    const output = JSON.parse(body.result?.content?.[0]?.text ?? "{}");

    expect(output).toMatchObject({
      id: translationKey.id,
      key: "home.title",
      sourcePath: "locales/home.json",
      sourceText: "Welcome",
      sourceLocale: "en-AU",
      targetLocale: "fr-FR",
      targetText: "Bienvenue",
      status: "needs_review",
      context: "Homepage heading",
      maxLength: 30,
      linkedIssues: [
        {
          id: linkedIssue.id,
          identifier: linkedIssue.identifier,
        },
      ],
    });
  });

  it("advertises update_translation with bounded inputs", async () => {
    const headers = await authenticatedMcpHeaders();

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/list",
            params: {},
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        tools?: Array<{
          name: string;
          description?: string;
          inputSchema?: {
            required?: string[];
            properties?: Record<string, unknown>;
          };
        }>;
      };
    };

    const tool = body.result?.tools?.find(({ name }) => name === "update_translation");

    expect(tool).toBeDefined();
    expect(tool?.description).toContain("translation");
    expect(tool?.inputSchema?.required).toEqual(
      expect.arrayContaining(["projectId", "translationKeyId", "targetLocale", "targetText"]),
    );
    expect(tool?.inputSchema?.required).not.toContain("approve");
    expect(tool?.inputSchema?.properties).toMatchObject({
      projectId: {
        type: "string",
        minLength: 1,
        maxLength: 128,
      },
      translationKeyId: {
        type: "string",
        format: "uuid",
      },
      targetLocale: {
        type: "string",
        minLength: 1,
        maxLength: 32,
      },
      targetText: {
        type: "string",
        maxLength: 100_000,
      },
      approve: {
        type: "boolean",
      },
    });
  });

  it("saves an updated translation as a draft", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    await db
      .update(schema.projects)
      .set({
        sourceLocale: "en-AU",
        targetLocales: ["fr-FR"],
      })
      .where(eq(schema.projects.id, stored.project.id));

    const sourceFile = await ensureRepositorySourceFile({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      sourcePath: "locales/home.json",
    });

    await upsertProjectTranslationKeysFromEntries({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [
        {
          key: "home.title",
          text: "Welcome",
          context: null,
        },
      ],
    });

    const [translationKey] = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id))
      .limit(1);

    if (!translationKey) {
      throw new Error("expected translation key fixture");
    }

    const trackSpy = vi.spyOn(serverAnalytics, "track").mockImplementation(() => {});
    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "update_translation",
          arguments: {
            projectId: stored.project.id,
            translationKeyId: translationKey.id,
            targetLocale: "fr-FR",
            targetText: "Bienvenue",
          },
        },
      }),
    });
    expect(response.status).toBe(200);
    expect(trackSpy).toHaveBeenCalledWith(
      PRODUCT_USAGE_ANALYTICS_EVENTS.contentEditorSegmentDraftSaved,
      {
        source: "native",
        status: "draft",
      },
    );
    trackSpy.mockRestore();

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).not.toBe(true);
    const output = JSON.parse(body.result?.content?.[0]?.text ?? "{}") as {
      updatedAt?: string;
    };

    expect(output).toMatchObject({
      id: translationKey.id,
      targetText: "Bienvenue",
      status: "draft",
      updatedAt: expect.any(String),
    });
    expect(Number.isNaN(Date.parse(output.updatedAt ?? ""))).toBe(false);

    const [saved] = await db
      .select({
        text: schema.projectTranslations.text,
        status: schema.projectTranslations.status,
        provenance: schema.projectTranslations.provenance,
        reviewedAt: schema.projectTranslations.reviewedAt,
        reviewedByUserId: schema.projectTranslations.reviewedByUserId,
        updatedAt: schema.projectTranslations.updatedAt,
      })
      .from(schema.projectTranslations)
      .where(
        and(
          eq(schema.projectTranslations.organizationId, auth.organization.localOrganizationId),
          eq(schema.projectTranslations.projectId, stored.project.id),
          eq(schema.projectTranslations.translationKeyId, translationKey.id),
          eq(schema.projectTranslations.targetLocale, "fr-FR"),
        ),
      )
      .limit(1);

    expect(saved).toMatchObject({
      text: "Bienvenue",
      status: "draft",
      provenance: "agent",
      reviewedAt: null,
      reviewedByUserId: null,
      updatedAt: expect.any(Date),
    });
  });

  it("returns forbidden when a read-only member updates a translation", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const memberIdentity = fixture.createWorkosIdentityForOrganization(
      stored.identity.organization,
      "member",
    );
    const headers = await authenticatedMcpHeaders(memberIdentity);
    const translationKeyId = crypto.randomUUID();

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "update_translation",
          arguments: {
            projectId: stored.project.id,
            translationKeyId,
            targetLocale: "fr-FR",
            targetText: "Bienvenue",
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);
    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "forbidden",
    });

    const [saved] = await db
      .select({ id: schema.projectTranslations.id })
      .from(schema.projectTranslations)
      .where(eq(schema.projectTranslations.translationKeyId, translationKeyId))
      .limit(1);

    expect(saved).toBeUndefined();
  });

  it("returns translation_locked without updating a locked translation", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const sourceFile = await ensureRepositorySourceFile({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      sourcePath: "locales/locked.json",
    });

    await upsertProjectTranslationKeysFromEntries({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [
        {
          key: "locked.title",
          text: "Locked title",
          context: null,
        },
      ],
    });

    const [translationKey] = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id))
      .limit(1);

    if (!translationKey) {
      throw new Error("expected translation key fixture");
    }

    await setCatSegmentLocks({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      targetLocale: "fr-FR",
      externalStringIds: [translationKey.id],
      isLocked: true,
      actorUserId: auth.user.localUserId,
    });

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "update_translation",
          arguments: {
            projectId: stored.project.id,
            translationKeyId: translationKey.id,
            targetLocale: "fr-FR",
            targetText: "Titre verrouille",
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);
    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "translation_locked",
    });

    const [saved] = await db
      .select({ id: schema.projectTranslations.id })
      .from(schema.projectTranslations)
      .where(
        and(
          eq(schema.projectTranslations.translationKeyId, translationKey.id),
          eq(schema.projectTranslations.targetLocale, "fr-FR"),
        ),
      )
      .limit(1);

    expect(saved).toBeUndefined();
  });

  it("returns translation_not_found for a missing translation key", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const translationKeyId = crypto.randomUUID();

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "update_translation",
          arguments: {
            projectId: stored.project.id,
            translationKeyId,
            targetLocale: "fr-FR",
            targetText: "Missing translation",
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);
    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "translation_not_found",
    });

    const [saved] = await db
      .select({ id: schema.projectTranslations.id })
      .from(schema.projectTranslations)
      .where(eq(schema.projectTranslations.translationKeyId, translationKeyId))
      .limit(1);

    expect(saved).toBeUndefined();
  });

  it("returns translation_not_found for a translation key from another project", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const [secondProject] = await db
      .insert(schema.projects)
      .values({
        id: `project_${crypto.randomUUID()}`,
        identifier: uniqueTestProjectIdentifier(),
        organizationId: auth.organization.localOrganizationId,
        teamId: stored.project.teamId,
        createdByUserId: auth.user.localUserId,
        name: "Second project",
        description: "",
        translationContext: "",
        sourceLocale: "en-AU",
        targetLocales: ["fr-FR"],
      })
      .returning({ id: schema.projects.id });

    if (!secondProject) {
      throw new Error("expected second project fixture");
    }

    const sourceFile = await ensureRepositorySourceFile({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      sourcePath: "locales/isolation.json",
    });

    await upsertProjectTranslationKeysFromEntries({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [
        {
          key: "isolation.title",
          text: "Project one title",
          context: null,
        },
      ],
    });

    const [translationKey] = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id))
      .limit(1);

    if (!translationKey) {
      throw new Error("expected translation key fixture");
    }

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "update_translation",
          arguments: {
            projectId: secondProject.id,
            translationKeyId: translationKey.id,
            targetLocale: "fr-FR",
            targetText: "Must not be saved",
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);
    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "translation_not_found",
    });

    const [saved] = await db
      .select({ id: schema.projectTranslations.id })
      .from(schema.projectTranslations)
      .where(eq(schema.projectTranslations.translationKeyId, translationKey.id))
      .limit(1);

    expect(saved).toBeUndefined();
  });

  it("advertises query_translation_memory with bounded inputs", async () => {
    const headers = await authenticatedMcpHeaders();

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/list",
            params: {},
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        tools?: Array<{
          name: string;
          description?: string;
          inputSchema?: {
            required?: string[];
            properties?: Record<string, unknown>;
          };
        }>;
      };
    };

    const tool = body.result?.tools?.find(({ name }) => name === "query_translation_memory");

    expect(tool).toBeDefined();
    expect(tool?.description).toContain("translation memory");

    expect(tool?.inputSchema?.required).toEqual(
      expect.arrayContaining(["sourceText", "sourceLocale", "targetLocale"]),
    );

    expect(tool?.inputSchema?.required).not.toEqual(
      expect.arrayContaining(["projectId", "memoryId", "limit"]),
    );

    expect(tool?.inputSchema?.properties).toMatchObject({
      sourceText: {
        type: "string",
        minLength: 1,
      },
      sourceLocale: {
        type: "string",
        minLength: 1,
        maxLength: 50,
      },
      targetLocale: {
        type: "string",
        minLength: 1,
        maxLength: 50,
      },
      projectId: {
        type: "string",
      },
      memoryId: {
        type: "string",
      },
      limit: {
        type: "integer",
        minimum: 1,
        maximum: 20,
        default: 10,
      },
    });
  });

  it("returns empty matches when translation memory has no matching entry", async () => {
    const headers = await authenticatedMcpHeaders();

    const result = await readMcpToolResult(
      await callMcpTool(headers, "query_translation_memory", {
        sourceText: "This sentence has never been translated",
        sourceLocale: "en-US",
        targetLocale: "vi-VN",
        limit: 10,
      }),
    );

    expect(result.isError).toBe(false);
    expect(result.output).toEqual({
      matches: [],
    });
  });

  it("returns memory_not_found for an inaccessible translation memory", async () => {
    const headers = await authenticatedMcpHeaders();

    const result = await readMcpToolResult(
      await callMcpTool(headers, "query_translation_memory", {
        sourceText: "Save changes",
        sourceLocale: "en-US",
        targetLocale: "vi-VN",
        memoryId: randomUUID(),
        limit: 10,
      }),
    );

    expect(result.isError).toBe(true);
    expect(result.output).toMatchObject({
      error: "memory_not_found",
    });
  });

  it("returns an exact translation memory match linked to the project", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const [memory] = await db
      .insert(schema.memories)
      .values({
        organizationId: auth.organization.localOrganizationId,
        createdByUserId: auth.user.localUserId,
        name: "Product translations",
        description: "Approved product translations",
        status: "active",
        source: "native",
      })
      .returning({ id: schema.memories.id });

    await db.insert(schema.projectMemories).values({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      memoryId: memory.id,
    });

    await db.insert(schema.memoryEntries).values({
      memoryId: memory.id,
      sourceLocale: "en-US",
      targetLocale: "vi-VN",
      sourceText: "Save changes",
      normalizedSourceText: normalizeTranslationMemorySourceText("Save changes"),
      targetText: "Lưu thay đổi",
      matchScore: 100,
      provenance: "manual",
      reviewStatus: "approved",
      createdByUserId: auth.user.localUserId,
    });

    const query = (sourceText: string) =>
      callMcpTool(headers, "query_translation_memory", {
        sourceText,
        sourceLocale: "en-US",
        targetLocale: "vi-VN",
        projectId: stored.project.id,
        limit: 10,
      }).then(readMcpToolResult);

    // Spacing is normalized, so this is the same unit.
    const result = await query("  Save   changes ");

    expect(result.isError).toBe(false);
    expect(result.output).toEqual({
      matches: [
        {
          memoryId: memory.id,
          sourceText: "Save changes",
          targetText: "Lưu thay đổi",
          locale: "vi-VN",
          similarity: 1,
        },
      ],
    });

    // Case is kept (HL-1157): a different case is a fuzzy match, not an exact one.
    const otherCase = await query("SAVE changes");

    expect(otherCase.isError).toBe(false);
    const otherCaseMatches = (otherCase.output as { matches: Array<{ similarity: number }> })
      .matches;
    expect(otherCaseMatches.every((match) => match.similarity < 1)).toBe(true);
  });

  it("does not return translation memories that are not linked to the project", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const [linkedMemory, unlinkedMemory] = await db
      .insert(schema.memories)
      .values([
        {
          organizationId: auth.organization.localOrganizationId,
          createdByUserId: auth.user.localUserId,
          name: "Linked memory",
          description: "",
          status: "active",
          source: "native",
        },
        {
          organizationId: auth.organization.localOrganizationId,
          createdByUserId: auth.user.localUserId,
          name: "Unlinked memory",
          description: "",
          status: "active",
          source: "native",
        },
      ])
      .returning({ id: schema.memories.id });

    await db.insert(schema.projectMemories).values({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      memoryId: linkedMemory.id,
    });

    const sourceText = "Delete workspace";
    const normalizedSourceText = normalizeTranslationMemorySourceText(sourceText);

    await db.insert(schema.memoryEntries).values([
      {
        memoryId: linkedMemory.id,
        sourceLocale: "en-US",
        targetLocale: "vi-VN",
        sourceText,
        normalizedSourceText,
        targetText: "Xóa không gian làm việc",
        matchScore: 100,
        provenance: "manual",
        reviewStatus: "approved",
        createdByUserId: auth.user.localUserId,
      },
      {
        memoryId: unlinkedMemory.id,
        sourceLocale: "en-US",
        targetLocale: "vi-VN",
        sourceText,
        normalizedSourceText,
        targetText: "Xóa workspace",
        matchScore: 100,
        provenance: "manual",
        reviewStatus: "approved",
        createdByUserId: auth.user.localUserId,
      },
    ]);

    const result = await readMcpToolResult(
      await callMcpTool(headers, "query_translation_memory", {
        sourceText,
        sourceLocale: "en-US",
        targetLocale: "vi-VN",
        projectId: stored.project.id,
        limit: 10,
      }),
    );

    expect(result.isError).toBe(false);
    expect(result.output).toEqual({
      matches: [
        {
          memoryId: linkedMemory.id,
          sourceText,
          targetText: "Xóa không gian làm việc",
          locale: "vi-VN",
          similarity: 1,
        },
      ],
    });
  });

  it("returns memory_not_found when the selected memory is not linked to the project", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const [memory] = await db
      .insert(schema.memories)
      .values({
        organizationId: auth.organization.localOrganizationId,
        createdByUserId: auth.user.localUserId,
        name: "Unlinked memory",
        description: "",
        status: "active",
        source: "native",
      })
      .returning({ id: schema.memories.id });

    const result = await readMcpToolResult(
      await callMcpTool(headers, "query_translation_memory", {
        sourceText: "Save changes",
        sourceLocale: "en-US",
        targetLocale: "vi-VN",
        projectId: stored.project.id,
        memoryId: memory.id,
        limit: 10,
      }),
    );

    expect(result.isError).toBe(true);
    expect(result.output).toMatchObject({
      error: "memory_not_found",
    });
  });

  it("returns project_not_found for an inaccessible project", async () => {
    const headers = await authenticatedMcpHeaders();

    const result = await readMcpToolResult(
      await callMcpTool(headers, "query_translation_memory", {
        sourceText: "Save changes",
        sourceLocale: "en-US",
        targetLocale: "vi-VN",
        projectId: `project_${randomUUID()}`,
        limit: 10,
      }),
    );

    expect(result.isError).toBe(true);
    expect(result.output).toMatchObject({
      error: "project_not_found",
    });
  });

  it("returns memory_not_found for a malformed memory ID", async () => {
    const headers = await authenticatedMcpHeaders();

    const result = await readMcpToolResult(
      await callMcpTool(headers, "query_translation_memory", {
        sourceText: "Save changes",
        sourceLocale: "en-US",
        targetLocale: "vi-VN",
        memoryId: "missing_memory",
        limit: 10,
      }),
    );

    expect(result.isError).toBe(true);
    expect(result.output).toMatchObject({
      error: "memory_not_found",
    });
  });

  it("returns a ranked fuzzy translation memory match", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const [memory] = await db
      .insert(schema.memories)
      .values({
        organizationId: auth.organization.localOrganizationId,
        createdByUserId: auth.user.localUserId,
        name: "Checkout translations",
        description: "",
        status: "active",
        source: "native",
      })
      .returning({ id: schema.memories.id });

    await db.insert(schema.projectMemories).values({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      memoryId: memory.id,
    });

    await db.insert(schema.memoryEntries).values({
      memoryId: memory.id,
      sourceLocale: "en-US",
      targetLocale: "vi-VN",
      sourceText: "Start checkout",
      normalizedSourceText: normalizeTranslationMemorySourceText("Start checkout"),
      targetText: "Bắt đầu thanh toán",
      matchScore: 100,
      provenance: "manual",
      reviewStatus: "approved",
      createdByUserId: auth.user.localUserId,
    });

    const result = await readMcpToolResult(
      await callMcpTool(headers, "query_translation_memory", {
        sourceText: "checkout",
        sourceLocale: "en-US",
        targetLocale: "vi-VN",
        projectId: stored.project.id,
        limit: 10,
      }),
    );

    expect(result.isError).toBe(false);

    expect(result.output).toMatchObject({
      matches: [
        {
          memoryId: memory.id,
          sourceText: "Start checkout",
          targetText: "Bắt đầu thanh toán",
          locale: "vi-VN",
          similarity: expect.any(Number),
        },
      ],
    });

    const matches = result.output.matches as Array<{
      similarity: number;
    }>;

    expect(matches[0]?.similarity).toBeGreaterThan(0);
    expect(matches[0]?.similarity).toBeLessThan(1);
  });

  it("returns only approved matches for the requested locale pair", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const memories = await db
      .insert(schema.memories)
      .values([
        {
          organizationId: auth.organization.localOrganizationId,
          createdByUserId: auth.user.localUserId,
          name: "Approved Vietnamese memory",
          description: "",
          status: "active",
          source: "native",
        },
        {
          organizationId: auth.organization.localOrganizationId,
          createdByUserId: auth.user.localUserId,
          name: "French memory",
          description: "",
          status: "active",
          source: "native",
        },
        {
          organizationId: auth.organization.localOrganizationId,
          createdByUserId: auth.user.localUserId,
          name: "Draft Vietnamese memory",
          description: "",
          status: "active",
          source: "native",
        },
      ])
      .returning({ id: schema.memories.id });

    const [approvedMemory, wrongLocaleMemory, draftMemory] = memories;

    await db.insert(schema.projectMemories).values(
      memories.map(({ id }) => ({
        organizationId: auth.organization.localOrganizationId,
        projectId: stored.project.id,
        memoryId: id,
      })),
    );

    const sourceText = "Invite members";
    const normalizedSourceText = normalizeTranslationMemorySourceText(sourceText);

    await db.insert(schema.memoryEntries).values([
      {
        memoryId: approvedMemory.id,
        sourceLocale: "en-US",
        targetLocale: "vi-VN",
        sourceText,
        normalizedSourceText,
        targetText: "Mời thành viên",
        matchScore: 100,
        provenance: "manual",
        reviewStatus: "approved",
        createdByUserId: auth.user.localUserId,
      },
      {
        memoryId: wrongLocaleMemory.id,
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        sourceText,
        normalizedSourceText,
        targetText: "Inviter des membres",
        matchScore: 100,
        provenance: "manual",
        reviewStatus: "approved",
        createdByUserId: auth.user.localUserId,
      },
      {
        memoryId: draftMemory.id,
        sourceLocale: "en-US",
        targetLocale: "vi-VN",
        sourceText,
        normalizedSourceText,
        targetText: "Mời các thành viên",
        matchScore: 100,
        provenance: "manual",
        reviewStatus: "draft",
        createdByUserId: auth.user.localUserId,
      },
    ]);

    const result = await readMcpToolResult(
      await callMcpTool(headers, "query_translation_memory", {
        sourceText,
        sourceLocale: "en-US",
        targetLocale: "vi-VN",
        projectId: stored.project.id,
        limit: 10,
      }),
    );

    expect(result.isError).toBe(false);
    expect(result.output).toEqual({
      matches: [
        {
          memoryId: approvedMemory.id,
          sourceText,
          targetText: "Mời thành viên",
          locale: "vi-VN",
          similarity: 1,
        },
      ],
    });
  });

  async function createAttachedMemoryEntry(input: {
    organizationId: string;
    userId: string;
    projectId: string;
    memoryName: string;
    sourceText: string;
    targetText: string;
    sourceLocale?: string;
    targetLocale?: string;
    reviewStatus?: string;
  }) {
    const [memory] = await db
      .insert(schema.memories)
      .values({
        organizationId: input.organizationId,
        createdByUserId: input.userId,
        name: input.memoryName,
        description: "",
        status: "active",
        source: "native",
      })
      .returning({ id: schema.memories.id });

    await db.insert(schema.projectMemories).values({
      organizationId: input.organizationId,
      projectId: input.projectId,
      memoryId: memory.id,
    });

    const [entry] = await db
      .insert(schema.memoryEntries)
      .values({
        memoryId: memory.id,
        sourceLocale: input.sourceLocale ?? "en-US",
        targetLocale: input.targetLocale ?? "vi-VN",
        sourceText: input.sourceText,
        normalizedSourceText: normalizeTranslationMemorySourceText(input.sourceText),
        targetText: input.targetText,
        matchScore: 100,
        provenance: "manual",
        reviewStatus: input.reviewStatus ?? "approved",
        createdByUserId: input.userId,
      })
      .returning({ id: schema.memoryEntries.id });

    return {
      memoryId: memory.id,
      entryId: entry.id,
    };
  }

  it("limits the number of translation memory matches", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const sourceText = "Save changes";

    for (const index of [1, 2, 3]) {
      await createAttachedMemoryEntry({
        organizationId: auth.organization.localOrganizationId,
        userId: auth.user.localUserId,
        projectId: stored.project.id,
        memoryName: `Product translations ${index}`,
        sourceText,
        targetText: `Lưu thay đổi ${index}`,
      });
    }

    const result = await readMcpToolResult(
      await callMcpTool(headers, "query_translation_memory", {
        sourceText,
        sourceLocale: "en-US",
        targetLocale: "vi-VN",
        projectId: stored.project.id,
        limit: 2,
      }),
    );

    expect(result.isError).toBe(false);

    const matches = result.output.matches as Array<{
      targetText: string;
    }>;

    expect(matches).toHaveLength(2);

    for (const match of matches) {
      expect(["Lưu thay đổi 1", "Lưu thay đổi 2", "Lưu thay đổi 3"]).toContain(match.targetText);
    }
  });

  it("truncates long translation memory segments", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const sourceText = `${"a".repeat(3_998)}𐐷${"c".repeat(500)}`;
    const targetText = "b".repeat(4_500);

    const { memoryId } = await createAttachedMemoryEntry({
      organizationId: auth.organization.localOrganizationId,
      userId: auth.user.localUserId,
      projectId: stored.project.id,
      memoryName: "Long segment translations",
      sourceText,
      targetText,
    });

    const result = await readMcpToolResult(
      await callMcpTool(headers, "query_translation_memory", {
        sourceText,
        sourceLocale: "en-US",
        targetLocale: "vi-VN",
        projectId: stored.project.id,
        limit: 10,
      }),
    );

    expect(result.isError).toBe(false);

    const matches = result.output.matches as Array<{
      memoryId: string;
      sourceText: string;
      targetText: string;
      locale: string;
      similarity: number;
    }>;

    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      memoryId,
      locale: "vi-VN",
      similarity: 1,
    });

    expect(Array.from(matches[0]?.sourceText ?? "")).toHaveLength(4_000);
    expect(matches[0]?.sourceText.endsWith("𐐷…")).toBe(true);
    expect(matches[0]?.sourceText).not.toContain("�");

    expect(matches[0]?.targetText).toHaveLength(4_000);
    expect(matches[0]?.targetText.endsWith("…")).toBe(true);
  });

  it("returns memory_not_found for another organization's translation memory", async () => {
    const accessible = await fixture.createStoredProjectFixture();
    const inaccessible = await fixture.createStoredProjectFixture();

    const headers = await authenticatedMcpHeaders(accessible.identity);

    const [foreignMemory] = await db
      .insert(schema.memories)
      .values({
        organizationId: inaccessible.organization.id,
        createdByUserId: inaccessible.user.id,
        name: "Foreign translation memory",
        description: "",
        status: "active",
        source: "native",
      })
      .returning({ id: schema.memories.id });

    if (!foreignMemory) {
      throw new Error("expected foreign memory fixture");
    }

    const result = await readMcpToolResult(
      await callMcpTool(headers, "query_translation_memory", {
        sourceText: "Save changes",
        sourceLocale: "en-US",
        targetLocale: "vi-VN",
        memoryId: foreignMemory.id,
        limit: 10,
      }),
    );

    expect(result.isError).toBe(true);
    expect(result.output).toMatchObject({
      error: "memory_not_found",
    });
  });

  it("returns stored entries from a synced external translation memory", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const [memory] = await db
      .insert(schema.memories)
      .values({
        organizationId: auth.organization.localOrganizationId,
        createdByUserId: auth.user.localUserId,
        name: "Synced Crowdin memory",
        description: "",
        status: "active",
        source: "external_tms",
        externalProviderKind: "crowdin",
        externalProjectId: "crowdin-project-1",
        externalMemoryId: "crowdin-memory-1",
        capabilityMode: "synced_import",
        syncState: "synced",
        localeCoverage: ["en-US", "vi-VN"],
      })
      .returning({ id: schema.memories.id });

    if (!memory) {
      throw new Error("expected synced memory fixture");
    }

    await db.insert(schema.projectMemories).values({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      memoryId: memory.id,
    });

    await db.insert(schema.memoryEntries).values({
      memoryId: memory.id,
      sourceLocale: "en-US",
      targetLocale: "vi-VN",
      sourceText: "Publish changes",
      normalizedSourceText: normalizeTranslationMemorySourceText("Publish changes"),
      targetText: "Xuất bản thay đổi",
      matchScore: 100,
      provenance: "crowdin_sync",
      reviewStatus: "approved",
      createdByUserId: auth.user.localUserId,
    });

    const result = await readMcpToolResult(
      await callMcpTool(headers, "query_translation_memory", {
        sourceText: "Publish changes",
        sourceLocale: "en-US",
        targetLocale: "vi-VN",
        projectId: stored.project.id,
        memoryId: memory.id,
        limit: 10,
      }),
    );

    expect(result.isError).toBe(false);
    expect(result.output).toEqual({
      matches: [
        {
          memoryId: memory.id,
          sourceText: "Publish changes",
          targetText: "Xuất bản thay đổi",
          locale: "vi-VN",
          similarity: 1,
        },
      ],
    });
  });

  it("returns provider_cat_unsupported for a provider-only translation update", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const translationKeyId = crypto.randomUUID();

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "update_translation",
          arguments: {
            projectId: "ext:crowdin:42",
            translationKeyId,
            targetLocale: "fr-FR",
            targetText: "Bienvenue",
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);
    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "provider_cat_unsupported",
    });

    const [saved] = await db
      .select({ id: schema.projectTranslations.id })
      .from(schema.projectTranslations)
      .where(eq(schema.projectTranslations.translationKeyId, translationKeyId))
      .limit(1);

    expect(saved).toBeUndefined();
  });

  it("saves and approves a translation as the MCP-authenticated user", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const sourceFile = await ensureRepositorySourceFile({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      sourcePath: "locales/approved.json",
    });

    await upsertProjectTranslationKeysFromEntries({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [
        {
          key: "approved.title",
          text: "Approved title",
          context: null,
        },
      ],
    });

    const [translationKey] = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id))
      .limit(1);

    if (!translationKey) {
      throw new Error("expected translation key fixture");
    }

    const trackSpy = vi.spyOn(serverAnalytics, "track").mockImplementation(() => {});
    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "update_translation",
          arguments: {
            projectId: stored.project.id,
            translationKeyId: translationKey.id,
            targetLocale: "fr-FR",
            targetText: "Titre approuve",
            approve: true,
          },
        },
      }),
    });
    expect(response.status).toBe(200);
    expect(trackSpy).toHaveBeenCalledWith(
      PRODUCT_USAGE_ANALYTICS_EVENTS.contentEditorSegmentApproved,
      {
        source: "native",
        status: "approved",
      },
    );
    trackSpy.mockRestore();

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).not.toBe(true);
    const output = JSON.parse(body.result?.content?.[0]?.text ?? "{}") as {
      updatedAt?: string;
    };

    expect(output).toMatchObject({
      id: translationKey.id,
      targetText: "Titre approuve",
      status: "approved",
      updatedAt: expect.any(String),
    });
    expect(Number.isNaN(Date.parse(output.updatedAt ?? ""))).toBe(false);

    const [saved] = await db
      .select({
        text: schema.projectTranslations.text,
        status: schema.projectTranslations.status,
        provenance: schema.projectTranslations.provenance,
        reviewedAt: schema.projectTranslations.reviewedAt,
        reviewedByUserId: schema.projectTranslations.reviewedByUserId,
        updatedAt: schema.projectTranslations.updatedAt,
      })
      .from(schema.projectTranslations)
      .where(
        and(
          eq(schema.projectTranslations.organizationId, auth.organization.localOrganizationId),
          eq(schema.projectTranslations.projectId, stored.project.id),
          eq(schema.projectTranslations.translationKeyId, translationKey.id),
          eq(schema.projectTranslations.targetLocale, "fr-FR"),
        ),
      )
      .limit(1);

    expect(saved).toMatchObject({
      text: "Titre approuve",
      status: "approved",
      provenance: "agent",
      reviewedAt: expect.any(Date),
      reviewedByUserId: auth.user.localUserId,
      updatedAt: expect.any(Date),
    });
  });

  it("returns forbidden when a translator attempts to approve a translation", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const translatorIdentity = fixture.createWorkosIdentityForOrganization(
      stored.identity.organization,
      "translator",
    );
    await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const sourceFile = await ensureRepositorySourceFile({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      sourcePath: "locales/approved.json",
    });

    await upsertProjectTranslationKeysFromEntries({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [
        {
          key: "approved.title",
          text: "Approved title",
          context: null,
        },
      ],
    });

    const [translationKey] = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id))
      .limit(1);

    if (!translationKey) {
      throw new Error("expected translation key fixture");
    }

    const headers = await authenticatedMcpHeaders(translatorIdentity);

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "update_translation",
          arguments: {
            projectId: stored.project.id,
            translationKeyId: translationKey.id,
            targetLocale: "fr-FR",
            targetText: "Titre approuve",
            approve: true,
          },
        },
      }),
    });
    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);

    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "forbidden",
    });

    const [saved] = await db
      .select({ id: schema.projectTranslations.id })
      .from(schema.projectTranslations)
      .where(
        and(
          eq(schema.projectTranslations.organizationId, auth.organization.localOrganizationId),
          eq(schema.projectTranslations.projectId, stored.project.id),
          eq(schema.projectTranslations.translationKeyId, translationKey.id),
          eq(schema.projectTranslations.targetLocale, "fr-FR"),
        ),
      )
      .limit(1);

    expect(saved).toBeUndefined();
  });

  it("rejects blank text when approving a translation", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    await db
      .update(schema.projects)
      .set({
        sourceLocale: "en-AU",
        targetLocales: ["fr-FR"],
      })
      .where(eq(schema.projects.id, stored.project.id));

    const sourceFile = await ensureRepositorySourceFile({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      sourcePath: "locales/blank-approval.json",
    });

    await upsertProjectTranslationKeysFromEntries({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [
        {
          key: "blank.title",
          text: "Title",
          context: null,
        },
      ],
    });

    const [translationKey] = await db
      .select({
        id: schema.projectTranslationKeys.id,
      })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id))
      .limit(1);

    if (!translationKey) {
      throw new Error("expected translation key fixture");
    }

    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "update_translation",
          arguments: {
            projectId: stored.project.id,
            translationKeyId: translationKey.id,
            targetLocale: "fr-FR",
            targetText: "   ",
            approve: true,
          },
        },
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);

    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "invalid_translation",
      issues: expect.arrayContaining([
        expect.objectContaining({
          kind: "empty-target",
        }),
      ]),
    });

    const [saved] = await db
      .select({
        id: schema.projectTranslations.id,
      })
      .from(schema.projectTranslations)
      .where(
        and(
          eq(schema.projectTranslations.organizationId, auth.organization.localOrganizationId),
          eq(schema.projectTranslations.projectId, stored.project.id),
          eq(schema.projectTranslations.translationKeyId, translationKey.id),
          eq(schema.projectTranslations.targetLocale, "fr-FR"),
        ),
      )
      .limit(1);

    expect(saved).toBeUndefined();
  });

  it("advertises upload_sources with bounded file inputs", async () => {
    const headers = await authenticatedMcpHeaders();

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/list",
            params: {},
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        tools?: Array<{
          name: string;
          description?: string;
          inputSchema?: {
            required?: string[];
            properties?: Record<string, unknown>;
          };
        }>;
      };
    };

    const tool = body.result?.tools?.find(({ name }) => name === "upload_sources");

    expect(tool).toBeDefined();
    expect(tool?.description).toContain("source file");

    expect(tool?.inputSchema?.required).toEqual(
      expect.arrayContaining(["projectId", "sourcePath"]),
    );

    // content/contentBase64 cannot both be globally required because
    // the tool accepts exactly one of them.
    expect(tool?.inputSchema?.required).not.toContain("content");
    expect(tool?.inputSchema?.required).not.toContain("contentBase64");

    expect(tool?.inputSchema?.properties).toMatchObject({
      projectId: {
        type: "string",
      },
      sourcePath: {
        type: "string",
        minLength: 1,
        maxLength: 2048,
      },
      content: {
        type: "string",
      },
      contentBase64: {
        type: "string",
      },
      sourceLocale: {
        type: "string",
        minLength: 1,
        maxLength: 32,
      },
      format: {
        type: "string",
        minLength: 1,
        maxLength: 64,
      },
      branch: {
        type: "string",
        minLength: 1,
        maxLength: 256,
      },
      sourceHash: {
        type: "string",
        minLength: 1,
        maxLength: 256,
      },
      commitSha: {
        type: "string",
        minLength: 1,
        maxLength: 256,
      },
      workflowRunId: {
        type: "string",
        minLength: 1,
        maxLength: 256,
      },
    });
  });

  it.each([
    {
      label: "neither content field",
      arguments: {},
    },
    {
      label: "both content fields",
      arguments: {
        content: '{"hello":"Hello"}',
        contentBase64: Buffer.from('{"hello":"Hello"}').toString("base64"),
      },
    },
  ])("returns invalid_file_payload for $label", async ({ arguments: contentArguments }) => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "upload_sources",
              arguments: {
                projectId: stored.project.id,
                sourcePath: "locales/en.json",
                ...contentArguments,
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);

    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "invalid_file_payload",
    });
  });

  it.each(["translator", "reviewer"] as const)(
    "refuses a source upload from a %s",
    async (role) => {
      const stored = await fixture.createStoredProjectFixture();
      const member = fixture.createWorkosIdentityForOrganization(
        stored.identity.organization,
        role,
      );
      const headers = await authenticatedMcpHeaders(member);

      const response = await app.request("http://localhost/mcp", {
        method: "POST",
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "upload_sources",
            arguments: {
              projectId: stored.project.id,
              sourcePath: "locales/refused.json",
              content: '{"hello":"Hello"}',
            },
          },
        }),
      });

      const body = (await response.json()) as {
        result?: { isError?: boolean; content?: Array<{ text?: string }> };
      };
      expect(body.result?.isError).toBe(true);
      expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toEqual({
        error: "forbidden",
        message: "Insufficient permissions to upload source files",
      });
      expect(
        await db.$count(
          schema.repositorySourceFiles,
          eq(schema.repositorySourceFiles.projectId, stored.project.id),
        ),
      ).toBe(0);
    },
  );

  it("returns unsupported_file for unsupported source extensions", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "upload_sources",
              arguments: {
                projectId: stored.project.id,
                sourcePath: "binaries/payload.exe",
                contentBase64: Buffer.from("MZ").toString("base64"),
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);
    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "unsupported_file",
    });
  });

  it("uploads a UTF-8 source file to a native project", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "upload_sources",
              arguments: {
                projectId: stored.project.id,
                sourcePath: "locales/en.json",
                content: JSON.stringify({
                  greeting: "Hello",
                }),
                sourceLocale: "en-AU",
                branch: "main",
                commitSha: "abc123",
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).not.toBe(true);

    const output = JSON.parse(body.result?.content?.[0]?.text ?? "{}");

    expect(output).toMatchObject({
      file: {
        id: expect.any(String),
        sourceFileVersionId: expect.any(String),
        filename: "en.json",
        contentType: "application/json",
        byteSize: expect.any(Number),
        sha256: expect.any(String),
        destination: "native",
      },
    });

    const [storedFile] = await db
      .select({
        id: schema.storedFiles.id,
        projectId: schema.storedFiles.projectId,
        filename: schema.storedFiles.filename,
        contentType: schema.storedFiles.contentType,
        createdByUserId: schema.storedFiles.createdByUserId,
      })
      .from(schema.storedFiles)
      .where(eq(schema.storedFiles.id, output.file.id))
      .limit(1);

    expect(storedFile).toMatchObject({
      projectId: stored.project.id,
      filename: "en.json",
      contentType: "application/json",
      createdByUserId: auth.user.localUserId,
    });

    const [sourceVersion] = await db
      .select({
        id: schema.repositorySourceFileVersions.id,
        sourcePath: schema.repositorySourceFileVersions.sourcePath,
        commitSha: schema.repositorySourceFileVersions.commitSha,
        uploadSurface: schema.repositorySourceFileVersions.uploadSurface,
        ingestState: schema.repositorySourceFileVersions.ingestState,
      })
      .from(schema.repositorySourceFileVersions)
      .where(eq(schema.repositorySourceFileVersions.id, output.file.sourceFileVersionId))
      .limit(1);

    expect(sourceVersion).toMatchObject({
      id: output.file.sourceFileVersionId,
      sourcePath: "locales/en.json",
      commitSha: "abc123",
      uploadSurface: "mcp",
      ingestState: "pending",
    });
  });

  it("uploads base64 source content to a native project", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const fileContent = Buffer.from('{"greeting":"Hello"}');

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "upload_sources",
              arguments: {
                projectId: stored.project.id,
                sourcePath: "locales/base64.json",
                contentBase64: fileContent.toString("base64"),
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).not.toBe(true);

    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      file: {
        filename: "base64.json",
        contentType: "application/json",
        byteSize: fileContent.byteLength,
        sha256: createHash("sha256").update(fileContent).digest("hex"),
        destination: "native",
      },
    });
  });

  it("returns forbidden when a read-only member uploads a source file", async () => {
    const stored = await fixture.createStoredProjectFixture();

    const memberIdentity = fixture.createWorkosIdentityForOrganization(
      stored.identity.organization,
      "member",
    );

    const headers = await authenticatedMcpHeaders(memberIdentity);

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "upload_sources",
              arguments: {
                projectId: stored.project.id,
                sourcePath: "locales/forbidden.json",
                content: '{"hello":"Hello"}',
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);

    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "forbidden",
    });

    const [saved] = await db
      .select({ id: schema.storedFiles.id })
      .from(schema.storedFiles)
      .where(eq(schema.storedFiles.projectId, stored.project.id))
      .limit(1);

    expect(saved).toBeUndefined();
  });

  it("returns project_not_found for a project from another organization", async () => {
    const accessible = await fixture.createStoredProjectFixture();
    const inaccessible = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(accessible.identity);

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "upload_sources",
              arguments: {
                projectId: inaccessible.project.id,
                sourcePath: "locales/isolation.json",
                content: '{"hello":"Hello"}',
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);

    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "project_not_found",
    });

    const [saved] = await db
      .select({ id: schema.storedFiles.id })
      .from(schema.storedFiles)
      .where(eq(schema.storedFiles.projectId, inaccessible.project.id))
      .limit(1);

    expect(saved).toBeUndefined();
  });

  it("rejects oversized source content before storage", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "upload_sources",
              arguments: {
                projectId: stored.project.id,
                sourcePath: "locales/oversized.json",
                content: "x".repeat(maxPublicUploadBytes + 1),
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);

    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "invalid_file_payload",
    });

    const [saved] = await db
      .select({ id: schema.storedFiles.id })
      .from(schema.storedFiles)
      .where(
        and(
          eq(schema.storedFiles.projectId, stored.project.id),
          eq(schema.storedFiles.filename, "oversized.json"),
        ),
      )
      .limit(1);

    expect(saved).toBeUndefined();
  }, 15_000);

  it("returns invalid_file_payload for malformed base64 content", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "upload_sources",
              arguments: {
                projectId: stored.project.id,
                sourcePath: "locales/invalid-base64.json",
                contentBase64: "this-is-not-valid-base64!",
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);

    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "invalid_file_payload",
    });

    const [saved] = await db
      .select({ id: schema.storedFiles.id })
      .from(schema.storedFiles)
      .where(
        and(
          eq(schema.storedFiles.projectId, stored.project.id),
          eq(schema.storedFiles.filename, "invalid-base64.json"),
        ),
      )
      .limit(1);

    expect(saved).toBeUndefined();
  });

  it("returns protected_branch when uploading onto a protected native branch", async () => {
    const stored = await fixture.createStoredProjectFixture();
    await projectBranchService.ensureDefaultBranch({
      organizationId: stored.project.organizationId,
      projectId: stored.project.id,
      createdByUserId: stored.project.createdByUserId,
    });
    const protectedResult = await projectBranchService.update({
      projectId: stored.project.id,
      name: "main",
      isProtected: true,
    });
    expect(protectedResult.ok).toBe(true);

    const headers = await authenticatedMcpHeaders(stored.identity);
    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "upload_sources",
              arguments: {
                projectId: stored.project.id,
                sourcePath: "locales/protected.json",
                content: '{"hello":"Hello"}',
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };
    expect(body.result?.isError).toBe(true);
    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "protected_branch",
      message: "This branch is protected",
    });

    const [saved] = await db
      .select({ id: schema.storedFiles.id })
      .from(schema.storedFiles)
      .where(
        and(
          eq(schema.storedFiles.projectId, stored.project.id),
          eq(schema.storedFiles.filename, "protected.json"),
        ),
      )
      .limit(1);
    expect(saved).toBeUndefined();
  });

  it("returns branch_not_found when uploading onto a missing native branch", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "upload_sources",
              arguments: {
                projectId: stored.project.id,
                sourcePath: "locales/missing-branch.json",
                branch: "missing",
                content: '{"hello":"Hello"}',
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };
    expect(body.result?.isError).toBe(true);
    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "branch_not_found",
      message: "Branch not found",
    });

    const [saved] = await db
      .select({ id: schema.storedFiles.id })
      .from(schema.storedFiles)
      .where(
        and(
          eq(schema.storedFiles.projectId, stored.project.id),
          eq(schema.storedFiles.filename, "missing-branch.json"),
        ),
      )
      .limit(1);
    expect(saved).toBeUndefined();
  });

  it("advertises download_translations with bounded file inputs", async () => {
    const headers = await authenticatedMcpHeaders();

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/list",
            params: {},
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        tools?: Array<{
          name: string;
          description?: string;
          inputSchema?: {
            required?: string[];
            properties?: Record<string, unknown>;
          };
        }>;
      };
    };

    const tool = body.result?.tools?.find(({ name }) => name === "download_translations");

    expect(tool).toBeDefined();
    expect(tool?.description).toContain("translation");

    expect(tool?.inputSchema?.required).toEqual(
      expect.arrayContaining(["projectId", "sourcePath", "locale"]),
    );

    expect(tool?.inputSchema?.properties).toMatchObject({
      projectId: {
        type: "string",
      },
      sourcePath: {
        type: "string",
        minLength: 1,
        maxLength: 2048,
      },
      locale: {
        type: "string",
        minLength: 1,
        maxLength: 32,
      },
    });
  });

  it("downloads a translation file as the app writes it, in the source structure", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const sourcePath = "locales/en.json";

    const sourceFile = await ensureRepositorySourceFile({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      sourcePath,
    });

    await upsertProjectTranslationKeysFromEntries({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [
        {
          key: "greeting",
          text: "Hello",
          context: null,
        },
        {
          key: "farewell",
          text: "Goodbye",
          context: null,
        },
      ],
    });

    const [greetingKey] = await db
      .select({
        id: schema.projectTranslationKeys.id,
      })
      .from(schema.projectTranslationKeys)
      .where(
        and(
          eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id),
          eq(schema.projectTranslationKeys.key, "greeting"),
        ),
      )
      .limit(1);

    if (!greetingKey) {
      throw new Error("expected greeting translation key fixture");
    }

    await db.insert(schema.projectTranslations).values({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      translationKeyId: greetingKey.id,
      targetLocale: "fr-FR",
      text: "Bonjour",
      status: "approved",
      provenance: "import",
    });
    const written = {
      greeting: { defaultMessage: "Bonjour" },
      farewell: { defaultMessage: "Goodbye" },
    };
    loadSourceFormatDownloadMock.mockResolvedValue({
      kind: "file",
      content: new TextEncoder().encode(JSON.stringify(written)),
      contentType: "application/json; charset=utf-8",
      translatedKeyCount: 1,
    });

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "download_translations",
              arguments: {
                projectId: stored.project.id,
                sourcePath,
                locale: "fr-FR",
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).not.toBe(true);

    const output = JSON.parse(body.result?.content?.[0]?.text ?? "{}") as {
      filename?: string;
      contentType?: string;
      locale?: string;
      sourcePath?: string;
      content?: string;
    };

    expect(output).toMatchObject({
      filename: "en-fr-FR.json",
      contentType: "application/json; charset=utf-8",
      locale: "fr-FR",
      sourcePath,
    });

    expect(JSON.parse(output.content ?? "{}")).toEqual(written);
  });

  it("returns project_not_found for a cross-organization download", async () => {
    const accessible = await fixture.createStoredProjectFixture();
    const inaccessible = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(accessible.identity);

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "download_translations",
              arguments: {
                projectId: inaccessible.project.id,
                sourcePath: "locales/en.json",
                locale: "fr-FR",
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);

    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "project_not_found",
    });
  });

  it("returns project_not_found when downloading from a missing project", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "download_translations",
              arguments: {
                projectId: randomUUID(),
                sourcePath: "locales/en.json",
                locale: "fr-FR",
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);

    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "project_not_found",
    });
  });

  it("returns source_file_not_found for an unknown source path", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "download_translations",
              arguments: {
                projectId: stored.project.id,
                sourcePath: "locales/missing.json",
                locale: "fr-FR",
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);

    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "source_file_not_found",
    });
  });

  it("returns translations_not_found when the source file has no translation keys", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const sourcePath = "locales/empty.json";

    await ensureRepositorySourceFile({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      sourcePath,
    });

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "download_translations",
              arguments: {
                projectId: stored.project.id,
                sourcePath,
                locale: "fr-FR",
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);

    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "translations_not_found",
    });
  });

  it("rejects download_translations when locale is missing", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "download_translations",
              arguments: {
                projectId: stored.project.id,
                sourcePath: "locales/en.json",
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);
    expect(body.result?.content?.[0]?.text).toContain("locale");
  });

  it("advertises run_workflow with bounded string and file job inputs", async () => {
    const headers = await authenticatedMcpHeaders();

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/list",
            params: {},
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        tools?: Array<{
          name: string;
          description?: string;
          inputSchema?: {
            required?: string[];
            properties?: Record<string, unknown>;
          };
        }>;
      };
    };

    const tool = body.result?.tools?.find(({ name }) => name === "run_workflow");

    expect(tool).toBeDefined();
    expect(tool?.description).toContain("translation job");
    expect(tool?.inputSchema?.required).toEqual(
      expect.arrayContaining(["type", "projectId", "sourceLocale", "targetLocales"]),
    );
    expect(tool?.inputSchema?.properties).toMatchObject({
      type: {
        type: "string",
        enum: ["string", "file"],
      },
      projectId: {
        type: "string",
      },
      sourceText: {
        type: "string",
        minLength: 1,
        maxLength: 100_000,
      },
      sourceFileId: {
        type: "string",
        minLength: 1,
        maxLength: 128,
      },
      sourcePath: {
        type: "string",
        minLength: 1,
        maxLength: 2048,
      },
      fileFormat: {
        type: "string",
      },
      sourceLocale: {
        type: "string",
        minLength: 1,
        maxLength: 32,
      },
      targetLocales: {
        type: "array",
        minItems: 1,
        maxItems: 40,
        items: {
          type: "string",
          minLength: 1,
          maxLength: 32,
        },
      },
      context: {
        type: "string",
        maxLength: 20_000,
      },
      maxLength: {
        type: "integer",
        exclusiveMinimum: 0,
        maximum: 100_000,
      },
      idempotencyKey: {
        type: "string",
      },
    });
  });

  it("returns forbidden when a read-only member runs a workflow", async () => {
    const stored = await fixture.createStoredProjectFixture();

    const memberIdentity = fixture.createWorkosIdentityForOrganization(
      stored.identity.organization,
      "member",
    );

    const headers = await authenticatedMcpHeaders(memberIdentity);

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "run_workflow",
              arguments: {
                type: "string",
                projectId: stored.project.id,
                sourceText: "Welcome",
                sourceLocale: "en-US",
                targetLocales: ["fr-FR"],
                idempotencyKey: "mcp-forbidden-string-job",
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);
    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "forbidden",
    });

    const [createdJob] = await db
      .select({
        id: schema.jobs.id,
      })
      .from(schema.jobs)
      .where(eq(schema.jobs.projectId, stored.project.id))
      .limit(1);

    expect(createdJob).toBeUndefined();
  });

  it("returns project_not_found when run_workflow targets another organization", async () => {
    const accessible = await fixture.createStoredProjectFixture();
    const inaccessible = await fixture.createStoredProjectFixture();

    const headers = await authenticatedMcpHeaders(accessible.identity);

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "run_workflow",
              arguments: {
                type: "string",
                projectId: inaccessible.project.id,
                sourceText: "Welcome",
                sourceLocale: "en-US",
                targetLocales: ["fr-FR"],
                idempotencyKey: "mcp-cross-org-string-job",
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);
    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "project_not_found",
    });

    const [createdJob] = await db
      .select({
        id: schema.jobs.id,
      })
      .from(schema.jobs)
      .where(eq(schema.jobs.projectId, inaccessible.project.id))
      .limit(1);

    expect(createdJob).toBeUndefined();
  });

  it("returns project_not_found when run_workflow targets a missing project", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const missingProjectId = crypto.randomUUID();

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "run_workflow",
              arguments: {
                type: "string",
                projectId: missingProjectId,
                sourceText: "Welcome",
                sourceLocale: "en-US",
                targetLocales: ["fr-FR"],
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);
    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "project_not_found",
    });
  });

  it.each([
    {
      name: "source locale does not match the project",
      sourceLocale: "de-DE",
      targetLocales: ["fr-FR"],
    },
    {
      name: "target locale is not configured on the project",
      sourceLocale: "en-US",
      targetLocales: ["ja-JP"],
    },
  ])("returns invalid_job_payload when $name", async ({ sourceLocale, targetLocales }) => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);

    await db
      .update(schema.projects)
      .set({
        source: "native",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      })
      .where(eq(schema.projects.id, stored.project.id));

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "run_workflow",
              arguments: {
                type: "string",
                projectId: stored.project.id,
                sourceText: "Welcome",
                sourceLocale,
                targetLocales,
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);
    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "invalid_job_payload",
    });

    const [createdJob] = await db
      .select({
        id: schema.jobs.id,
      })
      .from(schema.jobs)
      .where(eq(schema.jobs.projectId, stored.project.id))
      .limit(1);

    expect(createdJob).toBeUndefined();
  });

  it("does not create or enqueue a workflow when AI features are unavailable", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);

    await db
      .update(schema.projects)
      .set({
        source: "native",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      })
      .where(eq(schema.projects.id, stored.project.id));

    ensureAiFeaturesAllowedMock.mockResolvedValueOnce(
      err({
        code: "ai_features_required",
        message: "AI features are not included in your current plan.",
      }),
    );

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "run_workflow",
              arguments: {
                type: "string",
                projectId: stored.project.id,
                sourceText: "Welcome",
                sourceLocale: "en-US",
                targetLocales: ["fr-FR"],
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);
    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "ai_features_required",
      message: "AI features are not included in your current plan.",
    });

    const createdJobs = await db
      .select({ id: schema.jobs.id })
      .from(schema.jobs)
      .where(eq(schema.jobs.projectId, stored.project.id));

    expect(createdJobs).toEqual([]);
    expect(translationJobEnqueueMock).not.toHaveBeenCalled();
  });

  it("returns file_not_found when a workflow source file does not exist", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);

    await db
      .update(schema.projects)
      .set({
        source: "native",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      })
      .where(eq(schema.projects.id, stored.project.id));

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "run_workflow",
              arguments: {
                type: "file",
                projectId: stored.project.id,
                sourceFileId: "file_missing",
                fileFormat: "json",
                sourceLocale: "en-US",
                targetLocales: ["fr-FR"],
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);
    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "file_not_found",
    });

    const [createdJob] = await db
      .select({
        id: schema.jobs.id,
      })
      .from(schema.jobs)
      .where(eq(schema.jobs.projectId, stored.project.id))
      .limit(1);

    expect(createdJob).toBeUndefined();
  });

  it("returns file_not_found when a workflow source path does not exist", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);

    await db
      .update(schema.projects)
      .set({
        source: "native",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      })
      .where(eq(schema.projects.id, stored.project.id));

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "run_workflow",
              arguments: {
                type: "file",
                projectId: stored.project.id,
                sourcePath: "locales/missing.json",
                fileFormat: "json",
                sourceLocale: "en-US",
                targetLocales: ["fr-FR"],
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);
    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "file_not_found",
    });

    const [createdJob] = await db
      .select({
        id: schema.jobs.id,
      })
      .from(schema.jobs)
      .where(eq(schema.jobs.projectId, stored.project.id))
      .limit(1);

    expect(createdJob).toBeUndefined();
  });

  it("returns source_file_format_mismatch when the requested format does not match the file", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    await db
      .update(schema.projects)
      .set({
        source: "native",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      })
      .where(eq(schema.projects.id, stored.project.id));

    const sourceFile = await insertStoredSourceFile({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      filename: "messages.json",
      contentType: "application/json",
    });

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "run_workflow",
              arguments: {
                type: "file",
                projectId: stored.project.id,
                sourceFileId: sourceFile.id,
                fileFormat: "xliff",
                sourceLocale: "en-US",
                targetLocales: ["fr-FR"],
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);
    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "source_file_format_mismatch",
      expectedFileFormat: "json",
    });

    const [createdJob] = await db
      .select({
        id: schema.jobs.id,
      })
      .from(schema.jobs)
      .where(eq(schema.jobs.projectId, stored.project.id))
      .limit(1);

    expect(createdJob).toBeUndefined();
  });

  it("creates and enqueues a string translation workflow", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);

    await db
      .update(schema.projects)
      .set({
        source: "native",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR", "de-DE"],
      })
      .where(eq(schema.projects.id, stored.project.id));

    translationJobEnqueueMock.mockResolvedValueOnce({
      ids: ["workflow_run_mcp_string"],
    });

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "run_workflow",
              arguments: {
                type: "string",
                projectId: stored.project.id,
                sourceText: "Welcome to Hyperlocalise",
                sourceLocale: "en-US",
                targetLocales: ["fr-FR", "de-DE"],
                context: "Homepage heading",
                maxLength: 80,
                metadata: {
                  surface: "mcp",
                },
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    if (body.result?.isError) {
      throw new Error(`run_workflow failed: ${body.result.content?.[0]?.text ?? "unknown error"}`);
    }

    const output = JSON.parse(body.result?.content?.[0]?.text ?? "{}") as {
      jobId?: string;
      type?: string;
      status?: string;
      workflowRunIds?: string[];
    };

    expect(output).toMatchObject({
      jobId: expect.stringMatching(/^job_/),
      type: "string",
      status: "enqueued",
      workflowRunIds: ["workflow_run_mcp_string"],
    });

    const [createdJob] = await db
      .select({
        id: schema.jobs.id,
        organizationId: schema.jobs.organizationId,
        projectId: schema.jobs.projectId,
        kind: schema.jobs.kind,
        status: schema.jobs.status,
        inputPayload: schema.jobs.inputPayload,
        workflowRunId: schema.jobs.workflowRunId,
        interactionId: schema.jobs.interactionId,
      })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, output.jobId ?? ""))
      .limit(1);

    expect(createdJob).toMatchObject({
      id: output.jobId,
      organizationId: globalThis.__testApiAuthContext?.organization.localOrganizationId,
      projectId: stored.project.id,
      kind: "translation",
      status: "queued",
      workflowRunId: "workflow_run_mcp_string",
      inputPayload: {
        sourceText: "Welcome to Hyperlocalise",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR", "de-DE"],
        context: "Homepage heading",
        maxLength: 80,
        metadata: {
          surface: "mcp",
        },
      },
      interactionId: null,
    });

    const [details] = await db
      .select({
        type: schema.translationJobDetails.type,
        sourceFileVersionId: schema.translationJobDetails.sourceFileVersionId,
      })
      .from(schema.translationJobDetails)
      .where(eq(schema.translationJobDetails.jobId, output.jobId ?? ""))
      .limit(1);

    expect(details).toEqual({
      type: "string",
      sourceFileVersionId: null,
    });

    expect(translationJobEnqueueMock).toHaveBeenCalledTimes(1);
    expect(translationJobEnqueueMock).toHaveBeenCalledWith({
      kind: "translation",
      jobId: output.jobId,
      projectId: stored.project.id,
      type: "string",
    });
  });

  it("does not create or enqueue a duplicate workflow for the same idempotency key", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);

    await db
      .update(schema.projects)
      .set({
        source: "native",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      })
      .where(eq(schema.projects.id, stored.project.id));

    translationJobEnqueueMock.mockResolvedValue({
      ids: ["workflow_run_mcp_idempotent"],
    });

    const requestBody = JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "run_workflow",
        arguments: {
          type: "string",
          projectId: stored.project.id,
          sourceText: "Welcome",
          sourceLocale: "en-US",
          targetLocales: ["fr-FR"],
          idempotencyKey: "mcp-idempotent-string-job",
        },
      },
    });

    const responses = await Promise.all([
      mcpClient.mcp.$post(
        {},
        {
          headers: {
            ...headers,
            accept: "application/json, text/event-stream",
            "content-type": "application/json",
          },
          init: { body: requestBody },
        },
      ),
      mcpClient.mcp.$post(
        {},
        {
          headers: {
            ...headers,
            accept: "application/json, text/event-stream",
            "content-type": "application/json",
          },
          init: { body: requestBody },
        },
      ),
    ]);

    const bodies = await Promise.all(
      responses.map(
        async (response) =>
          (await response.json()) as {
            result?: {
              isError?: boolean;
              content?: Array<{ text?: string }>;
            };
          },
      ),
    );

    for (const body of bodies) {
      if (body.result?.isError) {
        throw new Error(
          `run_workflow failed: ${body.result.content?.[0]?.text ?? "unknown error"}`,
        );
      }
    }

    const outputs = bodies.map(
      (body) =>
        JSON.parse(body.result?.content?.[0]?.text ?? "{}") as {
          jobId?: string;
        },
    );

    expect(outputs[0]?.jobId).toMatch(/^job_/);
    expect(outputs[1]?.jobId).toBe(outputs[0]?.jobId);

    const createdJobs = await db
      .select({ id: schema.jobs.id })
      .from(schema.jobs)
      .where(eq(schema.jobs.projectId, stored.project.id));

    expect(createdJobs).toEqual([{ id: outputs[0]?.jobId }]);
    expect(translationJobEnqueueMock).toHaveBeenCalledTimes(1);
  });

  it("creates and enqueues a file translation workflow resolved by sourcePath", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    await db
      .update(schema.projects)
      .set({
        source: "native",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      })
      .where(eq(schema.projects.id, stored.project.id));

    const storedFile = await insertStoredSourceFile({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      filename: "messages.json",
      contentType: "application/json",
      sourceKind: "repository_file",
    });

    const sourceVersion = await createRepositorySourceFileVersion({
      storedFile,
      sourcePath: "locales/en/messages.json",
      uploadedByUserId: auth.user.localUserId,
      uploadSurface: "mcp_test",
    });

    translationJobEnqueueMock.mockResolvedValueOnce({
      ids: ["workflow_run_mcp_file"],
    });

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "run_workflow",
              arguments: {
                type: "file",
                projectId: stored.project.id,
                sourcePath: "locales/en/messages.json",
                fileFormat: "json",
                sourceLocale: "en-US",
                targetLocales: ["fr-FR"],
                metadata: {
                  surface: "mcp",
                },
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    if (body.result?.isError) {
      throw new Error(`run_workflow failed: ${body.result.content?.[0]?.text ?? "unknown error"}`);
    }

    const output = JSON.parse(body.result?.content?.[0]?.text ?? "{}") as {
      jobId?: string;
      type?: string;
      status?: string;
      workflowRunIds?: string[];
    };

    expect(output).toMatchObject({
      jobId: expect.stringMatching(/^job_/),
      type: "file",
      status: "enqueued",
      workflowRunIds: ["workflow_run_mcp_file"],
    });

    const [createdJob] = await db
      .select({
        id: schema.jobs.id,
        organizationId: schema.jobs.organizationId,
        projectId: schema.jobs.projectId,
        kind: schema.jobs.kind,
        status: schema.jobs.status,
        inputPayload: schema.jobs.inputPayload,
        workflowRunId: schema.jobs.workflowRunId,
        interactionId: schema.jobs.interactionId,
      })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, output.jobId ?? ""))
      .limit(1);

    expect(createdJob).toMatchObject({
      id: output.jobId,
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      kind: "translation",
      status: "queued",
      workflowRunId: "workflow_run_mcp_file",
      interactionId: null,
      inputPayload: {
        sourceFileId: storedFile.id,
        fileFormat: "json",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
        metadata: {
          surface: "mcp",
        },
      },
    });

    const [details] = await db
      .select({
        type: schema.translationJobDetails.type,
        sourceFileVersionId: schema.translationJobDetails.sourceFileVersionId,
      })
      .from(schema.translationJobDetails)
      .where(eq(schema.translationJobDetails.jobId, output.jobId ?? ""))
      .limit(1);

    expect(details).toEqual({
      type: "file",
      sourceFileVersionId: sourceVersion.id,
    });

    expect(translationJobEnqueueMock).toHaveBeenCalledTimes(1);
    expect(translationJobEnqueueMock).toHaveBeenCalledWith({
      kind: "translation",
      jobId: output.jobId,
      projectId: stored.project.id,
      type: "file",
    });
  });

  it("marks the job failed when run_workflow cannot enqueue it", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);

    await db
      .update(schema.projects)
      .set({
        source: "native",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      })
      .where(eq(schema.projects.id, stored.project.id));

    translationJobEnqueueMock.mockRejectedValueOnce(new Error("workflow service unavailable"));

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "run_workflow",
              arguments: {
                type: "string",
                projectId: stored.project.id,
                sourceText: "Welcome",
                sourceLocale: "en-US",
                targetLocales: ["fr-FR"],
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);
    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "job_queue_unavailable",
    });

    const [failedJob] = await db
      .select({
        id: schema.jobs.id,
        kind: schema.jobs.kind,
        status: schema.jobs.status,
        lastError: schema.jobs.lastError,
        workflowRunId: schema.jobs.workflowRunId,
      })
      .from(schema.jobs)
      .where(eq(schema.jobs.projectId, stored.project.id))
      .limit(1);

    expect(failedJob).toMatchObject({
      id: expect.stringMatching(/^job_/),
      kind: "translation",
      status: "failed",
      lastError: "workflow service unavailable",
      workflowRunId: null,
    });

    expect(translationJobEnqueueMock).toHaveBeenCalledTimes(1);
    expect(translationJobEnqueueMock).toHaveBeenCalledWith({
      kind: "translation",
      jobId: failedJob?.id,
      projectId: stored.project.id,
      type: "string",
    });
  });

  it("says so when a gettext file has no strings yet", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const sourcePath = "locales/messages.po";

    await ensureRepositorySourceFile({
      organizationId: auth.organization.localOrganizationId,
      projectId: stored.project.id,
      sourcePath,
    });

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "download_translations",
              arguments: {
                projectId: stored.project.id,
                sourcePath,
                locale: "fr-FR",
              },
            },
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);
    expect(JSON.parse(body.result?.content?.[0]?.text ?? "{}")).toMatchObject({
      error: "translations_not_found",
    });
  });

  it("advertises get_knowledge_memory with query and bounded organization and project scopes", async () => {
    const headers = await authenticatedMcpHeaders();

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/list",
            params: {},
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        tools?: Array<{
          name: string;
          description?: string;
          inputSchema?: {
            properties?: Record<string, unknown>;
          };
        }>;
      };
    };

    const tool = body.result?.tools?.find(({ name }) => name === "get_knowledge_memory");

    expect(tool).toBeDefined();
    expect(tool?.description).toContain("guideline");
    expect(tool?.inputSchema?.properties).toMatchObject({
      query: {
        type: "string",
      },
      scope: {
        type: "string",
        enum: ["organization", "project"],
        default: "organization",
      },
      projectId: {
        type: "string",
      },
    });
  });

  it("returns organization guideline documents", async () => {
    const headers = await authenticatedMcpHeaders();
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    loadUploadedGuidelinesContextMock.mockResolvedValueOnce({
      text: "### Brand guide\nNever translate Hyperlocalise.",
      documents: [
        {
          documentId: "doc-1",
          revisionId: "rev-1",
          version: 1,
          title: "Brand guide",
          mandatory: true,
        },
      ],
    });

    const result = await readMcpToolResult(
      await callMcpTool(headers, "get_knowledge_memory", {
        query: "How should the brand name be translated?",
        scope: "organization",
      }),
    );

    expect(result.isError).toBe(false);
    expect(loadUploadedGuidelinesContextMock).toHaveBeenCalledWith({
      organizationId: auth.organization.localOrganizationId,
      projectId: undefined,
      targetLocales: [],
      sourceText: "How should the brand name be translated?",
    });
    expect(result.output).toEqual({
      scope: "organization",
      found: true,
      text: "### Brand guide\nNever translate Hyperlocalise.",
      documents: [
        {
          documentId: "doc-1",
          revisionId: "rev-1",
          version: 1,
          title: "Brand guide",
          mandatory: true,
        },
      ],
    });

    expect(result.output).not.toHaveProperty("projectId");
  });

  it("does not search guideline documents when Guidelines is not entitled", async () => {
    const headers = await authenticatedMcpHeaders();

    resolveWorkspaceKnowledgeFlagMock.mockResolvedValue(false);

    const result = await readMcpToolResult(
      await callMcpTool(headers, "get_knowledge_memory", {
        query: "brand name",
        scope: "organization",
      }),
    );

    expect(result.isError).toBe(true);
    expect(result.output).toMatchObject({
      error: "knowledge_memory_unavailable",
    });
    expect(result.output).not.toHaveProperty("text");
    expect(loadUploadedGuidelinesContextMock).not.toHaveBeenCalled();
  });

  it("returns project guideline documents", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);

    loadUploadedGuidelinesContextMock.mockResolvedValueOnce({
      text: "### Tone\nUse formal Vietnamese.",
      documents: [],
    });

    const result = await readMcpToolResult(
      await callMcpTool(headers, "get_knowledge_memory", {
        query: "Which tone for Vietnamese?",
        scope: "project",
        projectId: stored.project.id,
      }),
    );

    expect(result.isError).toBe(false);
    expect(loadUploadedGuidelinesContextMock).toHaveBeenCalledWith({
      organizationId: stored.organization.id,
      projectId: stored.project.id,
      targetLocales: [],
      sourceText: "Which tone for Vietnamese?",
    });
    expect(result.output).toEqual({
      scope: "project",
      projectId: stored.project.id,
      found: true,
      text: "### Tone\nUse formal Vietnamese.",
      documents: [],
    });
  });

  it("returns project_not_found for an inaccessible project", async () => {
    const accessible = await fixture.createStoredProjectFixture();
    const inaccessible = await fixture.createStoredProjectFixture();

    const headers = await authenticatedMcpHeaders(accessible.identity);

    const result = await readMcpToolResult(
      await callMcpTool(headers, "get_knowledge_memory", {
        query: "tone",
        scope: "project",
        projectId: inaccessible.project.id,
      }),
    );

    expect(result.isError).toBe(true);
    expect(result.output).toMatchObject({
      error: "project_not_found",
    });
  });

  it("checks segments against guidelines through go-svc", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const checkResult = {
      findings: [
        {
          segmentId: "s1",
          field: "target",
          severity: "error",
          start: 5,
          end: 7,
          message: "Use the formal vous.",
          suggestion: "vous",
          passageId: "chunk-1",
        },
      ],
      passages: [{ id: "chunk-1", documentId: "doc:1", text: "Use vous." }],
      searchAvailable: true,
      model: "test-model",
    };
    guidelineInternalCheckMock.mockResolvedValue(checkResult);

    const result = await readMcpToolResult(
      await callMcpTool(headers, "check_guidelines", {
        projectId: stored.project.id,
        targetLocale: "fr-FR",
        segments: [{ id: "s1", target: "Peux-tu aider ?" }],
      }),
    );

    expect(result.isError).toBe(false);
    expect(result.output).toEqual(checkResult);
    expect(guidelineInternalCheckMock).toHaveBeenCalledWith(auth.organization.localOrganizationId, {
      projectId: stored.project.id,
      sourceLocale: undefined,
      targetLocale: "fr-FR",
      segments: [{ id: "s1", target: "Peux-tu aider ?" }],
      checks: undefined,
    });
  });

  it("does not check guidelines for inaccessible projects or disabled workspaces", async () => {
    const accessible = await fixture.createStoredProjectFixture();
    const inaccessible = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(accessible.identity);

    const forbidden = await readMcpToolResult(
      await callMcpTool(headers, "check_guidelines", {
        projectId: inaccessible.project.id,
        segments: [{ id: "s1", target: "Bonjour" }],
      }),
    );
    expect(forbidden.isError).toBe(true);
    expect(forbidden.output).toMatchObject({ error: "project_not_found" });

    resolveWorkspaceKnowledgeFlagMock.mockResolvedValue(false);
    const disabled = await readMcpToolResult(
      await callMcpTool(headers, "check_guidelines", {
        segments: [{ id: "s1", target: "Bonjour" }],
      }),
    );
    expect(disabled.isError).toBe(true);
    expect(disabled.output).toMatchObject({ error: "knowledge_memory_unavailable" });
    expect(guidelineInternalCheckMock).not.toHaveBeenCalled();
  });

  it("surfaces go-svc guideline check errors as tool errors", async () => {
    const headers = await authenticatedMcpHeaders();
    guidelineInternalCheckMock.mockRejectedValue(
      new GoSvcClientError({
        code: "guideline_check_limit_reached",
        message: "Guideline check limit reached",
        status: 402,
      }),
    );

    const result = await readMcpToolResult(
      await callMcpTool(headers, "check_guidelines", {
        segments: [{ id: "s1", target: "Bonjour" }],
      }),
    );

    expect(result.isError).toBe(true);
    expect(result.output).toMatchObject({
      error: "guideline_check_limit_reached",
      message: "Guideline check limit reached",
    });
  });

  it("returns no guideline documents without an error when nothing matches", async () => {
    const headers = await authenticatedMcpHeaders();

    const result = await readMcpToolResult(
      await callMcpTool(headers, "get_knowledge_memory", {
        query: "unrelated question",
      }),
    );

    expect(result.isError).toBe(false);
    expect(result.output).toEqual({
      scope: "organization",
      found: false,
      text: "",
      documents: [],
    });
  });

  it.each(["developer", "reviewer", "translator", "member"] as const)(
    "refuses to read guidelines out to a %s",
    async (role) => {
      const headers = await authenticatedMcpHeaders(fixture.createWorkosIdentityWithRole(role));
      loadUploadedGuidelinesContextMock.mockClear();

      const result = await readMcpToolResult(
        await callMcpTool(headers, "get_knowledge_memory", { query: "tone" }),
      );

      expect(result.isError).toBe(true);
      expect(result.output).toMatchObject({ error: "forbidden" });
      expect(loadUploadedGuidelinesContextMock).not.toHaveBeenCalled();
    },
  );

  it("rejects project guideline requests without a project ID", async () => {
    const headers = await authenticatedMcpHeaders();

    const response = await callMcpTool(headers, "get_knowledge_memory", {
      query: "tone",
      scope: "project",
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: Array<{ text?: string }>;
      };
    };

    expect(body.result?.isError).toBe(true);
    expect(body.result?.content?.[0]?.text).toContain("projectId");
  });

  it("advertises create_glossary_concept with bounded inputs", async () => {
    const headers = await authenticatedMcpHeaders();

    const response = await mcpClient.mcp.$post(
      {},
      {
        headers: {
          ...headers,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        init: {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/list",
            params: {},
          }),
        },
      },
    );

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: {
        tools?: Array<{
          name: string;
          description?: string;
          inputSchema?: {
            required?: string[];
            properties?: Record<string, unknown>;
          };
        }>;
      };
    };

    const tool = body.result?.tools?.find(({ name }) => name === "create_glossary_concept");

    expect(tool).toBeDefined();
    expect(tool?.description).toContain("glossary");

    expect(tool?.inputSchema?.required).toEqual(
      expect.arrayContaining([
        "glossaryId",
        "sourceLocale",
        "sourceTerm",
        "targetLocale",
        "targetTerm",
      ]),
    );

    expect(tool?.inputSchema?.properties).toMatchObject({
      glossaryId: {
        type: "string",
        minLength: 1,
        maxLength: 128,
      },
      sourceLocale: {
        type: "string",
        minLength: 1,
        maxLength: 50,
      },
      sourceTerm: {
        type: "string",
        minLength: 1,
        maxLength: 1_000,
      },
      targetLocale: {
        type: "string",
        minLength: 1,
        maxLength: 50,
      },
      targetTerm: {
        type: "string",
        minLength: 1,
        maxLength: 1_000,
      },
      description: {
        type: "string",
        maxLength: 10_000,
      },
      partOfSpeech: {
        type: "string",
        enum: expect.arrayContaining(["noun", "verb", "adjective", "other"]),
      },
      forbidden: {
        type: "boolean",
        default: false,
      },
    });
  });

  it("returns forbidden when a non-admin creates a glossary concept", async () => {
    const stored = await fixture.createStoredProjectFixture();

    const memberIdentity = fixture.createWorkosIdentityForOrganization(
      stored.identity.organization,
      "member",
    );

    const headers = await authenticatedMcpHeaders(memberIdentity);
    const createConceptSpy = vi.spyOn(NativeGlossary.prototype, "createConcept");

    try {
      const result = await readMcpToolResult(
        await callCreateGlossaryConcept(headers, {
          glossaryId: "glossary_inaccessible",
        }),
      );

      expect(result.isError).toBe(true);
      expect(result.output).toMatchObject({
        error: "forbidden",
      });

      expect(createConceptSpy).not.toHaveBeenCalled();
    } finally {
      createConceptSpy.mockRestore();
    }
  });

  it("returns glossary_not_found when creating a concept in a missing glossary", async () => {
    const headers = await authenticatedMcpHeaders();
    const createConceptSpy = vi.spyOn(NativeGlossary.prototype, "createConcept");

    try {
      const result = await readMcpToolResult(
        await callCreateGlossaryConcept(headers, {
          glossaryId: randomUUID(),
        }),
      );

      expect(result.isError).toBe(true);
      expect(result.output).toMatchObject({
        error: "glossary_not_found",
      });

      expect(createConceptSpy).not.toHaveBeenCalled();
    } finally {
      createConceptSpy.mockRestore();
    }
  });

  it("returns glossary_not_found for a malformed glossary ID", async () => {
    const headers = await authenticatedMcpHeaders();
    const createConceptSpy = vi.spyOn(NativeGlossary.prototype, "createConcept");

    try {
      const result = await readMcpToolResult(
        await callCreateGlossaryConcept(headers, {
          glossaryId: "missing_glossary",
        }),
      );

      expect(result.isError).toBe(true);
      expect(result.output).toMatchObject({
        error: "glossary_not_found",
      });
      expect(createConceptSpy).not.toHaveBeenCalled();
    } finally {
      createConceptSpy.mockRestore();
    }
  });

  it("does not create a concept in another organization's glossary", async () => {
    const accessible = await fixture.createStoredProjectFixture();
    const inaccessible = await fixture.createStoredProjectFixture();

    const headers = await authenticatedMcpHeaders(accessible.identity);

    const [foreignGlossary] = await db
      .insert(schema.glossaries)
      .values({
        organizationId: inaccessible.organization.id,
        createdByUserId: inaccessible.user.id,
        name: "Foreign glossary",
        sourceLocale: "en-US",
        source: "native",
      })
      .returning({ id: schema.glossaries.id });

    const createConceptSpy = vi.spyOn(NativeGlossary.prototype, "createConcept");

    try {
      const result = await readMcpToolResult(
        await callCreateGlossaryConcept(headers, {
          glossaryId: foreignGlossary.id,
        }),
      );

      expect(result.isError).toBe(true);
      expect(result.output).toMatchObject({
        error: "glossary_not_found",
      });

      expect(createConceptSpy).not.toHaveBeenCalled();
    } finally {
      createConceptSpy.mockRestore();
    }
  });

  it("returns glossary_read_only for a provider-synced glossary", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const [providerGlossary] = await db
      .insert(schema.glossaries)
      .values({
        organizationId: auth.organization.localOrganizationId,
        createdByUserId: auth.user.localUserId,
        name: "Provider glossary",
        sourceLocale: "en-US",
        source: "external_tms",
        externalProviderKind: "crowdin",
        externalProjectId: "crowdin-project-1",
        externalResourceType: "glossary",
        externalGlossaryId: "crowdin-glossary-1",
      })
      .returning({ id: schema.glossaries.id });

    const createConceptSpy = vi.spyOn(NativeGlossary.prototype, "createConcept");

    try {
      const result = await readMcpToolResult(
        await callCreateGlossaryConcept(headers, {
          glossaryId: providerGlossary.id,
        }),
      );

      expect(result.isError).toBe(true);
      expect(result.output).toMatchObject({
        error: "glossary_read_only",
      });

      expect(createConceptSpy).not.toHaveBeenCalled();
    } finally {
      createConceptSpy.mockRestore();
    }
  });

  it("rejects a source locale that differs from the glossary source locale", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const [glossary] = await db
      .insert(schema.glossaries)
      .values({
        organizationId: auth.organization.localOrganizationId,
        createdByUserId: auth.user.localUserId,
        name: "Source locale validation",
        sourceLocale: "en-US",
        source: "native",
      })
      .returning({ id: schema.glossaries.id });

    const createConceptSpy = vi.spyOn(NativeGlossary.prototype, "createConcept");

    try {
      const result = await readMcpToolResult(
        await callCreateGlossaryConcept(headers, {
          glossaryId: glossary.id,
          sourceLocale: "fr-FR",
        }),
      );

      expect(result.isError).toBe(true);
      expect(result.output).toMatchObject({
        error: "invalid_glossary_payload",
        expectedSourceLocale: "en-US",
      });
      expect(createConceptSpy).not.toHaveBeenCalled();
    } finally {
      createConceptSpy.mockRestore();
    }
  });

  it("creates concept-linked source and target terms in a native glossary", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const [glossary] = await db
      .insert(schema.glossaries)
      .values({
        organizationId: auth.organization.localOrganizationId,
        createdByUserId: auth.user.localUserId,
        name: "Product terminology",
        description: "Canonical product terminology",
        sourceLocale: "en-US",
        source: "native",
      })
      .returning({ id: schema.glossaries.id });

    const result = await readMcpToolResult(
      await callCreateGlossaryConcept(headers, {
        glossaryId: glossary.id,
        sourceLocale: "en-US",
        sourceTerm: "workspace",
        targetLocale: "vi-VN",
        targetTerm: "khu vực làm việc",
        description: "A shared area containing projects and members.",
        partOfSpeech: "noun",
        forbidden: true,
      }),
    );

    expect(result.isError).toBe(false);

    expect(result.output).toMatchObject({
      conceptId: expect.any(String),
      sourceTermId: expect.any(String),
      targetTermId: expect.any(String),
    });

    const conceptId = String(result.output.conceptId);
    const sourceTermId = String(result.output.sourceTermId);
    const targetTermId = String(result.output.targetTermId);

    expect(sourceTermId).not.toBe(targetTermId);

    const [concept] = await db
      .select({
        id: schema.glossaryConcepts.id,
        glossaryId: schema.glossaryConcepts.glossaryId,
        primaryTerm: schema.glossaryConcepts.primaryTerm,
        definition: schema.glossaryConcepts.definition,
      })
      .from(schema.glossaryConcepts)
      .where(eq(schema.glossaryConcepts.id, conceptId))
      .limit(1);

    expect(concept).toEqual({
      id: conceptId,
      glossaryId: glossary.id,
      primaryTerm: "workspace",
      definition: "A shared area containing projects and members.",
    });

    const terms = await db
      .select({
        id: schema.glossaryTerms.id,
        glossaryId: schema.glossaryTerms.glossaryId,
        conceptId: schema.glossaryTerms.conceptId,
        locale: schema.glossaryTerms.locale,
        term: schema.glossaryTerms.term,
        partOfSpeech: schema.glossaryTerms.partOfSpeech,
        status: schema.glossaryTerms.status,
        forbidden: schema.glossaryTerms.forbidden,
      })
      .from(schema.glossaryTerms)
      .where(eq(schema.glossaryTerms.conceptId, conceptId));

    expect(terms).toHaveLength(2);

    const source = terms.find(({ id }) => id === sourceTermId);
    const target = terms.find(({ id }) => id === targetTermId);

    expect(source).toMatchObject({
      glossaryId: glossary.id,
      conceptId,
      locale: "en-US",
      term: "workspace",
      partOfSpeech: "noun",
      status: "preferred",
      forbidden: false,
    });

    expect(target).toMatchObject({
      glossaryId: glossary.id,
      conceptId,
      locale: "vi-VN",
      term: "khu vực làm việc",
      partOfSpeech: "noun",
      status: "not_recommended",
      forbidden: true,
    });
  });

  it("rejects duplicate glossary concept terms without creating partial records", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const [glossary] = await db
      .insert(schema.glossaries)
      .values({
        organizationId: auth.organization.localOrganizationId,
        createdByUserId: auth.user.localUserId,
        name: "Duplicate terminology test",
        sourceLocale: "en-US",
        source: "native",
      })
      .returning({ id: schema.glossaries.id });

    const request = {
      glossaryId: glossary.id,
      sourceLocale: "en-US",
      sourceTerm: "workspace",
      targetLocale: "vi-VN",
      targetTerm: "không gian làm việc",
      partOfSpeech: "noun",
    };

    const first = await readMcpToolResult(await callCreateGlossaryConcept(headers, request));

    expect(first.isError).toBe(false);

    const duplicate = await readMcpToolResult(await callCreateGlossaryConcept(headers, request));

    expect(duplicate.isError).toBe(true);
    expect(duplicate.output).toMatchObject({
      error: "duplicate_glossary_concept_term",
    });

    const concepts = await db
      .select({ id: schema.glossaryConcepts.id })
      .from(schema.glossaryConcepts)
      .where(eq(schema.glossaryConcepts.glossaryId, glossary.id));

    expect(concepts).toHaveLength(1);

    const terms = await db
      .select({
        id: schema.glossaryTerms.id,
        conceptId: schema.glossaryTerms.conceptId,
        locale: schema.glossaryTerms.locale,
        term: schema.glossaryTerms.term,
      })
      .from(schema.glossaryTerms)
      .where(eq(schema.glossaryTerms.glossaryId, glossary.id));

    expect(terms).toHaveLength(2);
    expect(new Set(terms.map(({ conceptId }) => conceptId))).toEqual(new Set([concepts[0]?.id]));
  });

  it("exposes a created concept through glossary read tools", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const auth = globalThis.__testApiAuthContext;

    if (!auth) {
      throw new Error("expected test auth context");
    }

    const [glossary] = await db
      .insert(schema.glossaries)
      .values({
        organizationId: auth.organization.localOrganizationId,
        createdByUserId: auth.user.localUserId,
        name: "Vietnamese product terminology",
        sourceLocale: "en-US",
        source: "native",
      })
      .returning({ id: schema.glossaries.id });

    const created = await readMcpToolResult(
      await callCreateGlossaryConcept(headers, {
        glossaryId: glossary.id,
        sourceLocale: "en-US",
        sourceTerm: "workspace",
        targetLocale: "vi-VN",
        targetTerm: "không gian làm việc",
        description: "A shared area containing projects and members.",
        partOfSpeech: "noun",
        forbidden: true,
      }),
    );

    expect(created.isError).toBe(false);

    const conceptId = String(created.output.conceptId);
    const sourceTermId = String(created.output.sourceTermId);
    const targetTermId = String(created.output.targetTermId);

    const entries = await readMcpToolResult(
      await callMcpTool(headers, "get_glossary_entries", {
        glossaryId: glossary.id,
        limit: 50,
      }),
    );

    expect(entries.isError).toBe(false);
    expect(entries.output.entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: sourceTermId,
          conceptId,
          locale: "en-US",
          term: "workspace",
          partOfSpeech: "noun",
          forbidden: false,
        }),
        expect.objectContaining({
          id: targetTermId,
          conceptId,
          locale: "vi-VN",
          term: "không gian làm việc",
          partOfSpeech: "noun",
          status: "not_recommended",
          forbidden: true,
        }),
      ]),
    );

    const query = await readMcpToolResult(
      await callMcpTool(headers, "query_glossary", {
        glossaryId: glossary.id,
        sourceText: "Create a new workspace",
        sourceLocale: "en-US",
        targetLocale: "vi-VN",
        limit: 10,
      }),
    );

    expect(query.isError).toBe(false);
    expect(query.output.terms).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          glossaryId: glossary.id,
          conceptId,
          sourceTerm: "workspace",
          targetTerm: "không gian làm việc",
          forbidden: true,
          status: "not_recommended",
          partOfSpeech: "noun",
        }),
      ]),
    );
  });
});
