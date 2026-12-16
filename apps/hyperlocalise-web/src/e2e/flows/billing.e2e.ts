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
import { describe, expect, it } from "vite-plus/test";

import { e2eUrl, organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, openPageWithHeading, useE2eBrowser } from "../fixtures/browser";
import { setWorkspacePlan } from "../helpers/billing";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { createApiKey, publicApiJson, publicApiRequest } from "../helpers/public-api";

async function provisionWorkspace() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Billing E2E");
  return { page, identity, project };
}

function postJson(body: unknown): RequestInit {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

describe("billing", () => {
  useE2eBrowser();

  it("shows the workspace's plan and usage", async () => {
    const { page, identity } = await provisionWorkspace();

    await openPageWithHeading(
      page,
      organizationPath(identity.organizationSlug, "/settings/billing"),
      "Billing",
    );
    const main = page.getByRole("main");
    for (const text of ["Growth", "Current plan", "Workspace limits", "Translation jobs"]) {
      await main
        .getByText(text, { exact: true })
        .first()
        .waitFor({ state: "visible", timeout: 30_000 });
    }
  }, 120_000);

  it("offers AI chat on Growth and an upgrade on Free", async () => {
    const { page, identity, project } = await provisionWorkspace();
    const chatUrl = e2eUrl(organizationPath(identity.organizationSlug, "/inbox/new"));
    const composer = page.getByPlaceholder("Ask Hyperlocalise…");

    await page.goto(chatUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await composer.waitFor({ state: "visible", timeout: 30_000 });

    await setWorkspacePlan(project.organizationId, "free");
    await page.goto(chatUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page
      .getByText("Upgrade plan", { exact: true })
      .first()
      .waitFor({ state: "visible", timeout: 30_000 });
    expect(await composer.count()).toBe(0);
  }, 180_000);

  it("limits a Free workspace's API to its plan, until it upgrades", async () => {
    const { page, identity, project } = await provisionWorkspace();
    const { secret } = await createApiKey(page, identity);
    await setWorkspacePlan(project.organizationId, "free");

    const newProject = postJson({
      name: "Second project",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    });
    const aiJob = postJson({
      type: "string",
      projectId: project.projectId,
      stringInput: { sourceText: "Save", sourceLocale: "en-US", targetLocales: ["fr-FR"] },
    });
    expect(await publicApiJson(secret, "/v1/projects", 403, newProject)).toMatchObject({
      error: "workspace_resource_limit_reached",
    });
    expect(await publicApiJson(secret, "/v1/jobs", 403, aiJob)).toMatchObject({
      error: "ai_features_required",
    });
    expect(await publicApiJson(secret, "/v1/queries", 403)).toMatchObject({
      error: "feature_unavailable",
    });

    await setWorkspacePlan(project.organizationId, "growth");
    expect((await publicApiRequest(secret, "/v1/projects", newProject)).status).toBe(201);
    expect((await publicApiRequest(secret, "/v1/jobs", aiJob)).status).toBe(201);
  }, 180_000);

  it("lists Queries through public-api on Growth", async () => {
    const { page, identity } = await provisionWorkspace();
    const { secret } = await createApiKey(page, identity);

    expect(await publicApiJson(secret, "/v1/queries")).toMatchObject({ queries: [] });
  }, 120_000);
});
