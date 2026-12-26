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
 * An admin sets up single sign-on and user sync for their company on Sign-in & user sync. The setup
 * itself happens on pages of WorkOS, which are not part of the stack: a stand-in page answers for
 * them, and the emulator's test controls do what the admin would do there. auth.e2e.ts tests how
 * people then sign in.
 */
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { signInMessages as messages } from "@/packages/workspace/setting-up-sign-in/sign-in.messages";
import type { SignInStep } from "@/packages/workspace/setting-up-sign-in/sign-in-setup";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import { setWorkspacePlan } from "../helpers/billing";
import {
  addCompanyDomain,
  addConnection,
  connectDirectory,
  switchConnection,
  verifyCompanyDomain,
} from "../helpers/emulator-client";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { localIds } from "../helpers/library-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 180_000;
const UI_TIMEOUT_MS = 30_000;
const SETUP_PAGE = "Set up your company";

/** The parts of the page, and what WorkOS calls the setup page of each. */
const PARTS = [
  {
    step: "domains",
    intent: "domain_verification",
    title: messages.domainsTitle,
    add: messages.domainsAdd,
    empty: messages.domainsEmpty,
  },
  {
    step: "single_sign_on",
    intent: "sso",
    title: messages.singleSignOnTitle,
    add: messages.singleSignOnAdd,
    empty: messages.singleSignOnEmpty,
  },
  {
    step: "user_sync",
    intent: "dsync",
    title: messages.userSyncTitle,
    add: messages.userSyncAdd,
    empty: messages.userSyncEmpty,
  },
] as const satisfies readonly { step: SignInStep; [detail: string]: unknown }[];

function openSignIn(page: Page, { organizationSlug }: EmulatorIdentity) {
  return openPage(page, organizationPath(organizationSlug, "/settings/sign-in"), "page-sign-in");
}

/** Waits until the page lists exactly these, in the order of its parts: a name and how far it is. */
async function expectSetup(page: Page, expected: readonly (readonly [string, string])[]) {
  const items = page.getByTestId("page-sign-in").getByRole("listitem");
  await items.first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  const shown = await items.allInnerTexts();
  expect(shown.map((text) => text.split("\n").map((part) => part.trim()))).toEqual(expected);
}

describe("a company's own sign-in", () => {
  useE2eBrowser();

  // @journey people.sso
  it(
    "lets an admin on Enterprise set up a domain, single sign-on and user sync, and see how far each is",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const { workosOrganizationId } = admin;
      const askForSetupPage = (person: EmulatorIdentity) =>
        requestAs({ identity: person }, "POST", "/sign-in/portal-link", { step: "single_sign_on" });

      // Growth does not have it. The page says so, and the API holds to it.
      await openSignIn(page, admin);
      await page
        .getByText(uiText(messages.enterpriseTitle), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await page.getByRole("link", { name: uiText(messages.contactSales) }).waitFor();
      expect(await askForSetupPage(admin)).toMatchObject({
        status: 403,
        body: { error: "enterprise_plan_required" },
      });

      await setWorkspacePlan((await localIds(admin)).organizationId, "enterprise");
      await page.route("**/portal/**", (route) =>
        route.fulfill({ contentType: "text/html", body: `<h1>${SETUP_PAGE}</h1>` }),
      );
      for (const { intent, title, add, empty } of PARTS) {
        await openSignIn(page, admin);
        const part = page
          .locator("section")
          .filter({ has: page.getByRole("heading", { name: uiText(title), exact: true }) });
        await part.getByText(uiText(empty), { exact: true }).waitFor({ state: "visible" });
        await part.getByRole("button", { name: uiText(add), exact: true }).click();
        await page
          .getByRole("heading", { name: SETUP_PAGE })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(new URL(page.url()).pathname).toBe(`/portal/${intent}/${workosOrganizationId}`);
      }

      // The admin starts on all three, and comes back before everything works.
      const domain = `company-${randomUUID().slice(0, 8)}.test`;
      await addCompanyDomain(workosOrganizationId, domain);
      const connectionId = await addConnection(workosOrganizationId, domain);
      await openSignIn(page, admin);
      const { organizationName } = admin;
      const pending = uiText(messages.statusPending);
      await expectSetup(page, [
        [domain, pending],
        [organizationName, pending],
      ]);

      await verifyCompanyDomain(workosOrganizationId, domain);
      await switchConnection(connectionId, "on");
      await connectDirectory(workosOrganizationId);
      await openSignIn(page, admin);
      const connected = uiText(messages.statusConnected);
      await expectSetup(page, [
        [domain, uiText(messages.statusVerified)],
        [organizationName, connected],
        [`${organizationName} directory`, connected],
      ]);
      for (const { title } of PARTS) {
        await page
          .getByRole("button", {
            name: uiText(messages.manageLabel, { name: uiText(title) }),
            exact: true,
          })
          .waitFor({ state: "visible" });
      }

      // The identity provider stops answering, which the admin sees here first.
      await switchConnection(connectionId, "off");
      await openSignIn(page, admin);
      await expectSetup(page, [
        [domain, uiText(messages.statusVerified)],
        [organizationName, uiText(messages.statusProblem)],
        [`${organizationName} directory`, connected],
      ]);

      // Only admins may change how everyone signs in.
      const manager = await provisionWorkspaceMember(admin, "localization_manager");
      expect((await askForSetupPage(manager)).status).toBe(403);
      expect((await requestAs({ identity: manager }, "GET", "/sign-in")).status).toBe(403);
    },
    TEST_TIMEOUT_MS,
  );
});
