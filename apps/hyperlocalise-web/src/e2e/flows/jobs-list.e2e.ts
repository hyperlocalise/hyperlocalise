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
import type { MessageDescriptor } from "react-intl";
import { beforeAll, describe, expect, it } from "vite-plus/test";

import { jobsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/jobs-page-content.messages";
import { tableColumnsMessages } from "@/components/ui/table-columns.messages";
import { viewToolbarMessages } from "@/components/ui/view-toolbar.messages";
import { nothingFoundTitles } from "@/components/ui/nothing-found.messages";
import { jobNumbersMessages } from "@/packages/jobs/tracking-jobs/describing-jobs/job-numbers.messages";
import { jobPlanFilterMessages } from "@/packages/jobs/tracking-jobs/job-plan-filter.messages";
import { jobTableMessages } from "@/packages/jobs/tracking-jobs/job-table.messages";
import { jobToolbarMessages } from "@/packages/jobs/tracking-jobs/job-toolbar.messages";
import { jobsPageViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/jobs-page-view.messages";
import { jobsViewSwitchMessages } from "@/packages/jobs/tracking-jobs/jobs-view-switch.messages";
import { jobsDownloadMessages } from "@/packages/jobs/tracking-jobs/jobs-download.messages";
import { parseCsvRows } from "@/lib/csv/parse-csv-rows";
import { jobListMessages } from "@/packages/jobs/tracking-jobs/job-list.messages";
import { jobBoardMessages } from "@/packages/jobs/tracking-jobs/job-board.messages";
import { getJobStatusMessage } from "@/packages/jobs/tracking-jobs/job-status.messages";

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
import { chooseStatus, searchBox, waitForListQuery } from "../helpers/jobs-list-toolbar";
import { toggleFilter } from "../helpers/filter-menu";
import { pickViewIcon, savedView, saveViewButton, viewForm } from "../helpers/saved-views";
import { readPlaywrightDownload } from "../helpers/project-files";
import { uiText } from "../helpers/ui-text";

/** Time for the first jobs to arrive from go-svc after the page opens. */
const LIST_LOAD_TIMEOUT_MS = 30_000;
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

function toggleAvailableToMe(page: Page) {
  return toggleFilter(
    page,
    uiText(jobToolbarMessages.availabilityLabel),
    uiText(jobToolbarMessages.availableToMe),
  );
}

/** An active filter below the search. Its button's name holds the field and the value. */
function activeFilter(page: Page, field: string, value: string) {
  return page.getByRole("button", {
    name: uiText(viewToolbarMessages.changeFilter, { field, value }),
    exact: true,
  });
}

function activeStatus(page: Page, status: JobsListStatus) {
  return activeFilter(
    page,
    uiText(jobToolbarMessages.statusLabel),
    uiText(getJobStatusMessage(status)),
  );
}

function removeFilterButton(page: Page, field: string) {
  return page.getByRole("button", {
    name: uiText(viewToolbarMessages.removeFilter, { field }),
    exact: true,
  });
}

function clearFiltersButton(page: Page) {
  return page.getByRole("button", { name: uiText(viewToolbarMessages.clearFilters), exact: true });
}

/** What a job's row says in the column with this heading. */
async function jobCell(page: Page, job: SeededListJob, heading: string) {
  const headings = await page.getByRole("columnheader").allTextContents();
  const index = headings.findIndex((text) => text.includes(heading));
  expect(index, `the list has a ${heading} column`).toBeGreaterThan(-1);
  return page.getByRole("row").filter({ hasText: job.title }).locator("th, td").nth(index);
}

async function openWorkspaceJobs(page: Page) {
  await openPage(page, workspaceJobsPath(), "page-jobs");
  await expectShownJobs(page, world.jobs);
}

async function showProjectAs(page: Page, projectId: string, view: "row" | "board") {
  await openPage(page, projectJobsPath(projectId), "page-project-jobs");
  const message =
    view === "row" ? jobsViewSwitchMessages.viewModeRow : jobsViewSwitchMessages.viewModeBoard;
  await page.getByRole("radio", { name: uiText(message), exact: true }).click();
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

    await searchBox(page).fill("");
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
    await activeStatus(page, "failed").waitFor();

    await searchBox(page).fill(world.projectB.name);
    await expectShownJobs(
      page,
      jobsWhere((job) => job.status === "failed" && job.project === "b"),
    );
    await waitForListQuery(page, { status: "failed", search: world.projectB.name });

    await removeFilterButton(page, uiText(jobToolbarMessages.statusLabel)).click();
    await expectShownJobs(
      page,
      jobsWhere((job) => job.project === "b"),
    );
    await activeStatus(page, "failed").waitFor({ state: "hidden" });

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

  // @journey home.jobs.filter
  it("filters by language, person and due date together, and a reload keeps the filters", async () => {
    const page = getE2ePage();
    const field = (name: "language" | "assignedTo" | "dueDate") =>
      uiText(jobPlanFilterMessages[name]);
    await openWorkspaceJobs(page);

    // The language's name is followed by its code.
    await toggleFilter(page, field("language"), /German.*de-DE/);
    await waitForListQuery(page, { language: "de-DE" });
    const german = jobsWhere((job) => job.language === "de-DE");
    await expectShownJobs(page, german);

    await toggleFilter(page, field("assignedTo"), uiText(jobPlanFilterMessages.noOne));
    await waitForListQuery(page, { language: "de-DE", assignee: "none" });
    await expectShownJobs(
      page,
      german.filter((job) => !job.hasOwner),
    );
    await toggleFilter(page, field("assignedTo"), uiText(jobPlanFilterMessages.me));
    await waitForListQuery(page, { language: "de-DE", assignee: "none,me" });
    await expectShownJobs(page, german);
    await clearFiltersButton(page).click();
    await expectShownJobs(page, world.jobs);

    await toggleFilter(page, field("dueDate"), uiText(jobPlanFilterMessages.overdue));
    await expectShownJobs(
      page,
      jobsWhere((job) => job.dueInDays === -1),
    );
    await toggleFilter(page, field("dueDate"), uiText(jobPlanFilterMessages.next_7_days));
    const dated = jobsWhere((job) => job.dueInDays !== undefined);
    await expectShownJobs(page, dated);
    await waitForListQuery(page, { due: "overdue,next_7_days" });

    await page.reload({ waitUntil: "domcontentloaded" });
    await expectShownJobs(page, dated);
    await removeFilterButton(page, field("dueDate")).click();
    await expectShownJobs(page, world.jobs);
    await waitForListQuery(page, {});
  }, 120_000);

  // @journey home.jobs.progress > home.jobs.find
  it("filters by how far the jobs are, also from a copied link and in a project", async () => {
    const page = getE2ePage();
    const progress = uiText(jobPlanFilterMessages.progress);
    await openWorkspaceJobs(page);

    for (const value of ["not_started", "translating", "to_review", "done"] as const) {
      await toggleFilter(page, progress, uiText(jobPlanFilterMessages[value]));
      await waitForListQuery(page, { progress: value });
      const shown = jobsWhere((job) => job.progress === value);
      expect(shown).toHaveLength(1);
      await expectShownJobs(page, shown);
      await activeFilter(page, progress, uiText(jobPlanFilterMessages[value])).waitFor();
      await removeFilterButton(page, progress).click();
      await waitForListQuery(page, {});
    }

    // Two values show the jobs of both. Jobs without strings are in neither.
    await toggleFilter(page, progress, uiText(jobPlanFilterMessages.translating));
    await toggleFilter(page, progress, uiText(jobPlanFilterMessages.to_review));
    const underWay = jobsWhere(
      (job) => job.progress === "translating" || job.progress === "to_review",
    );
    await expectShownJobs(page, underWay);
    await waitForListQuery(page, { progress: "translating,to_review" });
    const copiedUrl = page.url();

    const second = await openSecondBrowser(page);
    try {
      await loginAsIdentity(second.page, admin);
      await second.page.goto(copiedUrl, { waitUntil: "domcontentloaded" });
      await expectShownJobs(second.page, underWay);
    } finally {
      await second.close();
    }

    await showProjectAs(page, world.projectA.id, "row");
    await toggleFilter(page, progress, uiText(jobPlanFilterMessages.done));
    await expectShownJobs(
      page,
      jobsWhere((job) => job.progress === "done"),
    );
  }, 120_000);

  // @journey home.jobs.numbers
  it("shows the words, progress and open comments of each job once their columns are on", async () => {
    const page = getE2ePage();
    await openWorkspaceJobs(page);
    const heading = (label: MessageDescriptor) =>
      page.getByRole("columnheader", { name: uiText(label) });
    await heading(jobTableMessages.due).waitFor();
    await expect(heading(jobTableMessages.words).count()).resolves.toBe(0);

    await page.getByRole("button", { name: uiText(tableColumnsMessages.columns) }).click();
    const columns = [
      jobTableMessages.words,
      jobTableMessages.progress,
      jobTableMessages.openComments,
    ];
    for (const column of columns) {
      await page.getByRole("menuitemcheckbox", { name: uiText(column), exact: true }).click();
    }
    await page.keyboard.press("Escape");
    await heading(jobTableMessages.words).waitFor();

    const words = await jobCell(page, world.startedJob, uiText(jobTableMessages.words));
    await words.getByText("8", { exact: true }).waitFor();
    // The resolved comment does not count.
    const comments = await jobCell(page, world.startedJob, uiText(jobTableMessages.openComments));
    await comments.getByText("1", { exact: true }).waitFor();
    const progress = await jobCell(page, world.startedJob, uiText(jobTableMessages.progress));
    await progress
      .getByRole("meter", {
        name: uiText(jobNumbersMessages.progress, { translated: 33, approved: 0 }),
      })
      .waitFor();

    // A job without strings has no numbers, which is not the same as none.
    const [noStrings] = jobsWhere((job) => job.progress === undefined);
    const noWords = await jobCell(page, noStrings!, uiText(jobTableMessages.words));
    await noWords.getByRole("img").waitFor();
    await expect(noWords.getByText("0", { exact: true }).count()).resolves.toBe(0);
  }, 120_000);

  // @journey home.jobs.download
  it("downloads the jobs that match the filters, with the columns that are on", async () => {
    const page = getE2ePage();
    await openWorkspaceJobs(page);
    await toggleFilter(page, uiText(jobPlanFilterMessages.language), /German.*de-DE/);
    const german = jobsWhere((job) => job.language === "de-DE");
    await expectShownJobs(page, german);

    const saved = page.waitForEvent("download");
    await page
      .getByRole("button", { name: uiText(jobsDownloadMessages.download), exact: true })
      .click();
    await page
      .getByRole("menuitem", { name: uiText(jobsDownloadMessages.csv), exact: true })
      .click();
    const file = await saved;
    expect(file.suggestedFilename()).toMatch(/^jobs-\d{4}-\d{2}-\d{2}\.csv$/);
    const text = (await readPlaywrightDownload(file)).toString("utf8").replace(/^\uFEFF/, "");
    const [headings, ...rows] = parseCsvRows(text);

    // The file has the list's columns in their order, and a link to each job.
    const shown = (await page.getByRole("columnheader").allTextContents())
      .map((heading) => heading.trim())
      .filter((heading) => headings!.includes(heading));
    expect(headings).toEqual([...shown, uiText(jobsPageViewMessages.jobLinkHeading)]);
    expect(rows.map(([name]) => name).sort()).toEqual(german.map((job) => job.title).sort());
    for (const job of german) {
      const row = rows.find(([name]) => name === job.title)!;
      expect(row).toContain(uiText(getJobStatusMessage(job.status)));
      expect(row.at(-1)).toMatch(new RegExp(`/jobs/${job.id}$`));
    }
  }, 120_000);

  // @journey home.jobs.save
  // @journey home.jobs.same
  it("saves the filters as a view with an icon, and opens it as a list in a project", async () => {
    const page = getE2ePage();
    const waiting = jobsWhere((job) => job.status === "waiting_for_review");
    await openWorkspaceJobs(page);
    await chooseStatus(page, "waiting_for_review");
    await expectShownJobs(page, waiting);

    await saveViewButton(page).click();
    const newView = viewForm(page);
    await newView.name.fill("To review");
    await pickViewIcon(page, { icon: "eye", color: "Sky" });
    await newView.create.click();
    await savedView(page, "To review", { open: true }).waitFor();

    // My jobs has tabs of its own, so its views are separate.
    await openPage(page, organizationPath(admin.organizationSlug, "/my-jobs"), "page-my-jobs");
    await page
      .getByRole("button", { name: uiText(viewToolbarMessages.newView), exact: true })
      .waitFor();
    await expect(savedView(page, "To review").count()).resolves.toBe(0);

    await showProjectAs(page, world.projectB.id, "board");
    await savedView(page, "To review").click();
    await savedView(page, "To review", { open: true }).waitFor();
    await activeStatus(page, "waiting_for_review").waitFor();
    await waitForListQuery(page, { status: "waiting_for_review" });
    await expectShownJobs(
      page,
      waiting.filter((job) => job.project === "b"),
    );
  }, 120_000);

  // @journey home.jobs.scope
  it("Available to me shows only the open task the person may claim", async () => {
    const page = getE2ePage();
    await openWorkspaceJobs(page);

    await toggleAvailableToMe(page);
    await expectShownJobs(page, [world.openTask]);
    const availability = uiText(jobToolbarMessages.availabilityLabel);
    await activeFilter(page, availability, uiText(jobToolbarMessages.availableToMe)).waitFor();
    await waitForListQuery(page, { available: "1" });

    await removeFilterButton(page, availability).click();
    await expectShownJobs(page, world.jobs);
    await waitForListQuery(page, {});
  }, 120_000);

  // @journey home.jobs
  it("shows native jobs without Native and TMS tabs when no TMS is connected", async () => {
    const page = getE2ePage();
    await openWorkspaceJobs(page);

    await expect(page.getByRole("tablist").count()).resolves.toBe(0);
    await expect(
      page.getByRole("tab", { name: uiText(jobsPageViewMessages.tms), exact: true }).count(),
    ).resolves.toBe(0);
  }, 120_000);

  // @journey home.jobs
  it("groups jobs by the day they were last updated, newest first", async () => {
    const page = getE2ePage();
    await openWorkspaceJobs(page);

    const groupNames = await page
      .getByRole("button", {
        name: new RegExp(
          `^(?:${DATE_GROUP_ORDER.map((group) => uiText(jobListMessages[group])).join("|")}) \\d+$`,
        ),
        expanded: true,
      })
      // The button ends with the number of jobs in the group.
      .evaluateAll((buttons) => buttons.map((button) => button.textContent?.replace(/\d+$/, "")));
    expect(groupNames).toEqual(DATE_GROUP_ORDER.map((group) => uiText(jobListMessages[group])));

    for (const group of DATE_GROUP_ORDER) {
      const section = page.locator("tbody").filter({
        has: page.getByRole("button", {
          name: new RegExp(`^${uiText(jobListMessages[group])} \\d+$`),
          expanded: true,
        }),
      });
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
        name: uiText(jobBoardMessages.columnAriaLabel, {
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
      await activeStatus(target, "failed").waitFor();
      await expect(searchBox(target).inputValue()).resolves.toBe(world.projectA.name);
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

    const query = `no job matches ${randomUUID()}`;
    await searchBox(page).fill(query);
    await page.getByText(uiText(nothingFoundTitles.jobs, { query }), { exact: true }).waitFor();
    await expectShownJobs(page, []);
    await expect(
      page.getByText(uiText(jobsPageContentMessages.loadJobsFailed)).count(),
    ).resolves.toBe(0);

    await searchBox(page).fill("");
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
