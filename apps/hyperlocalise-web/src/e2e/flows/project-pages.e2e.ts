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

import { projectOverviewFocusMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/project-overview-focus.messages";
import { projectFilesPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files-page-content.messages";
import { projectFilesEmptyMessages } from "@/packages/files/browsing-files/project-files-empty.messages";
import { issueSheetCreateIssueDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/_components/issue-sheet-create-issue-dialog.messages";
import { issueSheetPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/_components/issue-sheet-page-content.messages";
import { updateAnnouncerMessages } from "@/components/app-shell/update-announcer/update-announcer.messages";

import { e2eUrl, organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { uiText } from "../helpers/ui-text";

describe("project pages", () => {
  useE2eBrowser();

  // @journey project.pages > query.raise
  it("shows empty overview and files, then creates an issue from Queries", async () => {
    const page = getE2ePage();
    const identity = await loginAsAdmin(page);
    const fixture = await provisionNativeProjectFixture(identity);
    const projectPath = (suffix: string) =>
      organizationPath(fixture.organizationSlug, `/projects/${fixture.projectId}${suffix}`);

    await page.goto(e2eUrl(projectPath("")), {
      waitUntil: "domcontentloaded",
      timeout: 60_000,
    });
    await page
      .locator('[data-slot="breadcrumb"]')
      .getByText(fixture.projectName, { exact: true })
      .waitFor({ state: "visible", timeout: 30_000 });
    await page
      .getByText(uiText(projectOverviewFocusMessages.addSourceFiles), { exact: true })
      .waitFor({ state: "visible", timeout: 30_000 });

    await page.goto(e2eUrl(projectPath("/files")), {
      waitUntil: "domcontentloaded",
      timeout: 60_000,
    });
    await page
      .getByRole("button", { name: uiText(projectFilesPageContentMessages.addFiles) })
      .waitFor({ state: "visible", timeout: 30_000 });
    await page
      .getByText(uiText(projectFilesEmptyMessages.noFilesYet))
      .waitFor({ state: "visible" });

    const issueTitle = `E2E issue ${Date.now()}`;
    await page.goto(e2eUrl(projectPath("/issue-sheet")), {
      waitUntil: "domcontentloaded",
      timeout: 60_000,
    });
    const updateAnnouncerDismiss = page.getByRole("button", {
      name: uiText(updateAnnouncerMessages.notNow),
    });
    if (await updateAnnouncerDismiss.isVisible()) {
      await updateAnnouncerDismiss.click();
    }
    await page
      .getByRole("button", { name: uiText(issueSheetPageContentMessages.issue), exact: true })
      .waitFor({ state: "visible", timeout: 30_000 });
    await page
      .getByRole("button", { name: uiText(issueSheetPageContentMessages.issue), exact: true })
      .click();
    await page
      .getByRole("dialog", { name: uiText(issueSheetCreateIssueDialogMessages.title) })
      .waitFor({ state: "visible" });
    await page.getByLabel(uiText(issueSheetCreateIssueDialogMessages.titleLabel)).fill(issueTitle);

    const createResponsePromise = page.waitForResponse(
      (response) =>
        response.url().includes("/issue-sheet") &&
        response.request().method() === "POST" &&
        response.ok(),
    );
    await page
      .getByRole("button", { name: uiText(issueSheetCreateIssueDialogMessages.submit) })
      .click();
    await createResponsePromise;

    await page.getByText(issueTitle).waitFor({ state: "visible", timeout: 30_000 });
  }, 180_000);
});
