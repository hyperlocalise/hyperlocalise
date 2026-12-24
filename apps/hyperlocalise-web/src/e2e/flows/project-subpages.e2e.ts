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
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { jobsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/jobs-page-content.messages";
import { projectBranchesPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/branches/_components/project-branches-page-content.messages";
import { qaProjectMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/qa/qa-project.messages";
import { projectSettingsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/settings/_components/project-settings-page-content.messages";

import { organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { uiText } from "../helpers/ui-text";

type ProjectPage = {
  path: string;
  testId: string;
  action?: MessageDescriptor;
};

const PROJECT_PAGES: ProjectPage[] = [
  { path: "/strings", testId: "content-editor-queue" },
  { path: "/jobs", testId: "page-project-jobs", action: jobsPageContentMessages.createJob },
  {
    path: "/branches",
    testId: "page-project-branches",
    action: projectBranchesPageContentMessages.createAction,
  },
  { path: "/qa", testId: "page-project-qa", action: qaProjectMessages.run },
  { path: "/reports", testId: "page-reports" },
  { path: "/knowledge", testId: "page-guidelines" },
  { path: "/automations", testId: "page-automations" },
];

describe("project sub-pages", () => {
  useE2eBrowser();

  // @journey project.pages
  it("opens strings, jobs, branches, QA, reports, guideline, and automations", async () => {
    const page = getE2ePage();
    const identity = await loginAsAdmin(page);
    const fixture = await provisionNativeProjectFixture(identity);
    const projectPath = (suffix: string) =>
      organizationPath(fixture.organizationSlug, `/projects/${fixture.projectId}${suffix}`);

    for (const { path, testId, action } of PROJECT_PAGES) {
      await openPage(page, projectPath(path), testId);
      if (action) {
        await page
          .getByRole("button", { name: uiText(action), exact: true })
          .first()
          .waitFor({ state: "visible", timeout: 30_000 });
      }
    }
  }, 300_000);

  // @journey project.edit
  it("saves the project description and keeps it after reload", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const identity = await loginAsAdmin(page);
    const fixture = await provisionNativeProjectFixture(identity);
    const settingsPath = organizationPath(
      fixture.organizationSlug,
      `/projects/${fixture.projectId}/settings`,
    );
    const descriptionInput = page.getByLabel(
      uiText(projectSettingsPageContentMessages.descriptionLabel),
      { exact: true },
    );
    const description = `E2E description ${Date.now()}`;

    await openPage(page, settingsPath, "page-project-settings");
    const saveButton = page.getByRole("button", {
      name: uiText(projectSettingsPageContentMessages.saveGeneralSettings),
    });
    await saveButton.waitFor({ state: "visible", timeout: 30_000 });
    await descriptionInput.fill(description);
    await expect.poll(() => saveButton.isEnabled(), { timeout: 10_000 }).toBe(true);

    const saveResponsePromise = page.waitForResponse(
      (response) =>
        response.url().includes(`/projects/${fixture.projectId}`) &&
        ["PATCH", "PUT"].includes(response.request().method()),
    );
    await saveButton.click();
    expect((await saveResponsePromise).ok()).toBe(true);
    // The leave guard blocks reload until the saved values become the new baseline.
    await expect.poll(() => saveButton.isEnabled(), { timeout: 30_000 }).toBe(false);

    await page.reload({ waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.getByTestId("page-project-settings").waitFor({ state: "visible", timeout: 30_000 });
    await expect
      .poll(() => descriptionInput.inputValue(), {
        timeout: 30_000,
      })
      .toBe(description);
  }, 180_000);
});
