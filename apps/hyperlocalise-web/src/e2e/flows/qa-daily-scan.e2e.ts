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
import { describe, expect, it, vi } from "vite-plus/test";

import { qaSettingsDialogMessages } from "@/packages/qa/setting-checks/qa-settings-dialog.messages";
import { qaProjectMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/qa/qa-project.messages";
import { qaWorkspaceMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/qa/qa-workspace.messages";
import { qaCleanScanMessages } from "@/packages/qa/reviewing-findings/qa-clean-scan.messages";
import { qaScanMessages } from "@/packages/qa/following-scans/qa-scan.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import { openPage, useE2eBrowser, waitForSettledPage } from "../fixtures/browser";
import { runCron } from "../helpers/cron";
import type { NativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { addTeammate } from "../helpers/job-template-fixture";
import { createTeam, moveToTeam } from "../helpers/library-fixture";
import {
  changeQaSettings,
  changeTranslation,
  countOpenFindings,
  expectListedFindings,
  moveScansBackOneDay,
  openProjectQa,
  PROBLEM_KEYS,
  provisionQaProject,
  readRuns,
  RESUMES_ALLOWED,
  runScan,
  seedStuckScan,
  waitForNextRun,
} from "../helpers/qa-findings-fixture";
import { uiText } from "../helpers/ui-text";

const NOTIFIED = { timeout: 30_000, interval: 500 };
const UI_TIMEOUT_MS = 30_000;
const TEST_TIMEOUT_MS = 420_000;

/** Who was told what about the project's scans, with each notice's scan and payload. */
async function readQaNotices(projectId: string) {
  return db
    .select({
      type: schema.issueNotifications.type,
      recipientUserId: schema.issueNotifications.recipientUserId,
      qaRunId: schema.issueNotifications.qaRunId,
      payload: schema.issueNotifications.payload,
    })
    .from(schema.issueNotifications)
    .where(eq(schema.issueNotifications.projectId, projectId));
}

/** Runs the scheduled job, and waits for the scan it starts for this project. */
async function runDailyScan(projectId: string) {
  const { length: before } = await readRuns(projectId);
  await runCron("translation-qa-scan");
  return waitForNextRun(projectId, before);
}

/**
 * Leaves the project with a failed scan as its latest, and returns that scan's id. The scan stopped
 * long ago and was restarted as often as the scheduled job allows, so the job gives up on it. That
 * is how a scan that cannot finish ends.
 */
async function failStuckScan(project: NativeProjectFixture) {
  const stuckRunId = await seedStuckScan(project, { resumeCount: RESUMES_ALLOWED });
  await runCron("translation-qa-scan");
  expect((await readRuns(project.projectId))[0]).toMatchObject({
    id: stuckRunId,
    status: "failed",
    errorCode: "qa_scan_stale",
  });
  return stuckRunId;
}

describe("scheduled QA scans", () => {
  useE2eBrowser();

  // @journey qa.scan.daily
  it(
    "run daily once turned on, and tell the project's managers about new errors only",
    async () => {
      const { page, admin, project, file } = await provisionQaProject();
      const add = (role: Parameters<typeof addTeammate>[2], firstName: string) =>
        addTeammate(admin, project.organizationId, role, { firstName, lastName: "Scanned" });
      const developer = await add("developer", "Developer");
      await add("translator", "Translator");
      await add("reviewer", "Reviewer");
      const outsider = await add("developer", "Outsider");
      await moveToTeam(outsider.userId, await createTeam(project.organizationId, "Other team"));

      await changeQaSettings(page, project, "tabChecks", async (dialog) => {
        await dialog
          .getByRole("combobox", { name: uiText(qaSettingsDialogMessages.scanLabel), exact: true })
          .click();
        await page
          .getByRole("option", { name: uiText(qaSettingsDialogMessages.scanDaily), exact: true })
          .click();
      });
      const [settings] = await db
        .select({ cadence: schema.projects.qaScanCadence })
        .from(schema.projects)
        .where(eq(schema.projects.id, project.projectId));
      expect(settings!.cadence).toBe("daily");

      const first = await runDailyScan(project.projectId);
      expect(first).toMatchObject({ trigger: "scheduled", findingCount: 3, errorCount: 1 });

      // The next day nothing is new. The day after, a second translation has a wrong number.
      await moveScansBackOneDay(project.projectId);
      const unchanged = await runDailyScan(project.projectId);
      expect(unchanged).toMatchObject({ trigger: "scheduled", errorCount: 1 });
      await moveScansBackOneDay(project.projectId);
      await changeTranslation(file.keyIds["settings.save"]!, "Enregistrez vos 2 modifications");
      const worse = await runDailyScan(project.projectId);
      expect(worse).toMatchObject({ trigger: "scheduled", errorCount: 2 });

      // The admin and the developer manage the project. The translator and the reviewer do not,
      // and the other developer is not in its team. Nobody is told about the unchanged scan.
      const expected = [first, worse]
        .flatMap((run) =>
          [project.userId, developer.userId].map((userId) => `${run.id} to ${userId}`),
        )
        .toSorted();
      await vi.waitFor(async () => {
        const notices = await readQaNotices(project.projectId);
        expect(
          notices.map((notice) => `${notice.qaRunId} to ${notice.recipientUserId}`).toSorted(),
        ).toEqual(expected);
      }, NOTIFIED);
      for (const notice of await readQaNotices(project.projectId)) {
        expect(notice).toMatchObject({
          type: "qa_errors_increased",
          payload: { errorsChange: 1, errorCount: notice.qaRunId === worse.id ? 2 : 1 },
        });
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.scan.failed
  it(
    "say that a scan failed instead of showing the project as clean",
    async () => {
      const { page, project } = await provisionQaProject();
      const completed = await runScan(page, project);

      const failedRunId = await failStuckScan(project);
      await vi.waitFor(async () => {
        expect(await readQaNotices(project.projectId)).toContainEqual(
          expect.objectContaining({
            type: "qa_scan_failed",
            recipientUserId: project.userId,
            qaRunId: failedRunId,
          }),
        );
      }, NOTIFIED);
      // It found nothing because it did not look, so the problems stay open.
      for (const key of Object.values(PROBLEM_KEYS)) {
        expect(await countOpenFindings(project.projectId, key), key).toBe(1);
      }

      await openProjectQa(page, project);
      const alert = page
        .getByRole("alert")
        .filter({ has: page.getByRole("heading", { name: uiText(qaScanMessages.scanFailed) }) });
      await alert.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await alert.getByText(uiText(qaScanMessages.failureStale), { exact: true }).waitFor();
      await alert.getByText(uiText(qaScanMessages.failedNoResults), { exact: true }).waitFor();
      await waitForSettledPage(page);
      expect(await page.getByText(uiText(qaCleanScanMessages.title), { exact: true }).count()).toBe(
        0,
      );

      // The results of the scan before it are still there to work on.
      await alert
        .getByRole("button", { name: uiText(qaProjectMessages.viewLastCompleted), exact: true })
        .click();
      await expectListedFindings(page, Object.values(PROBLEM_KEYS));
      expect(completed.findingCount).toBe(3);

      await openPage(page, organizationPath(project.organizationSlug, "/qa"), "page-qa");
      await page
        .getByRole("alert")
        .filter({ hasText: uiText(qaWorkspaceMessages.failedProjects, { count: 1 }) })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await expectListedFindings(page, Object.values(PROBLEM_KEYS));
      expect(await page.getByText(uiText(qaCleanScanMessages.title), { exact: true }).count()).toBe(
        0,
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.scan.failed
  it(
    "do not show the workspace as clean when its only scan failed",
    async () => {
      const { page, project } = await provisionQaProject();
      await failStuckScan(project);

      await openPage(page, organizationPath(project.organizationSlug, "/qa"), "page-qa");
      await page
        .getByRole("alert")
        .filter({ hasText: uiText(qaWorkspaceMessages.failedProjects, { count: 1 }) })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      const clean = page.getByText(uiText(qaCleanScanMessages.title), { exact: true });
      const noCompletedScan = page.getByText(uiText(qaWorkspaceMessages.noCompletedScan), {
        exact: true,
      });
      await noCompletedScan.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await clean.count()).toBe(0);

      // Once a scan completes, its findings take the message's place.
      await runScan(page, project);
      await openPage(page, organizationPath(project.organizationSlug, "/qa"), "page-qa");
      await expectListedFindings(page, Object.values(PROBLEM_KEYS));
      expect(await noCompletedScan.count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );
});
