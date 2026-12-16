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
import { describe, it } from "vite-plus/test";

import { dashboardPageViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/dashboard/_components/dashboard-page-view.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { uiText } from "../helpers/ui-text";

describe("dashboard", () => {
  useE2eBrowser();

  it("shows workspace overview panels for a signed-in admin", async () => {
    const page = getE2ePage();
    await loginAsAdmin(page);

    await page.getByTestId("page-dashboard").waitFor({ state: "visible" });
    // Both lists come from go-svc, and are empty in a new workspace.
    const waitForText = (text: string) =>
      page.getByText(text).waitFor({ state: "visible", timeout: 30_000 });
    await waitForText(uiText(dashboardPageViewMessages.activityEmpty));
    await waitForText(uiText(dashboardPageViewMessages.projectsEmpty));
  });
});
