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
import { expect, vi } from "vite-plus/test";

import { generateMcpToken, hashMcpToken } from "@/api/auth/mcp";
import { createMcpTestApp } from "@/api/routes/mcp/mcp.fixture";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";

const DELEGATED_TOKEN = /^Bearer hlu1\.([\w-]+)\.[\w-]+$/;

export const PROJECT = {
  id: "project_docs",
  name: "Docs",
  identifier: "DOCS",
  source: "native",
  description: "",
  translationContext: "",
  sourceLocale: "en-US",
  targetLocales: ["fr-FR"],
  isActive: true,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

export type GoSvcRequest = {
  method: string;
  /** Without the workspace's own prefix, so tests read like the go-svc routes. */
  path: string;
  body: unknown;
};

type Answer = { status?: number; body?: unknown };

/**
 * Calls tools over the MCP route as a signed-in member, with go-svc replaced by canned answers.
 * go-svc's own permission checks are tested in apps/go-svc/delegated-user-access_test.go.
 */
export function createWorkspaceToolsFixture() {
  const app = createMcpTestApp();
  const auth = createAuthTestFixture();
  let answers = new Map<string, Answer>();
  let requests: (GoSvcRequest & { authorization: string | null })[] = [];

  async function goSvc(input: RequestInfo | URL, init?: RequestInit) {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/v1\/orgs\/[^/]+/, "") + url.search;
    const text = await request.text();
    const json = request.headers.get("content-type")?.includes("application/json");
    requests.push({
      method: request.method,
      path,
      body: json && text ? JSON.parse(text) : undefined,
      authorization: request.headers.get("authorization"),
    });
    const answer = answers.get(`${request.method} ${path}`) ?? {
      status: 404,
      body: { error: "not_found", message: "Not found" },
    };
    const status = answer.status ?? 200;
    return status === 204 ? new Response(null, { status }) : Response.json(answer.body, { status });
  }

  return {
    reset() {
      answers = new Map([[`GET /projects/${PROJECT.id}`, { body: { project: PROJECT } }]]);
      requests = [];
      vi.stubGlobal("fetch", vi.fn(goSvc));
    },

    async cleanup() {
      vi.unstubAllGlobals();
      await auth.cleanup();
    },

    /** Answers one go-svc request, such as `GET /projects/project_docs/branches`. */
    answer(request: string, body?: unknown, status?: number) {
      answers.set(request, { body, status: status ?? (body === undefined ? 204 : 200) });
    },

    /** What the tools sent to go-svc, without the reads that find the project. */
    sent(): GoSvcRequest[] {
      return requests
        .filter(({ method, path }) => method !== "GET" || path !== `/projects/${PROJECT.id}`)
        .map(({ method, path, body }) => ({ method, path, body }));
    },

    /** The people and workspaces go-svc was asked to act for. */
    actedFor() {
      return requests.map(({ authorization }) => {
        const payload = DELEGATED_TOKEN.exec(authorization ?? "")?.[1];
        if (!payload) return null;
        const { sub, org } = JSON.parse(Buffer.from(payload, "base64url").toString()) as {
          sub: string;
          org: string;
        };
        return { sub, org };
      });
    },

    async signIn(role: "admin" | "member" = "admin") {
      const headers = await auth.authHeadersFor(auth.createWorkosIdentityWithRole(role));
      const context = globalThis.__testApiAuthContext;
      if (!context) throw new Error("expected test auth context");
      const accessToken = generateMcpToken();
      await db.insert(schema.mcpSessions).values({
        userId: context.user.localUserId,
        organizationId: context.organization.localOrganizationId,
        scope: "mcp",
        accessTokenHash: hashMcpToken(accessToken),
        refreshTokenHash: hashMcpToken(generateMcpToken()),
        expiresAt: new Date(Date.now() + 60_000),
        refreshExpiresAt: new Date(Date.now() + 120_000),
      });

      async function rpc(method: string, params: Record<string, unknown>) {
        const response = await app.request("http://localhost/mcp", {
          method: "POST",
          headers: {
            ...headers,
            authorization: `Bearer ${accessToken}`,
            accept: "application/json, text/event-stream",
            "content-type": "application/json",
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        });
        expect(response.status).toBe(200);
        return ((await response.json()) as { result: unknown }).result;
      }

      return {
        context,
        initialize: async () =>
          (await rpc("initialize", {
            protocolVersion: "2025-06-18",
            capabilities: {},
            clientInfo: { name: "test", version: "1.0.0" },
          })) as { instructions?: string },
        listTools: async () =>
          (
            (await rpc("tools/list", {})) as {
              tools: { name: string; title?: string; annotations?: Record<string, unknown> }[];
            }
          ).tools,
        call: async (name: string, args: Record<string, unknown> = {}) => {
          const result = (await rpc("tools/call", { name, arguments: args })) as {
            isError?: boolean;
            content: { text: string }[];
          };
          return {
            isError: result.isError === true,
            output: JSON.parse(result.content[0]!.text) as Record<string, unknown>,
          };
        },
      };
    },
  };
}
