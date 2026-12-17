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

import { glossariesPageViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/_components/glossaries-page-view.messages";
import { membersPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/members-page-content.messages";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginWithRole,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { uiText } from "../helpers/ui-text";

const ADMIN_ONLY_SETTINGS = [
  "/settings/api-keys",
  "/settings/billing",
  "/settings/webhooks",
  "/settings/activity-logs",
];

describe("role-based access", () => {
  useE2eBrowser();

  it("keeps a translator out of admin settings and hides admin actions", async () => {
    const page = getE2ePage();
    const identity = await loginWithRole(page, "translator");
    const orgPath = (suffix: string) => organizationPath(identity.organizationSlug, suffix);

    for (const suffix of ADMIN_ONLY_SETTINGS) {
      await page.goto(e2eUrl(orgPath(suffix)), { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForURL(
        (url) =>
          url.pathname === "/auth/access-denied" &&
          url.searchParams.get("reason") === "insufficient-permissions",
        { timeout: 30_000 },
      );
      await page.getByTestId("page-access-denied").waitFor({ state: "visible", timeout: 30_000 });
    }

    await openPage(page, orgPath("/settings/members"), "page-members");
    // The current user's row shows "Name · You" in one line, so match the row, not a "You" element.
    await page
      .getByRole("row")
      .filter({ hasText: identity.email })
      .filter({ hasText: `· ${uiText(membersPageContentMessages.youBadge)}` })
      .waitFor({ state: "visible" });
    await waitForSettledPage(page);
    expect(
      await page
        .getByRole("button", { name: uiText(membersPageContentMessages.inviteMember) })
        .count(),
    ).toBe(0);

    await openPage(page, orgPath("/glossaries"), "page-glossaries");
    await waitForSettledPage(page);
    expect(
      await page
        .getByRole("button", { name: uiText(glossariesPageViewMessages.createGlossary) })
        .count(),
    ).toBe(0);
  }, 180_000);

  it("lets a localization manager open workspace settings", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const identity = await loginWithRole(page, "localization_manager");
    const orgPath = (suffix: string) => organizationPath(identity.organizationSlug, suffix);

    await openPage(page, orgPath("/settings/members"), "page-members");
    await page
      .getByRole("button", { name: uiText(membersPageContentMessages.inviteMember) })
      .waitFor({ state: "visible" });

    await openPage(page, orgPath("/glossaries"), "page-glossaries");
    await page
      .getByRole("button", { name: uiText(glossariesPageViewMessages.createGlossary) })
      .first()
      .waitFor({
        state: "visible",
      });
  }, 180_000);
});
