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
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { billingSettingsContentMessages } from "@/packages/workspace/viewing-billing/billing.messages";
import { planUsageSummaryMessages } from "@/components/billing/plan-usage-summary.messages";
import { chatDockMessages } from "@/components/app-shell/chat-dock/chat-dock.messages";
import { planLimitMessages } from "@/components/ui/plan-limit.messages";
import {
  AUTUMN_API_PATH_PREFIX,
  ORGANIZATION_SLUG_HEADER,
} from "@/lib/billing/autumn-public-config";

import { e2eUrl, organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import { readSubscription, setWorkspacePlan, spendAllowanceDownTo } from "../helpers/billing";
import { signInMember } from "../helpers/content-editor-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import { createApiKey, publicApiJson, publicApiRequest } from "../helpers/public-api";
import { uiPattern, uiText } from "../helpers/ui-text";

const UI_TIMEOUT_MS = 30_000;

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

async function openBilling(page: Page, identity: EmulatorIdentity) {
  await openPage(
    page,
    organizationPath(identity.organizationSlug, "/settings/billing"),
    "page-billing",
  );
}

/** The card of the workspace's own plan. The plans' names are the Autumn mock's. */
const planCard = (page: Page) => page.getByTestId("billing-plan-card");

/** A plan in the list of plans to choose from. */
const planOffer = (page: Page, name: string) =>
  page.getByTestId("billing-plan-offer").filter({ has: page.getByText(name, { exact: true }) });

/** A button of the Billing page. */
const billingButton = (page: Page, name: keyof typeof billingSettingsContentMessages) =>
  page
    .getByTestId("page-billing")
    .getByRole("button", { name: uiText(billingSettingsContentMessages[name]), exact: true });

/** Waits until the plan card says that the plan ends, or no longer says so. */
async function waitForCanceling(page: Page, canceling: boolean) {
  await planCard(page)
    .getByText(uiText(billingSettingsContentMessages.statusCanceling), { exact: true })
    .waitFor({ state: canceling ? "visible" : "hidden", timeout: UI_TIMEOUT_MS });
  // The card has loaded: it says until when the workspace has the plan, or when it renews.
  await planCard(page)
    .getByText(
      uiPattern(billingSettingsContentMessages[canceling ? "accessUntilDate" : "renewsDate"]),
    )
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** Creates a project as this person, and returns the status of the answer. */
async function createProject(identity: EmulatorIdentity, name: string) {
  const { status } = await requestAs({ identity }, "POST", "/projects", {
    name,
    sourceLocale: "en-US",
    targetLocales: ["fr-FR"],
  });
  return status;
}

describe("billing", () => {
  useE2eBrowser();

  it("shows the workspace's plan and usage", async () => {
    const { page, identity } = await provisionWorkspace();

    await openPage(
      page,
      organizationPath(identity.organizationSlug, "/settings/billing"),
      "page-billing",
    );
    // "Growth" is the plan's name in the Autumn mock.
    await page
      .getByTestId("billing-plan-card")
      .getByText("Growth", { exact: true })
      .waitFor({ state: "visible", timeout: 30_000 });
    const billing = page.getByTestId("page-billing");
    for (const message of [
      billingSettingsContentMessages.workspaceLimits,
      billingSettingsContentMessages.featureTranslationJobs,
    ]) {
      await billing
        .getByText(uiText(message), { exact: true })
        .first()
        .waitFor({ state: "visible", timeout: 30_000 });
    }
  }, 120_000);

  it("offers AI chat on Growth and an upgrade on Free", async () => {
    const { page, identity, project } = await provisionWorkspace();
    const chatUrl = e2eUrl(organizationPath(identity.organizationSlug, "/inbox/new"));
    const composer = page.getByPlaceholder(uiText(chatDockMessages.emptyComposer));

    await page.goto(chatUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await composer.waitFor({ state: "visible", timeout: 30_000 });

    await setWorkspacePlan(project.organizationId, "free");
    await page.goto(chatUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page
      .getByText(uiText(planLimitMessages.changePlan), { exact: true })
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

  it("moves a Free workspace to the plan that its admin chooses, with that plan's limits", async () => {
    const { page, identity, project } = await provisionWorkspace();
    await setWorkspacePlan(project.organizationId, "free");
    expect(await createProject(identity, "Refused project")).toBe(409);

    await openBilling(page, identity);
    await planCard(page)
      .getByText("Free", { exact: true })
      .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    // The one seat and the one project of the plan are both taken.
    const full = page
      .getByTestId("page-billing")
      .getByText(uiText(planLimitMessages.noneShort, { limit: 1 }), { exact: true });
    await full.first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    expect(await full.count()).toBe(2);

    const select = { name: uiText(billingSettingsContentMessages.selectPlan), exact: true };
    expect(await planOffer(page, "Free").getByRole("button", select).count()).toBe(0);
    await planOffer(page, "Growth").getByRole("button", select).click();

    await planCard(page)
      .getByText("Growth", { exact: true })
      .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    await planOffer(page, "Growth")
      .getByText(uiText(billingSettingsContentMessages.currentPlan), { exact: true })
      .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    await full.first().waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
    expect(await readSubscription(project.organizationId)).toEqual({
      planId: "growth",
      canceledAt: null,
    });
    expect(await createProject(identity, "Second project")).toBe(201);
  }, 180_000);

  it("shows Enterprise its AI usage over its credit, and has people contact us to start, change or end it", async () => {
    const { page, identity, project } = await provisionWorkspace();
    const { organizationId } = project;

    await openBilling(page, identity);
    await planOffer(page, "Enterprise")
      .getByRole("link", { name: uiText(billingSettingsContentMessages.contactSales) })
      .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    const response = await page.request.post(e2eUrl(`${AUTUMN_API_PATH_PREFIX}/attach`), {
      headers: { [ORGANIZATION_SLUG_HEADER]: identity.organizationSlug },
      data: { planId: "enterprise" },
    });
    expect(response.status()).toBe(400);
    expect(await response.json()).toMatchObject({ error: "enterprise_needs_contract" });
    expect(await readSubscription(organizationId)).toMatchObject({ planId: "growth" });

    await setWorkspacePlan(organizationId, "enterprise");
    // Uses more than the plan's credit.
    await spendAllowanceDownTo(organizationId, "ai_tokens", -12.5);
    await openBilling(page, identity);
    await page
      .getByTestId("page-billing")
      .getByText(uiPattern(billingSettingsContentMessages.aiCreditOverage))
      .filter({ hasText: "12.50" })
      .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    // The footer of every page says so too.
    await page
      .getByRole("contentinfo")
      .getByRole("button", { name: uiText(planUsageSummaryMessages.aiCreditLabel) })
      .click();
    await page
      .getByRole("dialog")
      .getByText(uiPattern(planUsageSummaryMessages.creditOverage))
      .filter({ hasText: "12.50" })
      .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    await page.keyboard.press("Escape");

    const contactUs = { name: uiText(billingSettingsContentMessages.contactSales) };
    await planCard(page).getByRole("link", contactUs).waitFor({ state: "visible" });
    await planOffer(page, "Growth").getByRole("link", contactUs).waitFor({ state: "visible" });
    expect(await billingButton(page, "cancelAtPeriodEnd").count()).toBe(0);
    expect(await billingButton(page, "selectPlan").count()).toBe(0);
    const before = await readSubscription(organizationId);
    for (const [route, data] of [
      ["attach", { planId: "growth" }],
      ["updateSubscription", { planId: "enterprise", cancelAction: "cancel_end_of_cycle" }],
    ] as const) {
      const change = await page.request.post(e2eUrl(`${AUTUMN_API_PATH_PREFIX}/${route}`), {
        headers: { [ORGANIZATION_SLUG_HEADER]: identity.organizationSlug },
        data,
      });
      expect(change.status(), route).toBe(400);
      expect(await change.json(), route).toMatchObject({ error: "enterprise_needs_contract" });
    }
    expect(await readSubscription(organizationId)).toEqual(before);
  }, 180_000);

  it("cancels a plan at the end of its period, and restores it", async () => {
    const { page, identity, project } = await provisionWorkspace();
    const { organizationId } = project;

    await openBilling(page, identity);
    await waitForCanceling(page, false);
    await billingButton(page, "cancelAtPeriodEnd").click();
    await waitForCanceling(page, true);
    expect(await readSubscription(organizationId)).toEqual({
      planId: "growth",
      canceledAt: expect.any(Number),
    });

    // The page still says so when it opens again, and the plan's limits hold until the period ends.
    await openBilling(page, identity);
    await waitForCanceling(page, true);
    expect(await billingButton(page, "cancelAtPeriodEnd").count()).toBe(0);
    expect(await createProject(identity, "Second project")).toBe(201);

    await billingButton(page, "restoreSubscription").click();
    await waitForCanceling(page, false);
    expect(await readSubscription(organizationId)).toEqual({
      planId: "growth",
      canceledAt: null,
    });
    await openBilling(page, identity);
    await waitForCanceling(page, false);
    expect(await billingButton(page, "restoreSubscription").count()).toBe(0);
  }, 180_000);

  it("shows a localization manager the plan, and lets them change nothing", async () => {
    const { page, identity, project } = await provisionWorkspace();
    await signInMember(page, identity, "localization_manager");

    await openBilling(page, identity);
    await waitForCanceling(page, false);
    await planCard(page).getByText("Growth", { exact: true }).waitFor({ state: "visible" });
    await page
      .getByTestId("page-billing")
      .getByText(uiText(billingSettingsContentMessages.viewOnly))
      .waitFor({ state: "visible" });
    await planOffer(page, "Free").waitFor({ state: "visible" });
    for (const name of [
      "manageBilling",
      "viewAllInvoices",
      "cancelAtPeriodEnd",
      "restoreSubscription",
      "selectPlan",
    ] as const) {
      expect(await billingButton(page, name).count(), name).toBe(0);
    }

    // Nor through the API that the admin's page calls.
    const before = await readSubscription(project.organizationId);
    for (const [route, data] of [
      ["attach", { planId: "free" }],
      ["updateSubscription", { planId: "growth", cancelAction: "cancel_end_of_cycle" }],
      ["openCustomerPortal", {}],
    ] as const) {
      const response = await page.request.post(e2eUrl(`${AUTUMN_API_PATH_PREFIX}/${route}`), {
        headers: { [ORGANIZATION_SLUG_HEADER]: identity.organizationSlug },
        data,
      });
      expect(response.status(), route).toBe(403);
      expect(await response.json(), route).toMatchObject({ error: "billing_write_forbidden" });
    }
    expect(await readSubscription(project.organizationId)).toEqual(before);
  }, 180_000);
});
