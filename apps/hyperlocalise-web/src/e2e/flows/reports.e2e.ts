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

import { contributorsTabMessages } from "@/components/reports/contributors-tab.messages";
import { reportsPageMessages } from "@/components/reports/reports-page.messages";
import { timeTabMessages } from "@/components/reports/time-tab.messages";

import { e2eUrl, organizationPath } from "../constants";
import { getE2ePage, loginWithRole, useE2eBrowser, waitForSettledPage } from "../fixtures/browser";
import { uiText } from "../helpers/ui-text";

/**
 * Reports reads from go-svc, which must be reachable at NEXT_PUBLIC_API_BASE_URL. `e2e/e2e.env`
 * turns these on; set E2E_REPORTS_ENABLED=0 to skip them when go-svc is not running.
 */
const reportsEnabled = process.env.E2E_REPORTS_ENABLED === "1";

describe.skipIf(!reportsEnabled)("reports", () => {
  useE2eBrowser();

  // @journey report.words
  it("shows an admin every tab, the Contributors report and its CSV", async () => {
    const page = getE2ePage();
    const identity = await loginWithRole(page, "admin");
    await page.goto(e2eUrl(organizationPath(identity.organizationSlug, "/reports")), {
      waitUntil: "domcontentloaded",
      timeout: 60_000,
    });
    const tabs = page.getByRole("tab");
    await tabs.first().waitFor({ state: "visible", timeout: 60_000 });
    expect(await tabs.allTextContents()).toEqual(
      [
        reportsPageMessages.groupOverview,
        reportsPageMessages.groupOutput,
        reportsPageMessages.groupPeople,
        reportsPageMessages.groupMoney,
      ].map((message) => uiText(message)),
    );

    // People opens on Contributors, its first report.
    await page.getByRole("tab", { name: uiText(reportsPageMessages.groupPeople) }).click();
    await page.waitForURL((url) => url.searchParams.get("tab") === "contributors");
    await waitForSettledPage(page);
    // A new workspace has no work yet: the empty state, or the table once it has some.
    await page
      .getByText(uiText(contributorsTabMessages.noContributors))
      .or(page.getByRole("table", { name: uiText(contributorsTabMessages.tableLabel) }))
      .first()
      .waitFor({ state: "visible", timeout: 30_000 });

    const download = page.waitForEvent("download", { timeout: 60_000 });
    await page.getByRole("button", { name: uiText(reportsPageMessages.downloadCsv) }).click();
    expect((await download).suggestedFilename()).toBe("contributors.csv");
  }, 240_000);

  // @journey report.words.own
  it("shows a translator only their own time and work", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const identity = await loginWithRole(page, "translator");
    await page.goto(e2eUrl(organizationPath(identity.organizationSlug, "/reports?tab=costs")), {
      waitUntil: "domcontentloaded",
      timeout: 60_000,
    });
    // Their reports form one group, which shows no tabs: only the reports to choose from.
    const views = page
      .getByRole("radiogroup", { name: uiText(reportsPageMessages.viewsLabel) })
      .getByRole("radio");
    await views.first().waitFor({ state: "visible", timeout: 60_000 });
    expect(await views.allTextContents()).toEqual([
      uiText(reportsPageMessages.tabTime),
      uiText(reportsPageMessages.tabContributors),
    ]);
    expect(await page.getByRole("tab").count()).toBe(0);
    await page
      .getByRole("button", { name: uiText(timeTabMessages.logTime) })
      .waitFor({ state: "visible" });

    await views.filter({ hasText: uiText(reportsPageMessages.tabContributors) }).click();
    await page.getByText(uiText(contributorsTabMessages.ownWorkOnly)).waitFor({ state: "visible" });
    expect(await page.getByText(uiText(contributorsTabMessages.spent)).count()).toBe(0);
  }, 240_000);
});
