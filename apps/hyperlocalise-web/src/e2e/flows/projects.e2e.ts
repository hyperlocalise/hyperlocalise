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

import { projectDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/_components/project-dialog.messages";
import { projectsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/_components/projects-page-content.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { uiText } from "../helpers/ui-text";

describe("projects", () => {
  useE2eBrowser();

  // @journey project.create
  it("creates a native localization project from the projects page", async () => {
    const page = getE2ePage();
    const projectName = `E2E Project ${Date.now()}`;

    await loginAsAdmin(page);
    await page.locator('[data-slot="sidebar"] a[href$="/projects"]').click();

    await page
      .getByRole("button", { name: uiText(projectsPageContentMessages.createProject) })
      .click();
    await page
      .getByRole("heading", { name: uiText(projectsPageContentMessages.createProjectTitle) })
      .waitFor({ state: "visible" });

    await page
      .getByRole("textbox", { name: uiText(projectDialogMessages.nameLabel) })
      .fill(projectName);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: uiText(projectDialogMessages.createProject) })
      .click();

    await page.getByText(projectName).waitFor({ state: "visible" });
  });
});
