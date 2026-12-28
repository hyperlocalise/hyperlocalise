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
 * With live sync, a project's pages follow a running job and a running QA scan as they happen, and
 * ask the server for nothing while nothing changes. Without the flag, they poll as before.
 *
 * No workflow runs here: the test writes the rows that a run writes, and Harmonia finds them there.
 */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { qaScanMessages } from "@/packages/qa/following-scans/qa-scan.messages";
import { db, schema } from "@/lib/database/client";
import { WORKSPACE_HARMONIA_READS_FLAG } from "@/lib/flags/workos-flag-entities";
import { updateJobs } from "@/lib/job-change-events/job-writes";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  provisionEditorFixture,
  seedStringsTask,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { expectLanguageCounts, openJobPage } from "../helpers/job-page-fixture";
import { openProjectQa, seedStuckScan } from "../helpers/qa-findings-fixture";
import { uiText } from "../helpers/ui-text";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const TEST_TIMEOUT_MS = 180_000;
const LIVE = { timeout: 15_000 };
const FRENCH = "fr-FR";
/** Longer than three polls of a page that polls. */
const QUIET_MS = 10_000;

const STRINGS: SeededString[] = [
  { key: "cart.title", sourceText: "Your basket" },
  { key: "cart.pay", sourceText: "Pay now" },
];

/** Counts the page's reads of addresses that hold `path`. */
function countReads(page: Page, path: string) {
  let count = 0;
  page.on("request", (request) => {
    if (request.method() === "GET" && new URL(request.url()).pathname.includes(path)) count++;
  });
  return {
    /** How many reads start while the test only waits. */
    async whileQuiet() {
      // Reads that the last change asked for.
      await page.waitForTimeout(2_000);
      const before = count;
      await page.waitForTimeout(QUIET_MS);
      return count - before;
    },
  };
}

describe("live status of a project's work", () => {
  useE2eBrowser();

  async function setUp({ live }: { live: boolean }) {
    const page = getE2ePage();
    const owner = await loginAsAdmin(page);
    const { project, file } = await provisionEditorFixture(owner, STRINGS);
    if (live) await enableWorkspaceFlag(owner, WORKSPACE_HARMONIA_READS_FLAG);
    return { page, project, file };
  }

  /** A job that an AI translation has started on. */
  async function seedRunningJob({ project, file }: Awaited<ReturnType<typeof setUp>>) {
    const jobId = await seedStringsTask(project, {
      ownerUserId: project.userId,
      keyIds: Object.values(file.keyIds),
      targetLocales: [FRENCH],
    });
    await updateJobs(db, {
      set: {
        kind: "translation",
        status: "running",
        assigneeType: "agent",
        ownerUserId: null,
        workflowRunId: `e2e-${randomUUID()}`,
      },
      where: eq(schema.jobs.id, jobId),
    });
    const report = (translatedCount: number) =>
      db.insert(schema.jobEvents).values({
        jobId,
        organizationId: project.organizationId,
        type: "locale_progress",
        locale: FRENCH,
        payload: { translatedCount, totalCount: 2 },
      });
    await report(0);
    return { jobId, report };
  }

  // @journey ai.progress
  it(
    "shows a job's progress as it happens, and does not poll",
    async () => {
      const setup = await setUp({ live: true });
      const { page, project } = setup;
      const { jobId, report } = await seedRunningJob(setup);
      const reads = countReads(page, `/jobs/${jobId}`);
      await openJobPage(page, project, jobId);
      expect(await reads.whileQuiet()).toBe(0);

      await report(1);
      await expectLanguageCounts(page, FRENCH, { translated: 1, total: 2 });
      expect(await reads.whileQuiet()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey ai.progress
  it(
    "polls a running job in a workspace without the flag",
    async () => {
      const setup = await setUp({ live: false });
      const { page, project } = setup;
      const { jobId, report } = await seedRunningJob(setup);
      const reads = countReads(page, `/jobs/${jobId}`);
      await openJobPage(page, project, jobId);
      expect(await reads.whileQuiet()).toBeGreaterThan(1);

      await report(1);
      await expectLanguageCounts(page, FRENCH, { translated: 1, total: 2 });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.scan
  it(
    "shows that a QA scan ended, and does not poll it while it runs",
    async () => {
      const { page, project } = await setUp({ live: true });
      const scanId = await seedStuckScan(project, { lastProgressAt: new Date() });
      const reads = countReads(page, "/qa-reports");
      await openProjectQa(page, project);
      const running = page.getByText(uiText(qaScanMessages.running)).first();
      await running.waitFor({ state: "visible", ...LIVE });
      expect(await reads.whileQuiet()).toBe(0);

      await db
        .update(schema.translationQaRuns)
        .set({ status: "succeeded", completedAt: new Date(), updatedAt: new Date() })
        .where(eq(schema.translationQaRuns.id, scanId));
      await running.waitFor({ state: "hidden", ...LIVE });
    },
    TEST_TIMEOUT_MS,
  );
});
