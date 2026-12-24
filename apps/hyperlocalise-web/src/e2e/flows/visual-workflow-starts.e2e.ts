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
 * Visual workflows that nobody starts by hand: on a schedule, and when someone pushes to GitHub. Also
 * a run whose web app stops halfway. In the serial group: the scheduled job here starts and goes on
 * with every workspace's runs.
 */
import { and, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { runCron } from "../helpers/cron";
import {
  connectGithub,
  createGithubRepository,
  enableGithubRepository,
  pushToGithub,
  redeliverGithubEvent,
  sendForgedGithubEvent,
  type GithubRepository,
} from "../helpers/github-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  patchWorkflow,
  readStepRuns,
  readStepStatuses,
  readWebhookUrl,
  readWorkflow,
  readWorkflowRuns,
  recordStep,
  seedPublishedWorkflow,
  sendWebhook,
  waitForWorkflowRuns,
  workflowDefinition,
} from "../helpers/visual-workflow-fixture";
import { openWebhookInbox, readWebhooks } from "../helpers/webhook-fixture";

const TEST_TIMEOUT_MS = 300_000;
const UI_WORK = { timeout: 30_000, interval: 500 };
const DAY_MS = 24 * 60 * 60 * 1000;
/** Starts scheduled workflows that are due, and goes on with runs that stopped. */
const SCHEDULER_CRON = "github-repository-automation-dispatch";
/** 9:00 in Ho Chi Minh City, which has no daylight saving time, is 2:00 UTC all year. */
const SCHEDULE = { cadence: "daily", hourUtc: 9, timezone: "Asia/Ho_Chi_Minh" };
const SLOT_HOUR_UTC = 2;

async function provisionProject() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Workflow starts E2E");
  return { page, owner, project };
}

/** The first 9:00 in Ho Chi Minh City after now. */
function nextSlot() {
  const now = new Date();
  const slot = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), SLOT_HOUR_UTC),
  );
  return slot > now ? slot : new Date(slot.getTime() + DAY_MS);
}

/** Moves a workflow's next start, as if the time until this slot had passed. */
async function reachSlot(workflowId: string, slot: Date) {
  await db
    .update(schema.visualWorkflows)
    .set({ nextRunAt: slot })
    .where(eq(schema.visualWorkflows.id, workflowId));
}

describe("workflows that start by themselves", () => {
  useE2eBrowser();

  // @journey flow.time
  it(
    "starts at its time in the chosen time zone, once, and not while it is off",
    async () => {
      const { page, project } = await provisionProject();
      const id = await seedPublishedWorkflow(
        page,
        project,
        workflowDefinition(
          "Every morning in Vietnam",
          [
            { id: "trigger", type: "trigger.scheduled", config: { schedule: SCHEDULE } },
            recordStep("record", { slot: "{{ trigger.scheduledRunAt }}" }),
          ],
          [["trigger", "record"]],
        ),
      );
      expect((await readWorkflow(id)).nextRunAt).toEqual(nextSlot());

      // Its time has not come.
      await runCron(SCHEDULER_CRON);
      expect(await readWorkflowRuns(id)).toEqual([]);

      const slot = new Date(nextSlot().getTime() - DAY_MS);
      await reachSlot(id, slot);
      await runCron(SCHEDULER_CRON);
      const run = await waitForWorkflowRuns(id, 1);
      expect(run).toMatchObject({ status: "succeeded", mode: "live", triggerSource: "scheduled" });
      expect((await readStepRuns(run.id)).record).toMatchObject([
        { output: { slot: slot.toISOString() } },
      ]);
      expect((await readWorkflow(id)).nextRunAt).toEqual(nextSlot());

      // The job runs again, also as if another server had not seen the first start.
      await runCron(SCHEDULER_CRON);
      await reachSlot(id, slot);
      await runCron(SCHEDULER_CRON);
      expect((await readWorkflow(id)).nextRunAt).toEqual(nextSlot());
      expect(await readWorkflowRuns(id)).toHaveLength(1);

      // Turned off, it has no next start. Turned on again, it does not make up for what it missed.
      await patchWorkflow(page, project, id, { status: "paused" });
      expect((await readWorkflow(id)).nextRunAt).toBeNull();
      await runCron(SCHEDULER_CRON);
      await patchWorkflow(page, project, id, { status: "active" });
      await runCron(SCHEDULER_CRON);
      expect((await readWorkflow(id)).nextRunAt).toEqual(nextSlot());
      expect(await readWorkflowRuns(id)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.push
  it(
    "starts once for a push to a branch it watches, and not for a forged one",
    async () => {
      const { page, owner, project } = await provisionProject();
      const repository = await createGithubRepository({ "en.json": '{ "home": "Home" }' });
      await connectGithub(page, owner, repository);
      await enableGithubRepository(page, repository);
      const id = await seedPublishedWorkflow(
        page,
        project,
        workflowDefinition(
          "On a push",
          [
            {
              id: "trigger",
              type: "trigger.github",
              config: {
                githubInstallationRepositoryId: await connectedRepositoryId(
                  project.organizationId,
                  repository,
                ),
                branches: ["main", "release/*"],
                events: ["push"],
              },
            },
            recordStep("record", {
              branch: "{{ trigger.pushBranch }}",
              before: "{{ trigger.commitBefore }}",
              after: "{{ trigger.commitAfter }}",
            }),
          ],
          [["trigger", "record"]],
        ),
      );

      const first = await pushToGithub(repository, { "en.json": '{ "home": "Start" }' });
      expect(first.deliveries).toMatchObject([{ event: "push", status: 200 }]);
      const run = await waitForWorkflowRuns(id, 1);
      expect(run).toMatchObject({ status: "succeeded", mode: "live", triggerSource: "github" });
      expect((await readStepRuns(run.id)).record).toMatchObject([
        { output: { branch: "main", after: first.commit } },
      ]);

      // GitHub may send an event twice. Nobody else may send one.
      const [delivery] = first.deliveries;
      expect(await redeliverGithubEvent(delivery!)).toMatchObject({ status: 200 });
      const forged = await sendForgedGithubEvent(delivery!, `sha256=${"0".repeat(64)}`);
      expect(forged.status).toBe(401);
      // A branch it does not watch starts nothing either. The next push shows they had their chance.
      const other = await pushToGithub(repository, { "en.json": "{}" }, "try-something");
      expect(other.deliveries).toMatchObject([{ event: "push", status: 200 }]);
      const release = await pushToGithub(repository, { "en.json": "{}" }, "release/2.0");
      const second = await waitForWorkflowRuns(id, 2);
      expect((await readStepRuns(second.id)).record).toMatchObject([
        { output: { branch: "release/2.0", after: release.commit } },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.crash
  it(
    "goes on after the web app stopped in a run, without repeating what was done",
    async () => {
      const { page, project } = await provisionProject();
      const ask = (id: string) => ({
        id,
        type: "action.http" as const,
        config: { method: "GET", url: `{{ trigger.body.${id} }}` },
      });
      const id = await seedPublishedWorkflow(
        page,
        project,
        workflowDefinition(
          "Two requests",
          [
            { id: "trigger", type: "trigger.webhook" },
            ask("first"),
            ask("second"),
            recordStep("after", { outcome: "done" }),
          ],
          [
            ["trigger", "first"],
            ["first", "second"],
            ["second", "after"],
          ],
        ),
      );
      const first = await openWebhookInbox();
      const second = await openWebhookInbox([{ hang: true }]);
      const url = await readWebhookUrl(page, project, id);
      const body = JSON.stringify({ first: first.url, second: second.url });
      // The web app may answer only when the run has ended, so the answer is not awaited here.
      const sent = sendWebhook(url, body);
      await vi.waitFor(async () => expect(await readWebhooks(second)).toHaveLength(1), {
        ...UI_WORK,
        interval: 100,
      });
      const [stopped] = await readWorkflowRuns(id);
      expect(await readStepStatuses(stopped!.id)).toMatchObject({
        first: "succeeded",
        second: "running",
      });

      // The web app holds a run while it works on it. One that stopped lets go after a few minutes.
      await db
        .update(schema.visualWorkflowRuns)
        .set({ leaseExpiresAt: new Date(Date.now() - 1_000) })
        .where(eq(schema.visualWorkflowRuns.id, stopped!.id));
      await runCron(SCHEDULER_CRON);
      const run = await waitForWorkflowRuns(id, 1);
      expect(run).toMatchObject({ id: stopped!.id, status: "succeeded", error: null });
      expect(await readStepStatuses(run.id)).toMatchObject({
        first: "succeeded",
        second: "succeeded",
        after: "succeeded",
      });
      // The app that let go stops as well, and does not run anything again.
      await sent;
      expect(await readWebhooks(first)).toHaveLength(1);
      expect(await readWebhooks(second)).toHaveLength(2);
      expect((await readStepRuns(run.id)).after).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );
});

/** What a workflow calls a connected repository: its row in the workspace. */
async function connectedRepositoryId(organizationId: string, repository: GithubRepository) {
  const [row] = await db
    .select({ id: schema.githubInstallationRepositories.id })
    .from(schema.githubInstallationRepositories)
    .where(
      and(
        eq(schema.githubInstallationRepositories.organizationId, organizationId),
        eq(schema.githubInstallationRepositories.fullName, repository.fullName),
      ),
    );
  return row!.id;
}
