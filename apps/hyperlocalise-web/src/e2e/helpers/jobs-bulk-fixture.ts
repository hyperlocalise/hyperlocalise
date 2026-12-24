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

import { and, eq, inArray } from "drizzle-orm";
import type { Locator, Page } from "playwright";

import { jobsBulkActionBarMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/jobs-bulk-action-bar.messages";
import { jobsGroupedListMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/jobs-grouped-list.messages";
import { db, schema } from "@/lib/database/client";
import { insertJobs } from "@/lib/job-change-events/job-writes";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

import { organizationPath } from "../constants";
import { openPage, waitForSettledPage } from "../fixtures/browser";
import type { EmulatorIdentity } from "./emulator-identity";
import { localIds } from "./library-fixture";
import { selectionBar } from "./selection-bar";
import { uiText } from "./ui-text";

export type JobsBulkFixture = {
  organizationId: string;
  organizationSlug: string;
  projectId: string;
  /** Makes every task title of this fixture unique, so a checkbox's name finds one row. */
  suffix: string;
};

/** A project in the admin's default team, for the tasks of one test. The admin must have signed in. */
export async function provisionJobsBulkFixture(admin: EmulatorIdentity): Promise<JobsBulkFixture> {
  const { organizationId } = await localIds(admin);
  const team = await ensureDefaultWorkspaceTeam(organizationId);
  const suffix = randomUUID().slice(0, 8);
  const projectId = `project_${randomUUID()}`;
  await db.insert(schema.projects).values({
    id: projectId,
    organizationId,
    teamId: team.id,
    name: `Jobs bulk E2E ${suffix}`,
    description: "",
    translationContext: "",
    sourceLocale: "en-US",
    targetLocales: ["fr-FR"],
  });
  return { organizationId, organizationSlug: admin.organizationSlug, projectId, suffix };
}

export type SeededTask = { id: string; title: string };

/**
 * Seeds a post-edit task for people in the fixture's project. Open (waiting for its person) unless
 * a status is given; one that comes after another task waits, queued, until that one is done.
 */
export async function seedTask(
  fixture: JobsBulkFixture,
  name: string,
  input: {
    status?: (typeof schema.jobs.$inferInsert)["status"];
    afterJobId?: string;
    ownerUserId?: string;
  } = {},
): Promise<SeededTask> {
  const id = `job_${randomUUID()}`;
  const title = `${name} ${fixture.suffix}`;
  await insertJobs(db, {
    values: {
      id,
      organizationId: fixture.organizationId,
      projectId: fixture.projectId,
      ownerUserId: input.ownerUserId ?? null,
      assigneeType: input.ownerUserId ? "user" : null,
      kind: "proofread",
      status: input.status ?? (input.afterJobId ? "queued" : "waiting_for_review"),
      afterJobId: input.afterJobId ?? null,
      inputPayload: {
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
        metadata: { title, workflowTaskStep: "edit" },
      },
    },
  });
  await db.insert(schema.translationJobDetails).values({ jobId: id, type: "keys" });
  return { id, title };
}

/** Seeds a chain of tasks, each coming after the one before it. */
export async function seedChain(fixture: JobsBulkFixture, names: readonly string[]) {
  const chain: SeededTask[] = [];
  for (const name of names) {
    chain.push(await seedTask(fixture, name, { afterJobId: chain.at(-1)?.id }));
  }
  return chain;
}

export type StoredTask = {
  id: string;
  status: string;
  ownerUserId: string | null;
  dueAt: Date | null;
};

/** The tasks as stored now, in the order asked; a deleted task is left out. */
export async function readTasks(tasks: readonly SeededTask[]): Promise<StoredTask[]> {
  const rows = await db
    .select({
      id: schema.jobs.id,
      status: schema.jobs.status,
      ownerUserId: schema.jobs.ownerUserId,
      dueAt: schema.jobs.dueAt,
    })
    .from(schema.jobs)
    .where(
      inArray(
        schema.jobs.id,
        tasks.map((task) => task.id),
      ),
    );
  const byId = new Map(rows.map((row) => [row.id, row]));
  return tasks.flatMap((task) => {
    const row = byId.get(task.id);
    return row ? [row] : [];
  });
}

/** Who was told they were given each of these tasks. */
export async function readAssignedNotices(tasks: readonly SeededTask[]) {
  return db
    .select({
      jobId: schema.issueNotifications.jobId,
      recipientUserId: schema.issueNotifications.recipientUserId,
    })
    .from(schema.issueNotifications)
    .where(
      and(
        inArray(
          schema.issueNotifications.jobId,
          tasks.map((task) => task.id),
        ),
        eq(schema.issueNotifications.type, "job_assigned"),
      ),
    );
}

/** Opens the workspace's Jobs list, which shows jobs as rows, and waits for it to load. */
export async function openJobsList(page: Page, organizationSlug: string) {
  await openPage(page, organizationPath(organizationSlug, "/jobs"), "page-jobs");
  await waitForSettledPage(page);
}

export function jobCheckbox(page: Page, task: SeededTask) {
  return page.getByRole("checkbox", {
    name: uiText(jobsGroupedListMessages.selectJobAria, { name: task.title }),
    exact: true,
  });
}

/** Ticks the tasks' rows, waiting for each to show first. */
export async function tickTasks(page: Page, tasks: readonly SeededTask[]) {
  for (const task of tasks) {
    const checkbox = jobCheckbox(page, task);
    await checkbox.waitFor({ state: "visible", timeout: 30_000 });
    await checkbox.click();
  }
  await selectionBar(page, tasks.length).waitFor({ state: "visible" });
}

export function bulkBar(page: Page): Locator {
  return selectionBar(page);
}

export function bulkButton(page: Page, label: keyof typeof jobsBulkActionBarMessages) {
  return bulkBar(page).getByRole("button", {
    name: uiText(jobsBulkActionBarMessages[label]),
    exact: true,
  });
}

/** Waits until the bar for selected jobs says this about the last action, by its whole line. */
export async function waitForBulkResult(page: Page, text: string) {
  await page
    .locator('[data-slot="selection-result"]')
    .getByText(text, { exact: true })
    .waitFor({ state: "visible", timeout: 30_000 });
}
