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
/*
 * Finding the way back: the button to the page someone came from, and lists that open as they were
 * left, by the path, by that button and by the browser's own Back.
 */
import type { Locator, Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { appShellBreadcrumbMessages } from "@/components/app-shell/app-shell-breadcrumb.messages";
import { workspaceListHeaderMessages } from "@/components/workspace-list-header.messages";
import { jobsViewSwitchMessages } from "@/packages/jobs/tracking-jobs/jobs-view-switch.messages";

import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { seedGlossary } from "../helpers/library-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { searchBox } from "../helpers/jobs-list-toolbar";
import { openMyJobs, seedMyJobs } from "../helpers/my-jobs-fixture";
import { organizationPath } from "../constants";
import { uiText } from "../helpers/ui-text";

const UI_TIMEOUT_MS = 30_000;
const TEST_TIMEOUT_MS = 240_000;

/** An admin with a list of jobs that is longer than the window, and that are all theirs. */
async function signInWithJobs() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Way back E2E");
  const titles = Array.from({ length: 40 }, (_, index) => `Batch ${index + 10}`);
  await seedMyJobs(
    project,
    [...titles, "Other work"].map((title, index) => ({
      title,
      status: "waiting_for_review",
      step: "edit",
      makerUserId: project.userId,
      ownerUserId: project.userId,
      updatedDaysAgo: index / 100,
    })),
  );
  return {
    page,
    project,
    jobsPath: organizationPath(project.organizationSlug, `/projects/${project.projectId}/jobs`),
  };
}

function path(page: Page) {
  return page.locator("[data-slot=breadcrumb]");
}

/** The button before the path. A narrow window has another one, which is hidden here. */
function wayBack(page: Page, name: string) {
  return path(page)
    .getByRole("link", { name: uiText(appShellBreadcrumbMessages.backTo, { name }), exact: true })
    .filter({ visible: true });
}

function scrollTop(page: Page) {
  return page.locator("[data-page-scroll]").evaluate((area) => Math.round(area.scrollTop));
}

/** Scrolls to a row in the middle of the list and opens it. Returns where the list was. */
async function openRowFarDown(page: Page, link: Locator) {
  await link.evaluate((element) => element.scrollIntoView({ block: "center" }));
  await expect.poll(() => scrollTop(page)).toBeGreaterThan(200);
  const top = await scrollTop(page);
  await link.click();
  return top;
}

/** The row that was opened has the focus and can be seen, also in a board's own columns. */
async function expectRowAsLeft(link: Locator) {
  await link.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  await expect
    .poll(() => link.evaluate((element) => element === document.activeElement), { timeout: 5_000 })
    .toBe(true);
  await expect
    .poll(() =>
      link.evaluate((element) => {
        const { left, top, width, height } = element.getBoundingClientRect();
        const middle = document.elementFromPoint(left + width / 2, top + height / 2);
        return Boolean(middle && element.closest("article, tr, li")?.contains(middle));
      }),
    )
    .toBe(true);
}

function glossarySearch(page: Page) {
  return page.getByRole("searchbox", { name: uiText(workspaceListHeaderMessages.search) });
}

async function openGlossarySearch(page: Page) {
  await page
    .getByTestId("page-glossaries")
    .getByRole("button", { name: uiText(workspaceListHeaderMessages.search), exact: true })
    .click();
  await glossarySearch(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

describe("Finding the way back", () => {
  useE2eBrowser();

  // @journey home.back
  it(
    "brings a list back with its search, its place and the row that was opened",
    async () => {
      const { page, jobsPath } = await signInWithJobs();
      await openPage(page, jobsPath, "page-project-jobs");
      await waitForSettledPage(page);
      await searchBox(page).fill("Batch");
      await page.waitForURL((url) => url.search.includes("Batch"), { timeout: UI_TIMEOUT_MS });
      const jobs = page.getByTestId("page-project-jobs");
      const row = jobs.getByRole("link", { name: "Batch 40" }).first();
      const heading = page.getByRole("heading", { name: "Batch 40" });
      const openedJob = () => heading.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      // As a board, whose columns scroll on their own.
      await row.click();
      await openedJob();
      expect(await wayBack(page, "Jobs").count()).toBe(0);
      await path(page).getByRole("link", { name: "Jobs", exact: true }).click();
      await expectRowAsLeft(row);
      expect(await searchBox(page).inputValue()).toBe("Batch");

      // As rows, which scroll with the page.
      await jobs.getByRole("radio", { name: uiText(jobsViewSwitchMessages.viewModeRow) }).click();
      const top = await openRowFarDown(page, row);
      await openedJob();
      await page.goBack();
      await expectRowAsLeft(row);
      await expect.poll(() => scrollTop(page), { timeout: 5_000 }).toBe(top);
      expect(await searchBox(page).inputValue()).toBe("Batch");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.back
  it(
    "has a button back to My Jobs for a job that was opened there, also after a reload",
    async () => {
      const { page, project, jobsPath } = await signInWithJobs();
      await openMyJobs(page, project.organizationSlug);
      await waitForSettledPage(page);
      await page.getByTestId("page-my-jobs").getByRole("link", { name: "Batch 10" }).click();
      const heading = page.getByRole("heading", { name: "Batch 10" });
      await heading.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await wayBack(page, "My Jobs").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await page.reload();
      await wayBack(page, "My Jobs").click();
      await page
        .getByTestId("page-my-jobs")
        .getByRole("link", { name: "Batch 10" })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      // From the project's own list, the path is enough.
      await openPage(page, jobsPath, "page-project-jobs");
      await waitForSettledPage(page);
      await page.getByTestId("page-project-jobs").getByRole("link", { name: "Batch 10" }).click();
      await heading.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await wayBack(page, "My Jobs").count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.back
  it(
    "keeps the search of a list that does not write it to its address",
    async () => {
      const { page, project } = await signInWithJobs();
      await seedGlossary(project.organizationId, { name: "Legal terms" });
      await seedGlossary(project.organizationId, { name: "Shop terms" });
      const glossaries = page.getByTestId("page-glossaries");
      await openPage(
        page,
        organizationPath(project.organizationSlug, "/glossaries"),
        "page-glossaries",
      );
      await waitForSettledPage(page);
      await openGlossarySearch(page);
      await glossarySearch(page).fill("Legal");
      const shop = glossaries.getByRole("link", { name: "Shop terms", exact: true });
      await shop.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await glossaries.getByRole("link", { name: "Legal terms", exact: true }).click();
      await page.getByTestId("page-glossary").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      await path(page).getByRole("link", { name: "Glossaries", exact: true }).click();
      await glossaries.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await glossarySearch(page).inputValue()).toBe("Legal");
      expect(await shop.count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );
});
