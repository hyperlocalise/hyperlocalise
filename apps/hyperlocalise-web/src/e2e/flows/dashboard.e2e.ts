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

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";

describe("dashboard", () => {
  useE2eBrowser();

  it("shows workspace overview panels for a signed-in admin", async () => {
    const page = getE2ePage();
    await loginAsAdmin(page);

    await page.getByRole("heading", { name: "Overview" }).waitFor({ state: "visible" });
    // Both lists come from go-svc, and are empty in a new workspace.
    await page
      .getByText("No recent activity yet.")
      .waitFor({ state: "visible", timeout: 30_000 });
    await page
      .getByText("No projects yet. Create a project to get started.")
      .waitFor({ state: "visible", timeout: 30_000 });
  });
});
