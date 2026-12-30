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
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { networkInterfaces } from "node:os";

import {
  discoverOAuthServerInfo,
  exchangeAuthorization,
  refreshAuthorization,
  startAuthorization,
} from "@modelcontextprotocol/sdk/client/auth.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import { eq } from "drizzle-orm";
import type { Page } from "playwright";

import { mcpOauthConsentMessages } from "@/app/[lang]/(authenticated)/connect/mcp/oauth/mcp-oauth-consent.messages";
import { db, schema } from "@/lib/database/client";

import { E2E_BASE_URL, e2eUrl } from "../constants";
import { submitEmulatorLogin } from "../fixtures/browser";
import type { EmulatorIdentity } from "./emulator-identity";
import { uiText } from "./ui-text";

const MCP_URL = e2eUrl("/mcp");
const CALLBACK_PATH = "/callback";

/** An address of this machine that only this machine can open. */
export type LoopbackAddress = "127.0.0.1" | "::1";

/** Whether this machine has `::1`. Some containers run without IPv6. */
export function hasIpv6Loopback() {
  return Object.values(networkInterfaces()).some((addresses) =>
    addresses?.some(({ address }) => address === "::1"),
  );
}

/**
 * Listens on this machine for the browser to come back with an authorization code, as a coding
 * agent does.
 */
async function listenForCallback(address: LoopbackAddress) {
  let receive: (url: URL) => void;
  const received = new Promise<URL>((resolve) => {
    receive = resolve;
  });
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    response.end("Signed in. You can close this page.");
    // The browser also asks for a favicon.
    if (url.pathname === CALLBACK_PATH) {
      receive(url);
    }
  });
  server.listen(0, address);
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  const host = address === "::1" ? `[${address}]` : address;
  return {
    /** Without the port, which an agent does not know before it signs in. */
    registeredRedirectUri: `http://${host}${CALLBACK_PATH}`,
    redirectUri: `http://${host}:${port}${CALLBACK_PATH}`,
    received,
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}

/**
 * Connects a new MCP client as this person: finds the sign-in pages from the MCP address, signs in
 * and selects Allow in the browser, then swaps the code for tokens. The browser must be signed out.
 *
 * The client is added to the database. Registration is off, as in production, and the other way
 * to name a client is a document at a public HTTPS address, which a test on this machine has not.
 */
export async function signInMcpClient(
  page: Page,
  identity: EmulatorIdentity,
  callbackAddress: LoopbackAddress = "127.0.0.1",
) {
  const callback = await listenForCallback(callbackAddress);
  const clientName = `E2E agent ${randomUUID().slice(0, 8)}`;
  const clientInformation = { client_id: `mcp_${randomUUID()}` };
  await db.insert(schema.mcpOAuthClients).values({
    clientId: clientInformation.client_id,
    clientName,
    redirectUris: [callback.registeredRedirectUri],
  });

  try {
    const server = await discoverOAuthServerInfo(MCP_URL);
    const origin = new URL(E2E_BASE_URL).origin;
    if (
      server.resourceMetadata?.resource !== MCP_URL ||
      server.authorizationServerUrl !== origin ||
      !server.authorizationServerMetadata
    ) {
      throw new Error(`${MCP_URL} names the wrong sign-in server: ${JSON.stringify(server)}`);
    }
    const metadata = server.authorizationServerMetadata;

    const state = randomUUID();
    const { authorizationUrl, codeVerifier } = await startAuthorization(origin, {
      metadata,
      clientInformation,
      redirectUrl: callback.redirectUri,
      scope: "mcp",
      state,
    });
    await page.goto(authorizationUrl.toString(), { waitUntil: "domcontentloaded" });
    await submitEmulatorLogin(page, identity.email, identity.workosOrganizationId || undefined);

    const allow = page.getByRole("button", { name: uiText(mcpOauthConsentMessages.allow) });
    await allow.waitFor({ state: "visible", timeout: 30_000 });
    await page
      .getByRole("heading", { name: uiText(mcpOauthConsentMessages.title, { clientName }) })
      .waitFor({ state: "visible" });
    await page.getByText(identity.organizationName, { exact: true }).waitFor({ state: "visible" });
    await Promise.all([
      page.waitForURL((url) => url.href.startsWith(callback.redirectUri), { timeout: 30_000 }),
      allow.click(),
    ]);
    const answer = (await callback.received).searchParams;
    const authorizationCode = answer.get("code");
    if (!authorizationCode || answer.get("state") !== state) {
      throw new Error(`The browser came back without a code for this sign-in: ${answer}`);
    }

    const tokens = await exchangeAuthorization(origin, {
      metadata,
      clientInformation,
      authorizationCode,
      codeVerifier,
      redirectUri: callback.redirectUri,
    });
    return {
      /** What the consent page and the list of connected agents call it. */
      clientName,
      tokens: requireRefreshToken(tokens),
      /** Swaps a refresh token for new tokens. Rejects with the server's OAuth error. */
      async refresh(refreshToken: string) {
        return requireRefreshToken(
          await refreshAuthorization(origin, { metadata, clientInformation, refreshToken }),
        );
      },
    };
  } finally {
    callback.close();
    // Only sign-in needs the client. Its tokens go on working without it.
    await db
      .delete(schema.mcpOAuthClients)
      .where(eq(schema.mcpOAuthClients.clientId, clientInformation.client_id));
  }
}

function requireRefreshToken(tokens: OAuthTokens) {
  if (!tokens.refresh_token) {
    throw new Error("The MCP token endpoint returned no refresh token");
  }
  return { accessToken: tokens.access_token, refreshToken: tokens.refresh_token };
}

/** What a tool answered: its JSON, and whether it answered with an error. */
export type McpToolAnswer = { isError: boolean; body: Record<string, unknown> };

/** Calls a tool with an access token and returns its answer, an error included. */
export async function callMcpTool(
  accessToken: string,
  name: string,
  args: Record<string, unknown> = {},
  /** How long to wait for the answer: a minute, unless the tool may take longer. */
  options: { timeout?: number } = {},
): Promise<McpToolAnswer> {
  const client = new Client({ name: "hyperlocalise-e2e", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
    requestInit: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  try {
    await client.connect(transport);
    const result = await client.callTool({ name, arguments: args }, undefined, options);
    const [content] = result.content as Array<{ type: string; text?: string }>;
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(content?.text ?? "") as Record<string, unknown>;
    } catch {
      // Arguments that do not fit the tool's schema get an answer in plain text.
      throw new Error(`${name} did not answer with JSON: ${JSON.stringify(result)}`);
    }
    return { isError: Boolean(result.isError), body };
  } finally {
    await client.close();
  }
}

/** Calls a tool that must succeed, and returns its JSON. */
export async function mcpToolJson<T>(
  accessToken: string,
  name: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const { isError, body } = await callMcpTool(accessToken, name, args);
  if (isError) {
    throw new Error(`${name} failed: ${JSON.stringify(body)}`);
  }
  return body as T;
}

/** Calls the `list_projects` tool with an access token and returns the ids of the projects. */
export async function listMcpProjects(accessToken: string) {
  const { projects } = await mcpToolJson<{ projects: Array<{ id: string }> }>(
    accessToken,
    "list_projects",
  );
  return projects.map(({ id }) => id);
}

/** The status the MCP server answers a request with this access token. */
export async function mcpStatus(accessToken: string) {
  const response = await fetch(MCP_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
  await response.body?.cancel();
  return response.status;
}
