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
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { deleteDialogMessages } from "@/components/ui/delete-dialog.messages";
import { workspaceJobSelectionBarMessages as resultMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/workspace-job-selection-bar.messages";
import { jobSelectionBarMessages as messages } from "@/packages/jobs/tracking-jobs/job-selection-bar.messages";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { runCron } from "../helpers/cron";
import { addTeammate, switchTo, type Teammate } from "../helpers/job-template-fixture";
import {
  bulkBar,
  bulkButton,
  jobCheckbox,
  openJobsList,
  provisionJobsBulkFixture,
  readAssignedNotices,
  readTasks,
  seedChain,
  seedTask,
  tickTasks,
  waitForBulkResult,
  type JobsBulkFixture,
  type SeededTask,
} from "../helpers/jobs-bulk-fixture";
import { orgRequest } from "../helpers/members";
import { emulatorAccessToken } from "../helpers/session-cookie";
import { clearSelection, selectionBar } from "../helpers/selection-bar";
import { uiText } from "../helpers/ui-text";
import { joinVendorTeam } from "../helpers/vendor-task-fixture";

/** Time for a click to reach the database. */
const SAVED = { timeout: 15_000, interval: 250 };
const TEST_TIMEOUT_MS = 180_000;
const DUE_DAY = "2027-03-15";

async function signInWithTasks() {
  const page = getE2ePage();
  const admin = await loginAsAdmin(page);
  const fixture = await provisionJobsBulkFixture(admin);
  return { page, admin, fixture };
}

async function statuses(tasks: readonly SeededTask[]) {
  return (await readTasks(tasks)).map((task) => task.status);
}

/** Opens the confirm dialog for Cancel jobs or Delete, and returns it. */
async function openConfirm(page: Page, label: "cancelJobs" | "deleteJobs", count: number) {
  await bulkButton(page, label).click();
  const title = uiText(label === "cancelJobs" ? messages.cancelTitle : messages.deleteTitle, {
    count,
  });
  const dialog = page.getByRole("alertdialog", { name: title });
  await dialog.waitFor({ state: "visible" });
  return dialog;
}

async function setDueDay(page: Page, day: string) {
  await bulkButton(page, "dueDate").click();
  await page.getByLabel(uiText(messages.dueDateInputAria)).fill(day);
  await page.getByRole("button", { name: uiText(messages.applyDueDate), exact: true }).click();
}

/** The day picked in the browser, due by the end of it, as the bar sends it. */
function endOfDay(day: string) {
  return new Date(`${day}T23:59:59`).toISOString();
}

/** Sends a bulk action to go-svc as this person, as the bar would. */
async function bulkRequest(
  person: { identity: Parameters<typeof emulatorAccessToken>[0] },
  fixture: JobsBulkFixture,
  body: Record<string, unknown>,
) {
  const token = await emulatorAccessToken(person.identity);
  return orgRequest(`Bearer ${token}`, fixture.organizationSlug, "POST", "/jobs/bulk", body);
}

describe("bulk actions on the jobs list", () => {
  useE2eBrowser();

  // @journey manage.reassign
  it(
    "assigns the ticked tasks to a member, tells them, and unassigns them",
    async () => {
      const { page, admin, fixture } = await signInWithTasks();
      const translator: Teammate = await addTeammate(admin, fixture.organizationId, "translator", {
        firstName: "Tara",
        lastName: `Bulk ${fixture.suffix}`,
      });
      const ticked = [
        await seedTask(fixture, "Assign one"),
        await seedTask(fixture, "Assign two"),
        await seedTask(fixture, "Assign three"),
      ];
      const untouched = await seedTask(fixture, "Assign untouched");

      await openJobsList(page, fixture.organizationSlug);
      await tickTasks(page, ticked);
      await bulkButton(page, "assign").click();
      await page.getByPlaceholder(uiText(messages.searchMembers)).fill(translator.identity.email);
      await page.getByRole("option").filter({ hasText: translator.identity.email }).click();

      await waitForBulkResult(page, uiText(resultMessages.updated, { count: 3 }));
      await vi.waitFor(async () => {
        const owners = (await readTasks([...ticked, untouched])).map((task) => task.ownerUserId);
        expect(owners).toEqual([translator.userId, translator.userId, translator.userId, null]);
      }, SAVED);
      // The changed rows are unticked, so the bar goes away.
      await bulkBar(page).waitFor({ state: "hidden" });

      // Another run of the job may have claimed these events, so run it until the notices are in.
      await vi.waitFor(async () => {
        await runCron("job-change-events");
        expect(await readAssignedNotices([...ticked, untouched])).toHaveLength(3);
      }, SAVED);
      const notices = await readAssignedNotices([...ticked, untouched]);
      expect(new Set(notices.map((notice) => notice.jobId))).toEqual(
        new Set(ticked.map((task) => task.id)),
      );
      expect(notices.every((notice) => notice.recipientUserId === translator.userId)).toBe(true);

      await tickTasks(page, ticked);
      await bulkButton(page, "assign").click();
      await page.getByRole("option", { name: uiText(messages.unassign), exact: true }).click();
      await waitForBulkResult(page, uiText(resultMessages.updated, { count: 3 }));
      await vi.waitFor(async () => {
        const owners = (await readTasks(ticked)).map((task) => task.ownerUserId);
        expect(owners).toEqual([null, null, null]);
      }, SAVED);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey manage.due
  it(
    "sets and clears the due date of the ticked jobs",
    async () => {
      const { page, fixture } = await signInWithTasks();
      const ticked = [await seedTask(fixture, "Due one"), await seedTask(fixture, "Due two")];
      const untouched = await seedTask(fixture, "Due untouched");

      await openJobsList(page, fixture.organizationSlug);
      await tickTasks(page, ticked);
      await setDueDay(page, DUE_DAY);
      await waitForBulkResult(page, uiText(resultMessages.updated, { count: 2 }));
      await vi.waitFor(async () => {
        const dueAts = (await readTasks([...ticked, untouched])).map(
          (task) => task.dueAt?.toISOString() ?? null,
        );
        expect(dueAts).toEqual([endOfDay(DUE_DAY), endOfDay(DUE_DAY), null]);
      }, SAVED);

      await tickTasks(page, ticked);
      await bulkButton(page, "dueDate").click();
      await page.getByRole("button", { name: uiText(messages.clearDueDate), exact: true }).click();
      await vi.waitFor(async () => {
        const dueAts = (await readTasks(ticked)).map((task) => task.dueAt);
        expect(dueAts).toEqual([null, null]);
      }, SAVED);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey manage.cancel
  // @journey manage.cancel.later
  it(
    "cancels the ticked jobs, and their later steps only when asked",
    async () => {
      const { page, fixture } = await signInWithTasks();
      const alone = await seedChain(fixture, ["Edit A", "Review A"]);
      const together = await seedChain(fixture, ["Edit B", "Review B", "Sign off B"]);

      await openJobsList(page, fixture.organizationSlug);

      // Unticked box: the next step keeps waiting.
      await tickTasks(page, [alone[0]!]);
      let dialog = await openConfirm(page, "cancelJobs", 1);
      const laterSteps = dialog.getByRole("checkbox", { name: uiText(messages.cancelLaterSteps) });
      expect(await laterSteps.getAttribute("aria-checked")).toBe("false");
      await dialog
        .getByRole("button", { name: uiText(messages.confirmCancel, { count: 1 }) })
        .click();
      await waitForBulkResult(page, uiText(resultMessages.cancelled, { count: 1 }));
      await vi.waitFor(async () => {
        expect(await statuses(alone)).toEqual(["cancelled", "queued"]);
      }, SAVED);

      // Ticked box, with two jobs of one chain ticked: each is counted once.
      await tickTasks(page, [together[0]!, together[1]!]);
      dialog = await openConfirm(page, "cancelJobs", 2);
      await dialog.getByRole("checkbox", { name: uiText(messages.cancelLaterSteps) }).click();
      await dialog
        .getByRole("button", { name: uiText(messages.confirmCancel, { count: 2 }) })
        .click();
      await waitForBulkResult(page, uiText(resultMessages.cancelledWithLater, { count: 3 }));
      await vi.waitFor(async () => {
        expect(await statuses(together)).toEqual(["cancelled", "cancelled", "cancelled"]);
      }, SAVED);
      await bulkBar(page).waitFor({ state: "hidden" });
      expect(await page.getByText(uiText(resultMessages.cancelSkipped, { count: 1 })).count()).toBe(
        0,
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey manage.delete
  it(
    "deletes the ticked jobs after naming how many",
    async () => {
      const { page, fixture } = await signInWithTasks();
      const ticked = [await seedTask(fixture, "Delete one"), await seedTask(fixture, "Delete two")];
      const kept = await seedTask(fixture, "Delete kept");

      await openJobsList(page, fixture.organizationSlug);
      await tickTasks(page, ticked);
      const dialog = await openConfirm(page, "deleteJobs", 2);
      await dialog
        .getByRole("button", { name: uiText(messages.confirmDelete, { count: 2 }) })
        .click();

      await waitForBulkResult(page, uiText(resultMessages.deleted, { count: 2 }));
      await vi.waitFor(async () => {
        expect((await readTasks([...ticked, kept])).map((task) => task.id)).toEqual([kept.id]);
      }, SAVED);
      for (const task of ticked) {
        await jobCheckbox(page, task).waitFor({ state: "detached", timeout: 30_000 });
      }
      await jobCheckbox(page, kept).waitFor({ state: "visible" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey manage.cancel > manage.delete
  it(
    "changes nothing on Keep jobs, Cancel or Clear selection",
    async () => {
      const { page, fixture } = await signInWithTasks();
      const ticked = [await seedTask(fixture, "Keep one"), await seedTask(fixture, "Keep two")];
      const bulkCalls: string[] = [];
      page.on("request", (request) => {
        if (request.method() === "POST" && request.url().endsWith("/jobs/bulk")) {
          bulkCalls.push(request.url());
        }
      });

      await openJobsList(page, fixture.organizationSlug);
      await tickTasks(page, ticked);
      for (const [label, cancel] of [
        ["cancelJobs", messages.keepJobs],
        ["deleteJobs", deleteDialogMessages.cancel],
      ] as const) {
        const dialog = await openConfirm(page, label, 2);
        await dialog.getByRole("button", { name: uiText(cancel), exact: true }).click();
        await dialog.waitFor({ state: "hidden" });
        await selectionBar(page, 2).waitFor({ state: "visible" });
      }
      await clearSelection(page);
      await bulkBar(page).waitFor({ state: "hidden" });

      expect(bulkCalls).toEqual([]);
      expect(await readTasks(ticked)).toEqual(
        ticked.map((task) => ({
          id: task.id,
          status: "waiting_for_review",
          ownerUserId: null,
          dueAt: null,
        })),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey manage.stale
  it(
    "leaves finished jobs as they are and says how many were updated",
    async () => {
      const { page, fixture } = await signInWithTasks();
      const open = await seedTask(fixture, "Mixed open");
      const finished = await seedTask(fixture, "Mixed finished", { status: "succeeded" });

      await openJobsList(page, fixture.organizationSlug);
      await tickTasks(page, [open, finished]);
      await setDueDay(page, DUE_DAY);

      await waitForBulkResult(page, uiText(resultMessages.updated, { count: 1 }));
      await waitForBulkResult(page, uiText(resultMessages.cancelSkipped, { count: 1 }));
      await vi.waitFor(async () => {
        const dueAts = (await readTasks([open, finished])).map(
          (task) => task.dueAt?.toISOString() ?? null,
        );
        expect(dueAts).toEqual([endOfDay(DUE_DAY), null]);
      }, SAVED);
      // The finished job stays ticked.
      await selectionBar(page, 1).waitFor({ state: "visible" });
      expect(await jobCheckbox(page, finished).getAttribute("aria-checked")).toBe("true");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey manage.stale
  it(
    "applies the rest when one job is gone, and names why it was not",
    async () => {
      const { page, admin, fixture } = await signInWithTasks();
      const kept = await seedTask(fixture, "Gone kept");
      const gone = await seedTask(fixture, "Gone deleted");

      await openJobsList(page, fixture.organizationSlug);
      await tickTasks(page, [kept, gone]);
      // Deleted elsewhere, as in another tab, while still ticked here.
      const deleted = await bulkRequest({ identity: admin }, fixture, {
        action: "delete",
        jobIds: [gone.id],
      });
      expect(deleted.status).toBe(200);
      await setDueDay(page, DUE_DAY);

      await waitForBulkResult(page, uiText(resultMessages.updated, { count: 1 }));
      await waitForBulkResult(page, uiText(resultMessages.notFoundSkipped, { count: 1 }));
      await vi.waitFor(async () => {
        const stored = await readTasks([kept, gone]);
        expect(stored.map((task) => [task.id, task.dueAt?.toISOString() ?? null])).toEqual([
          [kept.id, endOfDay(DUE_DAY)],
        ]);
      }, SAVED);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey manage.refused
  it(
    "shows no bulk bar to a translator or a vendor, and go-svc refuses them",
    async () => {
      const { page, admin, fixture } = await signInWithTasks();
      const translator = await addTeammate(admin, fixture.organizationId, "translator", {
        firstName: "Tom",
        lastName: `Bulk ${fixture.suffix}`,
      });
      // A vendor with a manager's role: being in a vendor team is what keeps them out.
      const vendor = await addTeammate(admin, fixture.organizationId, "localization_manager", {
        firstName: "Vera",
        lastName: `Bulk ${fixture.suffix}`,
      });
      await joinVendorTeam(vendor.identity);
      const translatorTask = await seedTask(fixture, "Translator task", {
        ownerUserId: translator.userId,
      });
      const vendorTask = await seedTask(fixture, "Vendor task", { ownerUserId: vendor.userId });

      // A vendor is sent from the Jobs list to their own tasks, on My jobs.
      for (const [person, task, landingTestId] of [
        [translator, translatorTask, "page-jobs"],
        [vendor, vendorTask, "page-my-jobs"],
      ] as const) {
        await switchTo(page, person);
        await openPage(page, organizationPath(fixture.organizationSlug, "/jobs"), landingTestId);
        await waitForSettledPage(page);
        if (person === translator) {
          // Their task is listed, so the checks below look at a loaded list. A vendor sees only
          // tasks on a file, and this one is on chosen strings.
          await page.getByText(task.title).first().waitFor({ state: "visible", timeout: 30_000 });
        }
        expect(await jobCheckbox(page, task).count()).toBe(0);
        expect(await bulkBar(page).count()).toBe(0);

        const refused = await bulkRequest(person, fixture, {
          action: "update",
          jobIds: [task.id],
          changes: { dueAt: endOfDay(DUE_DAY) },
        });
        expect(refused.status).toBe(403);
        const deleteRefused = await bulkRequest(person, fixture, {
          action: "delete",
          jobIds: [task.id],
        });
        expect(deleteRefused.status).toBe(403);
      }

      expect(await readTasks([translatorTask, vendorTask])).toEqual([
        {
          id: translatorTask.id,
          status: "waiting_for_review",
          ownerUserId: translator.userId,
          dueAt: null,
        },
        {
          id: vendorTask.id,
          status: "waiting_for_review",
          ownerUserId: vendor.userId,
          dueAt: null,
        },
      ]);
    },
    TEST_TIMEOUT_MS,
  );
});
