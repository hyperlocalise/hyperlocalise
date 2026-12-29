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
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { tableColumnsMessages } from "@/components/ui/table-columns.messages";
import { viewToolbarMessages } from "@/components/ui/view-toolbar.messages";
import { db, schema } from "@/lib/database/client";
import { jobRowMenuMessages } from "@/packages/jobs/tracking-jobs/job-row-menu.messages";
import { jobTableMessages } from "@/packages/jobs/tracking-jobs/job-table.messages";
import { savedViewEditorMessages } from "@/packages/workspace/saving-views/saved-view-editor.messages";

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
  openJobsList,
  provisionJobsBulkFixture,
  readTasks,
  seedTask,
  tickTasks,
  type SeededTask,
} from "../helpers/jobs-bulk-fixture";
import { provisionJobsListFixture, type SeededListJob } from "../helpers/jobs-list-fixture";
import { chooseStatus } from "../helpers/jobs-list-toolbar";
import { localIds } from "../helpers/library-fixture";
import { chooseViewOption, savedView, saveViewButton, viewForm } from "../helpers/saved-views";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 180_000;
/** Time for the list to load or to change its order or columns. */
const SHOWN = { timeout: 30_000, interval: 250 };
/** Time for a change to reach the database: columns are saved a moment after the last change. */
const SAVED = { timeout: 15_000, interval: 250 };
/** The columns that can be told apart by their heading, in the list's usual order. */
const USUAL_COLUMNS = [
  "job",
  "status",
  "project",
  "assignees",
  "languages",
  "due",
  "updated",
] as const;
/** What one press of Alt with an arrow key adds to a column. */
const RESIZE_STEP_PX = 16;

type Column = (typeof USUAL_COLUMNS)[number];

const labelOf = (column: Column) => uiText(jobTableMessages[column]);

/** The heading of a column. Its name also has the button of the column's menu in it. */
function heading(page: Page, column: Column) {
  return page.getByRole("columnheader").filter({
    has: page.getByRole("button", {
      name: uiText(tableColumnsMessages.columnMenu, { name: labelOf(column) }),
      exact: true,
    }),
  });
}

function sortButton(page: Page, column: Column) {
  return heading(page, column).getByRole("button", { name: labelOf(column), exact: true });
}

/** Chooses an item in the menu of a column. */
async function chooseForColumn(page: Page, column: Column, option: "dateUp" | "hide" | "moveBack") {
  await heading(page, column).hover();
  await heading(page, column)
    .getByRole("button", {
      name: uiText(tableColumnsMessages.columnMenu, { name: labelOf(column) }),
      exact: true,
    })
    .click();
  await page
    .getByRole("menuitem", { name: uiText(tableColumnsMessages[option]), exact: true })
    .click();
}

/** Waits until the list has exactly these columns, in this order. */
async function waitForColumns(page: Page, expected: readonly Column[]) {
  const labels = new Set(USUAL_COLUMNS.map(labelOf));
  await vi.waitFor(async () => {
    const shown = (await page.getByRole("columnheader").allTextContents())
      .map((text) => text.trim())
      .filter((text) => labels.has(text));
    expect(shown).toEqual(expected.map(labelOf));
  }, SHOWN);
}

/** Waits until the seeded jobs are listed in this order. */
async function waitForOrder(page: Page, expected: readonly SeededListJob[]) {
  await vi.waitFor(async () => {
    const rows = await page.getByRole("rowheader").allTextContents();
    const shown = rows.flatMap(
      (text) => expected.find((job) => text.includes(job.title))?.title ?? [],
    );
    expect(shown).toEqual(expected.map((job) => job.title));
  }, SHOWN);
}

async function waitForSortInUrl(page: Page, expected: string | null) {
  await vi.waitFor(
    () => expect(new URL(page.url()).searchParams.get("sort")).toBe(expected),
    SHOWN,
  );
}

async function widthOf(page: Page, column: Column) {
  const box = await heading(page, column).boundingBox();
  expect(box, `the ${column} column is on the page`).not.toBeNull();
  return box!.width;
}

async function readSavedJobColumns(identity: EmulatorIdentity) {
  const { userId } = await localIds(identity);
  const [row] = await db
    .select({ layouts: schema.userPreferences.tableLayouts })
    .from(schema.userPreferences)
    .where(eq(schema.userPreferences.userId, userId));
  return row?.layouts.jobs as
    | { order: string[]; hidden: string[]; widths: Record<string, number> }
    | undefined;
}

async function openList(page: Page, identity: EmulatorIdentity) {
  await openPage(page, organizationPath(identity.organizationSlug, "/jobs"), "page-jobs");
  await heading(page, "job").waitFor({ state: "visible", timeout: SHOWN.timeout });
}

/** Right-clicks a job and returns the menu that opens under this name. */
async function rightClick(page: Page, task: SeededTask, menuName: string) {
  await page.getByText(task.title, { exact: true }).first().click({ button: "right" });
  const menu = page.getByRole("menu", { name: menuName, exact: true });
  await menu.waitFor({ state: "visible" });
  return menu;
}

describe("the columns and menus of the jobs list", () => {
  useE2eBrowser();

  // @journey home.jobs.sort
  it(
    "sorts the jobs by a heading, then the other way round, then in the usual order",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const { jobs: newestFirst } = await provisionJobsListFixture(admin);
      const byName = newestFirst.toSorted((left, right) =>
        left.title.localeCompare(right.title, "en", { numeric: true, sensitivity: "base" }),
      );
      await openList(page, admin);
      await waitForOrder(page, newestFirst);

      await sortButton(page, "job").click();
      await waitForOrder(page, byName);
      await waitForSortInUrl(page, "name");
      await expect(heading(page, "job").getAttribute("aria-sort")).resolves.toBe("ascending");

      await sortButton(page, "job").click();
      await waitForOrder(page, byName.toReversed());
      await waitForSortInUrl(page, "-name");

      await sortButton(page, "job").click();
      await waitForOrder(page, newestFirst);
      await waitForSortInUrl(page, null);

      // The menu sorts too. Jobs without a due date come after the ones that have one, and finished
      // jobs come last. A reload keeps the order.
      await chooseForColumn(page, "due", "dateUp");
      const isFinished = (job: SeededListJob) =>
        job.status === "succeeded" || job.status === "cancelled";
      const byDueDate = [
        ...newestFirst
          .filter((job) => job.dueInDays !== undefined)
          .toSorted((left, right) => left.dueInDays! - right.dueInDays!),
        ...newestFirst.filter((job) => job.dueInDays === undefined && !isFinished(job)),
        ...newestFirst.filter((job) => job.dueInDays === undefined && isFinished(job)),
      ];
      await waitForOrder(page, byDueDate);
      await waitForSortInUrl(page, "due");
      await page.reload({ waitUntil: "domcontentloaded" });
      await waitForOrder(page, byDueDate);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.jobs.columns
  it(
    "hides, moves and resizes columns, and has them the same in another browser",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      await provisionJobsListFixture(admin);
      await openList(page, admin);
      await waitForColumns(page, USUAL_COLUMNS);

      await chooseForColumn(page, "languages", "hide");
      await waitForColumns(page, ["job", "status", "project", "assignees", "due", "updated"]);
      await chooseForColumn(page, "due", "moveBack");
      const arranged = ["job", "status", "project", "due", "assignees", "updated"] as const;
      await waitForColumns(page, arranged);

      const before = await widthOf(page, "status");
      await sortButton(page, "status").focus();
      for (let press = 0; press < 4; press += 1) {
        await page.keyboard.press("Alt+ArrowRight");
      }
      const wider = before + 4 * RESIZE_STEP_PX;
      await vi.waitFor(async () => {
        expect(Math.abs((await widthOf(page, "status")) - wider)).toBeLessThanOrEqual(4);
      }, SHOWN);
      // Resizing is not sorting.
      await waitForSortInUrl(page, null);

      await vi.waitFor(async () => {
        const saved = await readSavedJobColumns(admin);
        expect(saved?.hidden).toEqual(["languages"]);
        expect(Math.abs((saved?.widths.status ?? 0) - wider)).toBeLessThanOrEqual(4);
      }, SAVED);

      const second = await openSecondBrowser(page);
      try {
        await loginAsIdentity(second.page, admin);
        await openList(second.page, admin);
        await waitForColumns(second.page, arranged);
        const width = await widthOf(page, "status");
        await vi.waitFor(async () => {
          expect(Math.abs((await widthOf(second.page, "status")) - width)).toBeLessThanOrEqual(1);
        }, SHOWN);
      } finally {
        await second.close();
      }

      await page
        .getByRole("button", { name: uiText(tableColumnsMessages.columns), exact: true })
        .click();
      await page
        .getByRole("menuitem", { name: uiText(tableColumnsMessages.reset), exact: true })
        .click();
      await waitForColumns(page, USUAL_COLUMNS);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.jobs.save > home.jobs.save.columns
  it(
    "keeps a saved view's own columns apart from the usual ones",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      await provisionJobsListFixture(admin);
      await openList(page, admin);
      await chooseStatus(page, "failed");
      await saveViewButton(page).click();
      const newView = viewForm(page);
      await newView.form
        .getByText(uiText(savedViewEditorMessages.savesFiltersAndColumns))
        .waitFor();
      await newView.name.fill("Failed work");
      await newView.create.click();
      await savedView(page, "Failed work", { open: true }).waitFor();

      await chooseForColumn(page, "updated", "hide");
      await chooseForColumn(page, "due", "moveBack");
      const viewColumns = ["job", "status", "project", "assignees", "due", "languages"] as const;
      await waitForColumns(page, viewColumns);
      // The name of the button now also says that the view changed.
      await page
        .getByRole("button", {
          name: new RegExp(`^Failed work ?${uiText(viewToolbarMessages.viewChanged)}$`),
        })
        .waitFor();
      await chooseViewOption(page, "Failed work", viewToolbarMessages.updateView);
      await savedView(page, "Failed work", { open: true }).waitFor();

      // Without its filter the view is closed, and the person's usual columns are back.
      await page
        .getByRole("button", { name: uiText(viewToolbarMessages.clearFilters), exact: true })
        .click();
      await waitForColumns(page, USUAL_COLUMNS);

      await page.reload({ waitUntil: "domcontentloaded" });
      await waitForColumns(page, USUAL_COLUMNS);
      await savedView(page, "Failed work").click();
      await waitForColumns(page, viewColumns);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.jobs.menu
  it(
    "changes the job that was right-clicked, or every ticked one",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const fixture = await provisionJobsBulkFixture(admin);
      const first = await seedTask(fixture, "Menu one");
      const second = await seedTask(fixture, "Menu two");
      const third = await seedTask(fixture, "Menu three");
      const urgent = async () =>
        (await readTasks([first, second, third])).map((job) => job.isUrgent);
      await openJobsList(page, fixture.organizationSlug);
      await tickTasks(page, [first, second]);

      // A right-click on a ticked job stands for all of them.
      const forBoth = await rightClick(
        page,
        second,
        uiText(jobRowMenuMessages.actionsForMany, { count: 2 }),
      );
      await forBoth
        .getByText(uiText(jobRowMenuMessages.selectedJobs, { count: 2 }), { exact: true })
        .waitFor();
      await forBoth
        .getByRole("menuitem", { name: uiText(jobRowMenuMessages.markUrgent), exact: true })
        .click();
      await vi.waitFor(async () => expect(await urgent()).toEqual([true, true, false]), SAVED);

      // A job that is not ticked has a menu of its own.
      const forOne = await rightClick(
        page,
        third,
        uiText(jobRowMenuMessages.actionsFor, { name: third.title }),
      );
      await forOne
        .getByRole("menuitem", { name: uiText(jobRowMenuMessages.openJob), exact: true })
        .waitFor();
      await forOne
        .getByRole("menuitem", { name: new RegExp(`^${uiText(jobRowMenuMessages.dueDate)}`) })
        .click();
      await page
        .getByRole("menuitem", { name: new RegExp(`^${uiText(jobRowMenuMessages.tomorrow)}`) })
        .click();
      await vi.waitFor(async () => {
        const [firstDue, secondDue, thirdDue] = (await readTasks([first, second, third])).map(
          (job) => job.dueAt,
        );
        expect([firstDue, secondDue]).toEqual([null, null]);
        const hoursLeft = (thirdDue!.getTime() - Date.now()) / 3_600_000;
        expect(hoursLeft).toBeGreaterThan(23);
        expect(hoursLeft).toBeLessThan(49);
      }, SAVED);
      await expect(urgent()).resolves.toEqual([true, true, false]);
    },
    TEST_TIMEOUT_MS,
  );
});
