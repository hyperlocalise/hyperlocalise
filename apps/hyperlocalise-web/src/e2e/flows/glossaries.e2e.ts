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

import { glossariesPageViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/_components/glossaries-page-view.messages";

import { organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, openDialog, openPage, useE2eBrowser } from "../fixtures/browser";
import { uiText } from "../helpers/ui-text";

describe("glossaries", () => {
  useE2eBrowser();

  it("creates a glossary and opens it from the list", async () => {
    const page = getE2ePage();
    const identity = await loginAsAdmin(page);
    const glossaryName = `E2E Glossary ${Date.now()}`;
    const glossariesPath = organizationPath(identity.organizationSlug, "/glossaries");

    await openPage(page, glossariesPath, "page-glossaries");
    const dialog = await openDialog(
      page,
      page.getByRole("button", { name: uiText(glossariesPageViewMessages.createGlossary) }).first(),
      uiText(glossariesPageViewMessages.createDialogTitle),
    );
    await dialog
      .getByPlaceholder(uiText(glossariesPageViewMessages.namePlaceholder))
      .fill(glossaryName);
    await dialog
      .getByRole("button", { name: uiText(glossariesPageViewMessages.createGlossary) })
      .click();
    await dialog.waitFor({ state: "hidden", timeout: 30_000 });

    await openPage(page, glossariesPath, "page-glossaries");
    await page.getByText(glossaryName).first().click();
    await page.waitForURL((url) => /\/glossaries\/[^/]+$/.test(url.pathname), {
      timeout: 30_000,
    });
    await page
      .getByRole("heading", { name: glossaryName })
      .waitFor({ state: "visible", timeout: 30_000 });
  }, 180_000);
});
