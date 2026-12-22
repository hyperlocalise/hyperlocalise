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
 * The mock gateway, docker/mock-gateway-e2e: the web app, go-svc and a worker Lambda each reach it at
 * a service's real HTTPS address, with the app's own address checks on. Contentful and GitLab have no
 * mock yet, so those calls are refused. When one gets a mock, move its case to that service's flow.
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
    const accessToken = `CFPAT-${randomUUID()}`;

    const response = await page.request.post(
      e2eUrl(`/api/orgs/${identity.organizationSlug}/contentful-connections/discover`),
      { data: { spaceId: "e2e-space", accessToken } },
    );

    expect(response.status(), await response.text()).toBe(400);
    expect(await response.json()).toMatchObject({
      error: "contentful_discovery_request_failed",
      message: expect.stringContaining("no mock for GET https://api.contentful.com/"),
    });
    const requests = await gatewayRequests("api.contentful.com", accessToken);
    expect(requests.length).toBeGreaterThan(0);
    expect(requests.map((request) => request.status)).toEqual(requests.map(() => NO_MOCK));
  });

  it("answers go-svc, which refuses private addresses", async () => {
    const page = getE2ePage();
    const identity = await loginAsAdmin(page);
    const accessToken = `glpat-${randomUUID()}`;

    const response = await page.request.post(
      e2eUrl(`/api/orgs/${identity.organizationSlug}/gitlab/connections`),
      { data: { serverUrl: "https://gitlab.com", accessToken } },
    );

    expect(response.status(), await response.text()).toBe(400);
    expect(await response.json()).toMatchObject({ error: "gitlab_server_unreachable" });
    // go-svc makes every GitLab call, after its own check of the address. The app asks for several
    // things at once and stops at the first failure, so any of them may be the one that arrived.
    const requests = await gatewayRequests("gitlab.com", accessToken);
    expect(requests).toContainEqual(
      expect.objectContaining({
        path: expect.stringMatching(/^\/api\/v4\//),
        userAgent: "hyperlocalise-go-svc/gitlab-egress",
        status: NO_MOCK,
      }),
    );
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
