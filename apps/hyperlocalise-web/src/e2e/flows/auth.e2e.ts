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

import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { e2eUrl, organizationDashboardPath } from "../constants";
import {
  completeEmulatorLogin,
  getE2ePage,
  loginAsAdmin,
  provisionWorkspaceIdentity,
  provisionWorkspaceMember,
  submitEmulatorLogin,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  createEmulatorWorkosClient,
  requireSingleSignOn,
  switchConnection,
} from "../helpers/emulator-client";
import type { EmulatorIdentity } from "../helpers/emulator-identity";

const TEST_TIMEOUT_MS = 180_000;
const UI_TIMEOUT_MS = 30_000;

/** The emulator's stand-in for the sign-in page of a company's identity provider. */
function identityProviderPage(page: Page) {
  return page.getByRole("heading", { name: "SSO Login", exact: true });
}

/** Opens a workspace's dashboard as the person who is signed in. */
async function expectWorkspaceOpen(page: Page, { organizationSlug }: EmulatorIdentity) {
  await page.waitForURL((url) => url.origin === new URL(e2eUrl("/")).origin, {
    timeout: UI_TIMEOUT_MS,
  });
  await page.goto(e2eUrl(organizationDashboardPath(organizationSlug)));
  await page.getByTestId("page-dashboard").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** How each session of a person began, such as "sso". */
async function sessionMethods({ workosUserId }: EmulatorIdentity) {
  const sessions = await createEmulatorWorkosClient().userManagement.listSessions(workosUserId);
  return sessions.data.map(({ authMethod }) => authMethod);
}

describe("emulator auth", () => {
  useE2eBrowser();

  // @journey people.signin
  it("signs in through AuthKit and opens the organization dashboard", async () => {
    const page = getE2ePage();
    // The one flow that must go through the login form: every other flow sets the session cookie.
    await loginAsAdmin(page, { via: "form" });
    await page.getByTestId("page-dashboard").waitFor({ state: "visible" });
  });

  // @journey people.signin.sso
  it(
    "sends a company's own people to its identity provider, and nobody else",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const domain = `company-${randomUUID().slice(0, 8)}.test`;
      const employee = await provisionWorkspaceIdentity("admin", { emailDomain: domain });
      const freelancer = await provisionWorkspaceMember(employee, "translator");
      const connectionId = await requireSingleSignOn(employee.workosOrganizationId, domain);

      // The email address is enough to know where to send them.
      await completeEmulatorLogin(page, employee.email);
      await identityProviderPage(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await submitEmulatorLogin(page, employee.email);
      await expectWorkspaceOpen(page, employee);
      expect(await sessionMethods(employee)).toEqual(["sso"]);

      // A freelancer in the same workspace has no account at the company.
      await page.context().clearCookies();
      await completeEmulatorLogin(page, freelancer.email);
      expect(await identityProviderPage(page).count()).toBe(0);
      await expectWorkspaceOpen(page, freelancer);
      expect(await sessionMethods(freelancer)).not.toContain("sso");

      // When the company switches the connection off, its people are told, and stay signed out.
      await switchConnection(connectionId, "off");
      await page.context().clearCookies();
      await completeEmulatorLogin(page, employee.email);
      await submitEmulatorLogin(page, employee.email);
      await page.waitForURL((url) => url.pathname === "/auth/access-denied", {
        timeout: UI_TIMEOUT_MS,
      });
      await page
        .getByTestId("page-access-denied")
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await page.goto(e2eUrl(organizationDashboardPath(employee.organizationSlug)));
      await page
        .locator('input[name="email"]')
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await sessionMethods(employee)).toEqual(["sso"]);

      await switchConnection(connectionId, "on");
      await completeEmulatorLogin(page, employee.email);
      await submitEmulatorLogin(page, employee.email);
      await expectWorkspaceOpen(page, employee);
      expect(await sessionMethods(employee)).toEqual(["sso", "sso"]);
    },
    TEST_TIMEOUT_MS,
  );
});
