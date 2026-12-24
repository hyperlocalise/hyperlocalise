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
/**
 * The mock gateway, docker/mock-gateway-e2e: the web app and a worker Lambda each reach it at a
 * service's real HTTPS address, with the app's own address checks on. gitlab-repository.e2e.ts does
 * the same for go-svc. No mock ever answers for no-mock.test, so its calls are refused.
 *
 * Any other outside host is blocked: its name does not exist in the stack.
 */
import { createHash, randomUUID } from "node:crypto";

import { describe, expect, it } from "vite-plus/test";

import { e2eUrl } from "../constants";
import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  openKnowledge,
  provisionGuidelineWorld,
  seedGuideline,
} from "../helpers/guideline-fixture";
import { gatewayRequests, wasBlocked } from "../helpers/mock-gateway";

const NO_MOCK = 400;
const WORKER_TIMEOUT_MS = 240_000;

describe("mock gateway", () => {
  useE2eBrowser();

  it("answers the web app for a service without a mock", async () => {
    const page = getE2ePage();
    const identity = await loginAsAdmin(page);
    const bearerToken = `no-mock-${randomUUID()}`;

    const connections = e2eUrl(`/api/orgs/${identity.organizationSlug}/mcp-server-connections`);
    const created = await page.request.post(connections, {
      data: {
        displayName: "No mock",
        serverUrl: "https://no-mock.test/mcp",
        authKind: "bearer",
        bearerToken,
      },
    });
    expect(created.status(), await created.text()).toBe(201);
    const { mcpServerConnection } = await created.json();

    // The app reaches the gateway, whose answer is not that of an MCP server.
    const tools = await page.request.get(`${connections}/${mcpServerConnection.id}/tools`);
    expect(tools.status(), await tools.text()).toBe(502);
    const requests = await gatewayRequests("no-mock.test", bearerToken);
    expect(requests.length).toBeGreaterThan(0);
    expect(requests.map((request) => request.status)).toEqual(requests.map(() => NO_MOCK));
  });

  it("blocks a host that is not in the stack", async () => {
    const page = getE2ePage();
    const identity = await loginAsAdmin(page);
    const credentialUrl = e2eUrl(
      `/api/orgs/${identity.organizationSlug}/external-tms-provider-credential`,
    );
    const saved = await page.request.put(credentialUrl, {
      data: {
        providerKind: "smartling",
        displayName: "Smartling",
        secretMaterial: JSON.stringify({ userIdentifier: "e2e", userSecret: randomUUID() }),
      },
    });
    expect(saved.status(), await saved.text()).toBe(200);

    const response = await page.request.post(`${credentialUrl}/smartling/health-check`);

    // The real service would answer that the secret is wrong.
    expect(response.status(), await response.text()).toBe(200);
    expect(await response.json()).toMatchObject({
      externalTmsProviderHealth: { errorCode: "provider_unavailable" },
    });
    expect(await wasBlocked("api.smartling.com")).toBe(true);
  });

  it("passes a worker's calls on to their mock", { timeout: WORKER_TIMEOUT_MS }, async () => {
    const page = getE2ePage();
    const world = await provisionGuidelineWorld(page);
    await seedGuideline(await openKnowledge(page, world), world);

    // The workspace's namespace. Only the guideline worker writes to it: go-svc searches at `/query`.
    const workspace = createHash("sha256").update(world.organizationId).digest("hex");
    const requests = await gatewayRequests("e2e.turbopuffer.com");
    expect(requests).toContainEqual(
      expect.objectContaining({
        method: "POST",
        path: `/v2/namespaces/hyperlocalise-e2e-${workspace}`,
        status: 200,
      }),
    );
  });
});
