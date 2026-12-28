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
/** What people see when a page can't be loaded, such as on a train or just after a deploy. */
import type { Route } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { errorRecoveryMessages as messages } from "@/components/error-recovery/error-recovery.messages";

import { organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { uiText } from "../helpers/ui-text";

const UI = { timeout: 30_000 };

describe("a page that fails to load", () => {
  useE2eBrowser();

  // @journey home.failed
  it(
    "says so inside the workspace, and loads when it is tried again",
    { timeout: 180_000 },
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Page error E2E");
      await openPage(
        page,
        organizationPath(project.organizationSlug, "/projects"),
        "page-projects",
      );

      // The code of the next page does not arrive.
      const isCode = (url: URL) => /\/_next\/static\/.*\.js$/.test(url.pathname);
      const lose = (route: Route) => route.abort("internetdisconnected");
      await page.route(isCode, lose);
      const title = page.getByRole("heading", { name: uiText(messages.title), exact: true });
      try {
        await page.getByRole("link", { name: project.projectName, exact: true }).first().click();
        await title.waitFor(UI);
      } finally {
        await page.unroute(isCode, lose);
      }

      await page.getByRole("button", { name: uiText(messages.tryAgain), exact: true }).click();
      await page
        .getByRole("heading", { name: project.projectName, exact: true })
        .first()
        .waitFor(UI);
      expect(await title.count()).toBe(0);
    },
  );
});
