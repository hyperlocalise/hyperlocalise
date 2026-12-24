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

import { overviewStateMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/dashboard/_components/overview-state.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { uiText } from "../helpers/ui-text";

describe("dashboard", () => {
  useE2eBrowser();

  // @journey home.overview
  it("shows workspace overview panels for a signed-in admin", async () => {
    const page = getE2ePage();
    await loginAsAdmin(page);

    await page.getByTestId("page-dashboard").waitFor({ state: "visible" });
    // A new workspace has no project, so go-svc's summary turns the overview into its first steps.
    const waitForText = (text: string) =>
      page.getByText(text).waitFor({ state: "visible", timeout: 30_000 });
    await waitForText(uiText(overviewStateMessages.setupLabel));
    await waitForText(uiText(overviewStateMessages.projectStepTitle));
  });
});
