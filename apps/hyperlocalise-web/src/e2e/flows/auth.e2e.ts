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

describe("emulator auth", () => {
  useE2eBrowser();

  // @journey people.signin
  it("signs in through AuthKit and opens the organization dashboard", async () => {
    const page = getE2ePage();
    // The one flow that must go through the login form: every other flow sets the session cookie.
    await loginAsAdmin(page, { via: "form" });
    await page.getByTestId("page-dashboard").waitFor({ state: "visible" });
  });
});
