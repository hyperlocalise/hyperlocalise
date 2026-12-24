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
import { randomUUID } from "node:crypto";

import type { Locator, Page } from "playwright";
import { beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { jobsGroupedListMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/jobs-grouped-list.messages";
import { jobsKanbanBoardMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/jobs-kanban-board.messages";
import { jobsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/jobs-page-content.messages";
import { jobsListToolbarMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/jobs-list-toolbar.messages";
import {
  getJobStatusMessage,
  getJobsStatusFilterMessage,
  jobsPageViewMessages,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/jobs-page-view.messages";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openPage,
  useE2eBrowser,
} from "../fixtures/browser";
import { openSecondBrowser } from "../helpers/access-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import {
  provisionJobsListFixture,
  type JobsListDateGroup,
  type JobsListFixture,
  type JobsListStatus,
  type SeededListJob,
} from "../helpers/jobs-list-fixture";
import { uiPattern, uiText } from "../helpers/ui-text";

/** Time for the first jobs to arrive from go-svc after the page opens. */
const LIST_LOAD_TIMEOUT_MS = 30_000;
/** Time for a filter change to reach the URL: the search waits 250 ms before it is written. */
const URL_UPDATE = { timeout: 10_000, interval: 100 };
const DATE_GROUP_ORDER: readonly JobsListDateGroup[] = [
  "today",
  "yesterday",
  "previousWeek",
  "older",
];
const BOARD_STATUS_ORDER: readonly JobsListStatus[] = [
  "queued",
  "running",
  "waiting_for_review",
  "failed",
  "succeeded",
  "cancelled",
];

let admin: EmulatorIdentity;
let world: JobsListFixture;

function workspaceJobsPath() {
  return organizationPath(admin.organizationSlug, "/jobs");
}

function projectJobsPath(projectId: string) {
  return organizationPath(admin.organizationSlug, `/projects/${projectId}/jobs`);
}

function jobTitle(scope: Locator | Page, job: SeededListJob) {
  return scope.getByText(job.title, { exact: true });
}

/** Waits for exactly these seeded jobs to show in the list, and no other seeded job. */
async function expectShownJobs(scope: Locator | Page, shown: readonly SeededListJob[]) {
  const shownIds = new Set(shown.map((job) => job.id));
  for (const job of shown) {
    await jobTitle(scope, job).first().waitFor({ state: "visible", timeout: LIST_LOAD_TIMEOUT_MS });
  }
  for (const job of world.jobs) {
    if (!shownIds.has(job.id)) {
      await jobTitle(scope, job).first().waitFor({ state: "hidden" });
    }
  }
}

function jobsWhere(predicate: (job: SeededListJob) => boolean) {
  return world.jobs.filter(predicate);
}

function searchBox(page: Page) {
  return page.getByRole("searchbox", { name: uiText(jobsListToolbarMessages.searchLabel) });
}

/** The toolbar's Filter button, with or without its count of active filters. */
function filterButton(page: Page) {
  return page.getByRole("button", {
    name: new RegExp(`^${uiText(jobsListToolbarMessages.filterButton)}`),
  });
}

async function openFilters(page: Page) {
  await filterButton(page).click();
  const popover = page
    .getByRole("dialog")
    .filter({ hasText: uiText(jobsListToolbarMessages.filterPopoverTitle) });
  await popover.waitFor({ state: "visible" });
  return popover;
}

async function chooseStatus(page: Page, status: JobsListStatus | "all") {
  const popover = await openFilters(page);
  await popover.getByRole("combobox").click();
  await page
    .getByRole("option", { name: uiText(getJobsStatusFilterMessage(status)), exact: true })
    .click();
  await page.keyboard.press("Escape");
  await popover.waitFor({ state: "hidden" });
}

async function setAvailableToMe(page: Page, checked: boolean) {
  const popover = await openFilters(page);
  await popover
    .getByRole("checkbox", { name: uiText(jobsListToolbarMessages.availableToMe) })
    .setChecked(checked);
  await page.keyboard.press("Escape");
  await popover.waitFor({ state: "hidden" });
}

function statusChipLabel(status: JobsListStatus) {
  return uiText(jobsListToolbarMessages.chipStatus, {
    value: uiText(getJobsStatusFilterMessage(status)),
  });
}

function searchChipLabel(search: string) {
  return uiText(jobsListToolbarMessages.chipSearch, { value: search });
}

function removeChipButton(page: Page, label: string) {
  return page.getByRole("button", {
    name: uiText(jobsListToolbarMessages.removeChipAriaLabel, { label }),
    exact: true,
  });
}

function clearFiltersButton(page: Page) {
  return page.getByRole("button", {
    name: uiText(jobsListToolbarMessages.clearFilters),
    exact: true,
  });
}

function listQuery(page: Page) {
  const params = new URL(page.url()).searchParams;
  const query: Record<string, string> = {};
  for (const key of ["search", "status", "available", "source"]) {
    const value = params.get(key);
    if (value !== null) query[key] = value;
  }
  return query;
}

/**
 * Waits until the list's URL has these query values, and none of the other list keys. The list
 * writes them with a client-side replace, which loads no page, so `waitForURL` would wait forever.
 */
async function waitForListQuery(page: Page, expected: Record<string, string>) {
  await vi.waitFor(() => expect(listQuery(page)).toEqual(expected), URL_UPDATE);
}

async function openWorkspaceJobs(page: Page) {
  await openPage(page, workspaceJobsPath(), "page-jobs");
  await expectShownJobs(page, world.jobs);
}

async function showProjectAs(page: Page, projectId: string, view: "row" | "board") {
  await openPage(page, projectJobsPath(projectId), "page-project-jobs");
  const message =
    view === "row" ? jobsPageViewMessages.viewModeRow : jobsPageViewMessages.viewModeBoard;
  await page.getByRole("button", { name: uiText(message), exact: true }).click();
}

describe("finding jobs on the jobs list", () => {
  useE2eBrowser();

  beforeAll(async () => {
    admin = await loginAsAdmin(getE2ePage());
    world = await provisionJobsListFixture(admin);
  }, 120_000);

  // @journey home.jobs.find
  it("searches by job title and by source file name, and clearing the search brings every job back", async () => {
    const page = getE2ePage();
    await openWorkspaceJobs(page);
    const [running] = jobsWhere((job) => job.status === "running");

    await searchBox(page).fill(running!.title);
    await expectShownJobs(page, [running!]);

    // The job's title does not name its file: search finds it by the file name alone.
    expect(world.titledFileJob.title).not.toContain(world.titledFileName);
    await searchBox(page).fill(world.titledFileName);
    await expectShownJobs(page, [world.titledFileJob]);
    await waitForListQuery(page, { search: world.titledFileName });

    await removeChipButton(page, searchChipLabel(world.titledFileName)).click();
    await expectShownJobs(page, world.jobs);
    await waitForListQuery(page, {});
  }, 120_000);

  // @journey home.jobs.find
  it("filters by status alone and with search, and Remove and Clear filters drop the filters", async () => {
    const page = getE2ePage();
    await openWorkspaceJobs(page);

    await chooseStatus(page, "failed");
    await expectShownJobs(
      page,
      jobsWhere((job) => job.status === "failed"),
    );
    await page.getByText(statusChipLabel("failed"), { exact: true }).waitFor();

    await searchBox(page).fill(world.projectB.name);
    await expectShownJobs(
      page,
      jobsWhere((job) => job.status === "failed" && job.project === "b"),
    );
    await page.getByText(searchChipLabel(world.projectB.name), { exact: true }).waitFor();
    await waitForListQuery(page, { status: "failed", search: world.projectB.name });

    await removeChipButton(page, statusChipLabel("failed")).click();
    await expectShownJobs(
      page,
      jobsWhere((job) => job.project === "b"),
    );
    await page.getByText(statusChipLabel("failed"), { exact: true }).waitFor({ state: "hidden" });
    await page.getByText(searchChipLabel(world.projectB.name), { exact: true }).waitFor();

    await chooseStatus(page, "succeeded");
    await expectShownJobs(
      page,
      jobsWhere((job) => job.status === "succeeded" && job.project === "b"),
    );
    await clearFiltersButton(page).click();
    await expectShownJobs(page, world.jobs);
    await expect(searchBox(page).inputValue()).resolves.toBe("");
    await waitForListQuery(page, {});
  }, 120_000);

  // @journey home.jobs.scope
  it("Available to me shows only the open task the person may claim", async () => {
    const page = getE2ePage();
    await openWorkspaceJobs(page);

    await setAvailableToMe(page, true);
    await expectShownJobs(page, [world.openTask]);
    const availableLabel = uiText(jobsListToolbarMessages.availableToMe);
    await removeChipButton(page, availableLabel).waitFor();
    await waitForListQuery(page, { available: "1" });

    await removeChipButton(page, availableLabel).click();
    await expectShownJobs(page, world.jobs);
    await waitForListQuery(page, {});
  }, 120_000);

  // @journey home.jobs
  it("shows native jobs without Native and TMS tabs when no TMS is connected", async () => {
    const page = getE2ePage();
    await openWorkspaceJobs(page);

    await expect(page.getByRole("tablist").count()).resolves.toBe(0);
    await expect(
      page.getByRole("tab", { name: uiText(jobsGroupedListMessages.tms), exact: true }).count(),
    ).resolves.toBe(0);
  }, 120_000);

  // @journey home.jobs
  it("groups jobs by the day they were last updated, newest first", async () => {
    const page = getE2ePage();
    await openWorkspaceJobs(page);

    const groupNames = await page
      .getByRole("button", {
        name: new RegExp(
          `^(?:${DATE_GROUP_ORDER.map((group) => uiText(jobsGroupedListMessages[group])).join("|")}) \\d+$`,
        ),
        expanded: true,
      })
      // The button ends with the number of jobs in the group.
      .evaluateAll((buttons) => buttons.map((button) => button.textContent?.replace(/\d+$/, "")));
    expect(groupNames).toEqual(
      DATE_GROUP_ORDER.map((group) => uiText(jobsGroupedListMessages[group])),
    );

    for (const group of DATE_GROUP_ORDER) {
      // The page's own section holds every group: the group's section is the last, innermost one.
      const section = page
        .locator("section")
        .filter({
          has: page.getByRole("button", {
            name: new RegExp(`^${uiText(jobsGroupedListMessages[group])} \\d+$`),
            expanded: true,
          }),
        })
        .last();
      const text = await section.innerText();
      // `world.jobs` is newest first, so each group's titles must come in this order.
      const positions = jobsWhere((job) => job.group === group).map((job) =>
        text.indexOf(job.title),
      );
      expect(positions.length).toBeGreaterThan(0);
      expect(positions.every((position) => position >= 0)).toBe(true);
      expect(positions).toEqual([...positions].sort((left, right) => left - right));
      for (const job of jobsWhere((other) => other.group !== group)) {
        expect(text).not.toContain(job.title);
      }
    }
  }, 120_000);

  // @journey home.jobs.board
  it("puts each job of the project in the board column for its status", async () => {
    const page = getE2ePage();
    await showProjectAs(page, world.projectA.id, "board");

    for (const status of BOARD_STATUS_ORDER) {
      const label = uiText(getJobStatusMessage(status));
      const expected = jobsWhere((job) => job.project === "a" && job.status === status);
      if (status === "cancelled") {
        // Cancelled starts folded away.
        await page
          .getByRole("button", {
            name: new RegExp(` ${label}$`),
            expanded: false,
          })
          .click();
      }
      const column = page.getByRole("region", {
        name: uiText(jobsKanbanBoardMessages.columnAriaLabel, {
          status: label,
          count: expected.length,
        }),
        exact: true,
      });
      await column.waitFor({ state: "visible", timeout: LIST_LOAD_TIMEOUT_MS });
      for (const job of expected) {
        await jobTitle(column, job).waitFor();
      }
    }
  }, 120_000);

  // @journey home.jobs.board
  it("shows only that project's jobs on a project's list", async () => {
    const page = getE2ePage();
    await showProjectAs(page, world.projectA.id, "row");
    await expectShownJobs(
      page,
      jobsWhere((job) => job.project === "a"),
    );

    await showProjectAs(page, world.projectB.id, "row");
    await expectShownJobs(
      page,
      jobsWhere((job) => job.project === "b"),
    );
  }, 120_000);

  // @journey home.jobs.find
  it("keeps search and filters after a reload and in a copied link opened elsewhere", async () => {
    const page = getE2ePage();
    await openWorkspaceJobs(page);
    const failed = jobsWhere((job) => job.status === "failed" && job.project === "a");

    await chooseStatus(page, "failed");
    await searchBox(page).fill(world.projectA.name);
    await expectShownJobs(page, failed);
    await waitForListQuery(page, { status: "failed", search: world.projectA.name });
    const copiedUrl = page.url();

    async function expectSameView(target: Page) {
      await target.getByTestId("page-jobs").waitFor({ state: "visible" });
      await expectShownJobs(target, failed);
      await expect(searchBox(target).inputValue()).resolves.toBe(world.projectA.name);
      await target.getByText(statusChipLabel("failed"), { exact: true }).waitFor();
      await target.getByText(searchChipLabel(world.projectA.name), { exact: true }).waitFor();
    }

    await page.reload({ waitUntil: "domcontentloaded" });
    await expectSameView(page);

    const second = await openSecondBrowser(page);
    try {
      await loginAsIdentity(second.page, admin);
      await second.page.goto(copiedUrl, { waitUntil: "domcontentloaded" });
      await expectSameView(second.page);
    } finally {
      await second.close();
    }

    await clearFiltersButton(page).click();
    await waitForListQuery(page, {});
  }, 120_000);

  // @journey home.jobs.find
  it("shows the empty state, not an error, when no job matches", async () => {
    const page = getE2ePage();
    await openWorkspaceJobs(page);

    await searchBox(page).fill(`no job matches ${randomUUID()}`);
    await page.getByText(uiText(jobsPageViewMessages.noMatches), { exact: true }).waitFor();
    await expectShownJobs(page, []);
    await expect(
      page.getByText(uiText(jobsPageContentMessages.loadJobsFailed)).count(),
    ).resolves.toBe(0);

    await clearFiltersButton(page).click();
    await expectShownJobs(page, world.jobs);
  }, 120_000);

  // @journey home.jobs.scope
  it("shows a translator only the jobs of projects they can reach", async () => {
    const page = getE2ePage();
    const second = await openSecondBrowser(page);
    try {
      await loginAsIdentity(second.page, world.translator);
      await openPage(second.page, workspaceJobsPath(), "page-jobs");
      await expectShownJobs(
        second.page,
        jobsWhere((job) => job.project === "a"),
      );
    } finally {
      await second.close();
    }
  }, 120_000);
});
