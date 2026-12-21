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

import { and, asc, eq, inArray } from "drizzle-orm";
import type { Page } from "playwright";
import { expect } from "vite-plus/test";

import { inboxNotificationsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/inbox-notifications.messages";
import { nativeJobDetailContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-detail-content.messages";
import { db, schema } from "@/lib/database/client";
import { insertJobs } from "@/lib/job-change-events/job-writes";

import { e2eUrl, organizationPath } from "../constants";
import { openPage } from "../fixtures/browser";
import { seedSourceFile } from "./content-editor-fixture";
import { runCron } from "./cron";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { confirmInDialog, jobButton, jobPath } from "./job-page-fixture";
import { orgRequest, type GoSvcMethod } from "./members";
import { emulatorAccessToken } from "./session-cookie";
import type { Teammate } from "./job-template-fixture";
import { uiText } from "./ui-text";

const PAGE_TIMEOUT_MS = 60_000;
const UI_TIMEOUT_MS = 30_000;
const TARGET_LOCALE = "fr-FR";

type JobInsert = typeof schema.jobs.$inferInsert;
type NoticeType = (typeof schema.issueNotifications.$inferSelect)["type"];

export type PersonTask = { id: string; title: string };

export type PersonTaskStep = {
  title: string;
  /** Whose task it is. Leave it out for a task nobody has. */
  ownerUserId?: string;
  /** The team whose members may claim the task. */
  claimTeamId?: string;
  /** Tell the task's maker when nobody claimed it this long after it opened. */
  claimWithinHours?: number;
  dueAt?: Date;
};

/**
 * Seeds tasks for people on one new file, in French, all made by `makerUserId`: a post-edit, then
 * proofreads. Each waits for the one before it; the first is open. Every string has a
 * translation, so the tasks can be marked done.
 */
export async function seedPersonTasks(
  { organizationId, projectId }: NativeProjectFixture,
  makerUserId: string,
  steps: readonly PersonTaskStep[],
): Promise<PersonTask[]> {
  const name = randomUUID().slice(0, 8);
  const file = await seedSourceFile({ organizationId, projectId }, `locales/${name}.json`, [
    { key: `${name}.pay`, sourceText: `Pay now ${name}`, text: `Payer ${name}` },
  ]);
  const tasks: PersonTask[] = [];
  for (const [index, step] of steps.entries()) {
    const id = `job_${randomUUID()}`;
    const values: JobInsert = {
      id,
      organizationId,
      projectId,
      createdByUserId: makerUserId,
      ownerUserId: step.ownerUserId ?? null,
      assigneeType: step.ownerUserId ? "user" : null,
      assignmentMode: step.claimTeamId ? "claim" : "direct",
      claimWithinHours: step.claimWithinHours ?? null,
      kind: "proofread",
      status: index === 0 ? "waiting_for_review" : "queued",
      afterJobId: tasks.at(-1)?.id ?? null,
      dueAt: step.dueAt ?? null,
      inputPayload: {
        sourceFileId: file.storedFileId,
        sourceLocale: "en-US",
        targetLocales: [TARGET_LOCALE],
        metadata: {
          title: step.title,
          workflowTaskStep: index === 0 ? "edit" : "proofread",
          sourcePath: file.sourcePath,
        },
      },
    };
    // The audience goes in with the task: a scheduled job in between would find nobody to tell.
    await db.transaction(async (tx) => {
      await insertJobs(tx, { values, actorUserId: makerUserId });
      await tx.insert(schema.translationJobDetails).values({
        jobId: id,
        type: "file",
        sourceFileVersionId: file.versionId,
      });
      if (step.claimTeamId) {
        await tx.insert(schema.jobAudienceEntries).values({
          organizationId,
          jobId: id,
          kind: "team",
          teamId: step.claimTeamId,
          position: 0,
        });
      }
    });
    tasks.push({ id, title: step.title });
  }
  return tasks;
}

/** Adds people to a team, on top of the teams they are in. */
export async function joinTeam(teamId: string, people: readonly Teammate[]) {
  await db
    .insert(schema.teamMemberships)
    .values(people.map(({ userId }) => ({ teamId, userId, role: "member" as const })));
}

/** Calls go-svc as this person, as the app's pages do. */
export async function requestAs(
  person: Pick<Teammate, "identity">,
  method: GoSvcMethod,
  path: string,
  body?: unknown,
) {
  const token = await emulatorAccessToken(person.identity);
  return orgRequest(`Bearer ${token}`, person.identity.organizationSlug, method, path, body);
}

/**
 * Runs the scheduled job that opens waiting tasks and tells people about job changes, until every
 * change of these tasks has been handled. One run may leave some for the next.
 */
export async function announceChanges(tasks: readonly PersonTask[]) {
  const jobIds = tasks.map(({ id }) => id);
  await expect
    .poll(
      async () => {
        await runCron("job-change-events");
        const events = await db
          .select({ dispatchedAt: schema.jobChangeEvents.dispatchedAt })
          .from(schema.jobChangeEvents)
          .where(inArray(schema.jobChangeEvents.jobId, jobIds));
        return events.filter(({ dispatchedAt }) => dispatchedAt === null).length;
      },
      { timeout: PAGE_TIMEOUT_MS, interval: 500 },
    )
    .toBe(0);
}

/** Runs the scheduled job that reminds people about due and unclaimed tasks. */
export async function remind() {
  await runCron("issue-notification-digest");
}

export async function readNoticesOf(task: PersonTask, type?: NoticeType) {
  return db
    .select({
      type: schema.issueNotifications.type,
      recipientUserId: schema.issueNotifications.recipientUserId,
      // The Inbox links to this project's page for this job.
      projectId: schema.issueNotifications.projectId,
      jobId: schema.issueNotifications.jobId,
    })
    .from(schema.issueNotifications)
    .where(
      and(
        eq(schema.issueNotifications.jobId, task.id),
        type ? eq(schema.issueNotifications.type, type) : undefined,
      ),
    )
    .orderBy(asc(schema.issueNotifications.createdAt));
}

/** Expects exactly these notices about a task, in any order, each linking to its page. */
export async function expectNotices(
  project: NativeProjectFixture,
  task: PersonTask,
  expected: readonly (readonly [type: NoticeType, recipientUserId: string])[],
  only?: NoticeType,
) {
  const sorted = (pairs: readonly (readonly [string, string])[]) =>
    pairs.map(([type, userId]) => `${type} ${userId}`).sort();
  const notices = await readNoticesOf(task, only);
  expect(sorted(notices.map((notice) => [notice.type, notice.recipientUserId]))).toEqual(
    sorted(expected),
  );
  for (const notice of notices) {
    expect(notice).toMatchObject({ projectId: project.projectId, jobId: task.id });
  }
}

type InboxMessage = keyof typeof inboxNotificationsMessages;

/** Opens a task from its row in the signed-in person's Inbox, and waits for the task's page. */
export async function openTaskFromInbox(
  page: Page,
  project: NativeProjectFixture,
  task: PersonTask,
  labels: { typeLabel: InboxMessage; button: InboxMessage },
) {
  // The Inbox has no test ID: its row below is what to wait for.
  await page.goto(e2eUrl(organizationPath(project.organizationSlug, "/inbox")), {
    waitUntil: "domcontentloaded",
    timeout: PAGE_TIMEOUT_MS,
  });
  await page.getByRole("link").filter({ hasText: task.title }).click({ timeout: UI_TIMEOUT_MS });
  const panel = page.getByRole("region", {
    name: uiText(inboxNotificationsMessages.jobPanelLabel),
  });
  await panel
    .getByText(uiText(inboxNotificationsMessages[labels.typeLabel]), { exact: true })
    .first()
    .waitFor({ state: "visible" });
  // A link that looks like a button, and has that role.
  await panel
    .getByRole("button", { name: uiText(inboxNotificationsMessages[labels.button]) })
    .click();
  await page.waitForURL(
    (url) => url.pathname.endsWith(`/projects/${project.projectId}/jobs/${task.id}`),
    {
      timeout: PAGE_TIMEOUT_MS,
    },
  );
  await page
    .getByTestId("page-job-detail")
    .getByText(task.title)
    .first()
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** Opens a task's page. */
export async function openTask(page: Page, project: NativeProjectFixture, task: PersonTask) {
  await openPage(page, jobPath(project, task.id), "page-job-detail");
}

/** Marks the task on the open page done, and confirms it. */
export async function markDone(page: Page) {
  await jobButton(page, nativeJobDetailContentMessages.markTaskDone).click({
    timeout: UI_TIMEOUT_MS,
  });
  await confirmInDialog(page, nativeJobDetailContentMessages.markTaskDone);
}
