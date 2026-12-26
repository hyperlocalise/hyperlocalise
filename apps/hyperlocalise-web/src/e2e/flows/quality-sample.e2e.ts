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
 *
 * A manager has a random sample of a finished task checked: the reviewer goes through it one string
 * at a time by keyboard, and a sample that fails goes back to the translator or is followed by a
 * review of the rest. Who may not start, check or decide is refused.
 */
import { and, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { qualityCheckPageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/quality-check/_components/quality-check-page-content.messages";
import { db, schema } from "@/lib/database/client";
import { sampleCardMessages } from "@/packages/qa/checking-samples/sample-card.messages";
import { sampleCheckerMessages } from "@/packages/qa/checking-samples/sample-checker.messages";
import { sampleTextMessages } from "@/packages/qa/checking-samples/sample-text.messages";
import { startSampleDialogMessages } from "@/packages/qa/checking-samples/start-sample-dialog.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { seedSourceFile, seedStringsTask } from "../helpers/content-editor-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { jobPath, openJobPage, readJob } from "../helpers/job-page-fixture";
import { addTeammate, switchTo, type Teammate } from "../helpers/job-template-fixture";
import { announceChanges, expectNotices, requestAs } from "../helpers/person-task-fixture";
import { uiText } from "../helpers/ui-text";

const UI_TIMEOUT_MS = 30_000;
/** Three people sign in in turn. */
const TEST_TIMEOUT_MS = 300_000;
const LOCALE = "fr-FR";
const STRINGS = 40;
/** The dialog opens on 10%. */
const SAMPLE = 4;

const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });

/** A finished task of forty translated strings, two words each, with its people. */
async function setUp(name: string) {
  const page = getE2ePage();
  const admin = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(admin, name);
  const add = (firstName: string, role: "translator" | "reviewer") =>
    addTeammate(admin, project.organizationId, role, { firstName, lastName: "Sampler" });
  const translator = await add("Tess", "translator");
  const reviewer = await add("Rita", "reviewer");
  const file = await seedSourceFile(
    project,
    "sample.json",
    Array.from({ length: STRINGS }, (_, index) => ({
      key: `option.${index}`,
      sourceText: "Pay now",
      text: `Payer ${index}`,
    })),
  );
  const task = await seedStringsTask(project, {
    ownerUserId: translator.userId,
    keyIds: Object.values(file.keyIds),
    title: "Launch strings",
  });
  await db
    .update(schema.jobs)
    .set({ status: "succeeded", completedAt: new Date(), createdByUserId: project.userId })
    .where(eq(schema.jobs.id, task));
  const manager: Teammate = { identity: admin, userId: project.userId, displayName: "" };
  return { page, project, manager, translator, reviewer, task };
}

/** The job of the task's newest check. */
async function readCheckJob(task: string) {
  const [sample] = await db
    .select({ jobId: schema.qualitySamples.jobId })
    .from(schema.qualitySamples)
    .where(eq(schema.qualitySamples.checkedJobId, task));
  return sample!.jobId;
}

/** Starts a check from the dialog on the open task page. */
async function startCheck(page: Page, task: string) {
  await button(page, uiText(sampleCardMessages.start)).click({ timeout: UI_TIMEOUT_MS });
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: new RegExp(uiText(startSampleDialogMessages.reviewer)) })
    .click();
  const rita = page.getByRole("option", { name: "Rita Sampler" });
  await rita.waitFor({ timeout: UI_TIMEOUT_MS });
  // Whoever translated can't check it.
  expect(await page.getByRole("option", { name: "Tess Sampler" }).count()).toBe(0);
  await rita.click();
  await dialog.getByRole("button", { name: uiText(startSampleDialogMessages.submit) }).click();
  await page
    .getByText(uiText(sampleCardMessages.notStarted), { exact: true })
    .waitFor({ timeout: UI_TIMEOUT_MS });
  return readCheckJob(task);
}

/** Checks the whole sample by keyboard, with one error in the first string, and finishes it. */
async function failCheck(page: Page, project: NativeProjectFixture, check: string) {
  await openJobPage(page, project, check);
  await page
    .getByRole("link", { name: uiText(sampleCardMessages.openCheck) })
    .click({ timeout: UI_TIMEOUT_MS });
  await page.getByRole("heading", { level: 1 }).waitFor({ timeout: UI_TIMEOUT_MS });
  await page.keyboard.press("e");
  await button(page, /Add error/).click({ timeout: UI_TIMEOUT_MS });
  await button(page, new RegExp(uiText(sampleCheckerMessages.next))).waitFor({
    timeout: UI_TIMEOUT_MS,
  });
  for (let answered = 0; answered < SAMPLE; answered += 1) {
    await page.keyboard.press("Enter");
  }
  await button(page, uiText(sampleCheckerMessages.finish)).click({ timeout: UI_TIMEOUT_MS });
  // One minor error in eight words is under the pass mark of 95.
  await page
    .getByText(uiText(sampleTextMessages.failed), { exact: true })
    .waitFor({ timeout: UI_TIMEOUT_MS });
  await page
    .getByRole("link", { name: uiText(qualityCheckPageMessages.backToTask) })
    .waitFor({ timeout: UI_TIMEOUT_MS });
}

describe("checking a random sample of a finished task", () => {
  useE2eBrowser();

  // @journey qa.sample > qa.sample.back
  it(
    "gives the sample to a reviewer, scores it, and sends a failed task back to its translator",
    async () => {
      const { page, project, translator, reviewer, manager, task } = await setUp("Sample back E2E");
      await openJobPage(page, project, task);
      const check = await startCheck(page, task);
      const checkTask = { id: check, title: "Quality check: Launch strings" };
      expect(await readJob(check)).toMatchObject({
        title: checkTask.title,
        ownerUserId: reviewer.userId,
        status: "waiting_for_review",
      });
      await announceChanges([checkTask]);
      await expectNotices(project, checkTask, [["job_assigned", reviewer.userId]]);

      await switchTo(page, reviewer);
      await failCheck(page, project, check);
      await announceChanges([checkTask]);
      await expectNotices(project, checkTask, [["job_completed", manager.userId]], "job_completed");

      await switchTo(page, manager);
      await openJobPage(page, project, task);
      await button(page, uiText(sampleCardMessages.sendBack)).click({ timeout: UI_TIMEOUT_MS });
      await page
        .getByText(uiText(sampleCardMessages.sentBackTo, { name: "Tess Sampler" }))
        .waitFor({ timeout: UI_TIMEOUT_MS });
      expect((await readJob(task)).status).toBe("waiting_for_review");
      const launch = { id: task, title: "Launch strings" };
      await announceChanges([launch]);
      await expectNotices(project, launch, [["job_assigned", translator.userId]], "job_assigned");

      // The translator reads which string has the error.
      await switchTo(page, translator);
      await openJobPage(page, project, task);
      await page
        .getByRole("link", { name: uiText(sampleCardMessages.seeStrings) })
        .click({ timeout: UI_TIMEOUT_MS });
      await page.getByRole("row").filter({ hasText: "Payer" }).waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await page.getByRole("row").filter({ hasText: "Payer" }).count()).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.sample.rest
  it(
    "gives the reviewer a proofread task on every string that nobody checked",
    async () => {
      const { page, project, reviewer, manager, task } = await setUp("Sample rest E2E");
      await openJobPage(page, project, task);
      const check = await startCheck(page, task);
      await switchTo(page, reviewer);
      await failCheck(page, project, check);

      await switchTo(page, manager);
      await openJobPage(page, project, task);
      await button(page, uiText(sampleCardMessages.rest)).click({ timeout: UI_TIMEOUT_MS });
      await page
        .getByText(
          uiText(sampleCardMessages.restCreated, {
            name: "Rita Sampler",
            strings: STRINGS - SAMPLE,
          }),
        )
        .waitFor({ timeout: UI_TIMEOUT_MS });

      const rest = await db
        .select({ id: schema.jobs.id })
        .from(schema.jobs)
        .where(
          and(
            eq(schema.jobs.projectId, project.projectId),
            eq(schema.jobs.kind, "proofread"),
            eq(schema.jobs.ownerUserId, reviewer.userId),
          ),
        );
      expect(rest).toHaveLength(1);
      expect((await readJob(rest[0]!.id)).title).toBe("Proofread the rest: Launch strings");
      const keys = await db
        .select({ id: schema.translationJobKeys.translationKeyId })
        .from(schema.translationJobKeys)
        .where(eq(schema.translationJobKeys.jobId, rest[0]!.id));
      expect(keys).toHaveLength(STRINGS - SAMPLE);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.sample.refused
  it(
    "refuses a check by the translator, an early finish, and a decision by the reviewer",
    async () => {
      const { page, project, translator, reviewer, manager, task } = await setUp("Sample no E2E");
      const start = (person: Teammate, reviewerUserId: string) =>
        requestAs(person, "POST", `/jobs/${task}/quality-samples`, {
          targetLocale: LOCALE,
          percent: 10,
          risky: false,
          reviewerUserId,
        });
      expect((await start(reviewer, reviewer.userId)).status).toBe(403);
      expect((await start(manager, translator.userId)).body.error).toBe("invalid_quality_sample");
      expect((await start(manager, reviewer.userId)).status).toBe(201);
      expect((await start(manager, reviewer.userId)).body.error).toBe("quality_sample_exists");

      const check = await readCheckJob(task);
      const path = `/jobs/${check}/quality-sample`;
      const early = await requestAs(reviewer, "POST", `${path}/finish`);
      expect([early.status, early.body.error]).toEqual([409, "quality_sample_unchecked"]);
      expect((await requestAs(translator, "POST", `${path}/finish`)).status).toBe(403);

      await switchTo(page, reviewer);
      await failCheck(page, project, check);
      expect(
        (await requestAs(reviewer, "POST", `${path}/actions`, { action: "sent_back" })).status,
      ).toBe(403);
      await page.goto(new URL(jobPath(project, task), page.url()).toString());
      await page
        .getByRole("link", { name: uiText(sampleCardMessages.seeStrings) })
        .waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await button(page, uiText(sampleCardMessages.sendBack)).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );
});
