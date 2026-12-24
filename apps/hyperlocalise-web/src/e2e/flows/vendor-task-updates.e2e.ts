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
/**
 * The task updates of a freelancer in a vendor team, whose Inbox is the bell in their header.
 *
 * What else a freelancer can reach is in vendor.e2e.ts.
 */
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { vendorTaskNotificationsMessages as messages } from "@/components/app-shell/vendor-task-notifications.messages";
import { db, schema } from "@/lib/database/client";
import { updateJobs } from "@/lib/job-change-events/job-writes";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { readInbox, seedNotices } from "../helpers/inbox-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { addTeammate, switchTo } from "../helpers/job-template-fixture";
import { seedPersonTasks, type PersonTask } from "../helpers/person-task-fixture";
import { addQuery } from "../helpers/query-fixture";
import { uiText } from "../helpers/ui-text";
import { makeVendorTeamManager, moveToVendorTeam } from "../helpers/vendor-task-fixture";

/** Time for a click to reach the database. */
const SAVED = { timeout: 15_000, interval: 250 };
const UI_TIMEOUT_MS = 30_000;
const TEST_TIMEOUT_MS = 300_000;
const HOUR_MS = 60 * 60 * 1000;

/** The bell, once it counts this many unread updates. */
function bell(page: Page, unread: number) {
  return page.getByRole("button", { name: uiText(messages.open, { count: unread }), exact: true });
}

/** Loads My jobs again and opens the bell, which must count this many unread updates. */
async function openUpdates(page: Page, organizationSlug: string, unread: number) {
  await openPage(page, organizationPath(organizationSlug, "/my-jobs"), "page-my-jobs");
  await waitForSettledPage(page);
  await bell(page, unread).click({ timeout: UI_TIMEOUT_MS });
  await page.getByRole("menu").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** The updates in the open menu, without its "Mark all read". */
function updateRows(page: Page) {
  return page.getByRole("menuitem").filter({ has: page.locator("time") });
}

/** Waits until the open menu lists exactly these updates, in this order. */
async function expectUpdates(
  page: Page,
  updates: readonly (readonly [title: string, message: MessageDescriptor])[],
) {
  await vi.waitFor(async () => {
    // Each row also says how long ago it came, which the clock decides.
    const rows = await updateRows(page).evaluateAll((items) =>
      items.map((item) => {
        const row = item.cloneNode(true) as Element;
        row.querySelector("time")?.remove();
        return row.textContent;
      }),
    );
    expect(rows).toEqual(updates.map(([title, message]) => `${title}${uiText(message)}`));
  }, SAVED);
}

/** A signed-in freelancer in a vendor team, who is told of tasks in a new project. */
async function signInFreelancer() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const admin = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(admin, "Task updates E2E");
  const add = (firstName: string) =>
    addTeammate(admin, project.organizationId, "translator", { firstName, lastName: "Lancer" });
  const freelancer = await add("Freya");
  const colleague = await add("Vera");
  const { teamId } = await makeVendorTeamManager(colleague.identity);
  // Signed in first, as in the other vendor flows: the first sign-in sets up their teams.
  await switchTo(page, freelancer);
  await moveToVendorTeam(teamId, [freelancer.userId]);
  return { page, project, freelancer, colleague };
}

describe("a freelancer's task updates", () => {
  useE2eBrowser();

  // @journey home.vendor
  it(
    "lists news about their own tasks, opens the task, and counts what is unread",
    async () => {
      const { page, project, freelancer, colleague } = await signInFreelancer();
      const { organizationSlug } = project;

      await openUpdates(page, organizationSlug, 0);
      await page
        .getByRole("menu")
        .getByText(uiText(messages.empty), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      const seedTask = async (title: string, ownerUserId: string) => {
        const [task] = await seedPersonTasks(project, project.userId, [{ title, ownerUserId }]);
        return task as PersonTask;
      };
      const mobile = await seedTask("Post-edit mobile app", freelancer.userId);
      const website = await seedTask("Post-edit website", freelancer.userId);
      const taken = await seedTask("Given to someone else since", colleague.userId);
      const query = await addQuery(project, { title: "A query is not a task" });
      await seedNotices(project, freelancer, [
        { title: mobile.title, jobId: mobile.id, type: "job_due_soon", ageMs: HOUR_MS },
        { title: website.title, jobId: website.id, type: "job_opened", ageMs: 2 * HOUR_MS },
        { title: mobile.title, jobId: mobile.id, type: "job_assigned", ageMs: 3 * HOUR_MS },
        { title: taken.title, jobId: taken.id, type: "job_assigned", ageMs: 4 * HOUR_MS },
        { title: query.title, issueId: query.id, type: "assigned", ageMs: 5 * HOUR_MS },
      ]);
      const readTypes = async () =>
        (await readInbox(freelancer.userId)).filter(({ read }) => read).map(({ type }) => type);

      await openUpdates(page, organizationSlug, 3);
      await expectUpdates(page, [
        [mobile.title, messages.dueSoon],
        [website.title, messages.opened],
        [mobile.title, messages.assigned],
      ]);
      expect(await readTypes()).toEqual([]);

      await page.getByRole("menuitem").filter({ hasText: website.title }).click();
      await page.waitForURL((url) => url.pathname.endsWith(`/jobs/${website.id}`), {
        timeout: 60_000,
      });
      await page
        .getByText(website.title)
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await vi.waitFor(async () => expect(await readTypes()).toEqual(["job_opened"]), SAVED);

      await openUpdates(page, organizationSlug, 2);
      await page.getByRole("menuitem", { name: uiText(messages.markAllRead), exact: true }).click();
      await vi.waitFor(async () => {
        expect(await readTypes()).toEqual(
          expect.arrayContaining(["job_due_soon", "job_opened", "job_assigned"]),
        );
      }, SAVED);
      await openUpdates(page, organizationSlug, 0);
      await expectUpdates(page, [
        [mobile.title, messages.dueSoon],
        [website.title, messages.opened],
        [mobile.title, messages.assigned],
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.vendor.closed
  it(
    "leads from the news that a task was cancelled back to their open work",
    async () => {
      const { page, project, freelancer } = await signInFreelancer();
      const { organizationSlug } = project;
      const [task] = (await seedPersonTasks(project, project.userId, [
        { title: "Post-edit the old page", ownerUserId: freelancer.userId },
      ])) as [PersonTask];
      await updateJobs(db, {
        set: { status: "cancelled", completedAt: new Date() },
        where: eq(schema.jobs.id, task.id),
      });
      await seedNotices(project, freelancer, [
        { title: task.title, jobId: task.id, type: "job_cancelled", ageMs: 0 },
      ]);

      await openUpdates(page, organizationSlug, 1);
      await expectUpdates(page, [[task.title, messages.cancelled]]);
      const taskPage = page.waitForResponse(
        (response) => new URL(response.url()).pathname.endsWith(`/jobs/${task.id}`),
        { timeout: 60_000 },
      );
      await updateRows(page).click();
      await taskPage;
      await vi.waitFor(async () => {
        expect((await readInbox(freelancer.userId)).map(({ read }) => read)).toEqual([true]);
      }, SAVED);
      // The page of a task that is over is closed to them, so they are back where their work is.
      await page.waitForURL((url) => url.pathname.endsWith("/my-jobs"), { timeout: 60_000 });
      await page.getByTestId("page-my-jobs").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await page.getByRole("menu").waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(await page.getByText(task.title).count()).toBe(0);
      await bell(page, 0).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );
});
