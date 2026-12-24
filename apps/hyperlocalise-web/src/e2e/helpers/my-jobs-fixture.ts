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

import type { Page } from "playwright";
import { expect } from "vite-plus/test";

import { jobsPageViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/jobs-page-view.messages";
import type { MyJobsIntent } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/my-jobs-model";
import { db, schema } from "@/lib/database/client";
import { insertJobs } from "@/lib/job-change-events/job-writes";

import { organizationPath } from "../constants";
import { openPage } from "../fixtures/browser";
import type { SeededFile } from "./content-editor-fixture";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import type { JobsListStatus } from "./jobs-list-fixture";
import { uiText } from "./ui-text";

const DAY_MS = 86_400_000;
const LIST_TIMEOUT_MS = 30_000;

export type MyJobSeed = {
  title: string;
  status: JobsListStatus;
  /** An AI translation, or a person's post-edit or proofread. */
  step: "translate" | "edit" | "proofread";
  makerUserId: string;
  ownerUserId: string | null;
  /** The file it works on. A job without one has nothing to open in the editor. */
  file?: SeededFile;
  targetLocale?: string;
  updatedDaysAgo?: number;
  dueInDays?: number;
  /** The job this one waits for. */
  afterJobId?: string;
};

/** Adds jobs to a project in one write, and returns their ids in the same order. */
export async function seedMyJobs(
  { organizationId, projectId }: NativeProjectFixture,
  seeds: readonly MyJobSeed[],
) {
  const now = Date.now();
  const rows = seeds.map((seed) => {
    const updatedAt = new Date(now - (seed.updatedDaysAgo ?? 0) * DAY_MS);
    return {
      id: `job_${randomUUID()}`,
      organizationId,
      projectId,
      createdByUserId: seed.makerUserId,
      ownerUserId: seed.ownerUserId,
      assigneeType: seed.ownerUserId ? ("user" as const) : null,
      kind: seed.step === "translate" ? ("translation" as const) : ("proofread" as const),
      status: seed.status,
      afterJobId: seed.afterJobId ?? null,
      createdAt: updatedAt,
      updatedAt,
      dueAt: seed.dueInDays === undefined ? null : new Date(now + seed.dueInDays * DAY_MS),
      inputPayload: {
        ...(seed.file ? { sourceFileId: seed.file.storedFileId } : {}),
        sourceLocale: "en-US",
        targetLocales: [seed.targetLocale ?? "fr-FR"],
        metadata: {
          title: seed.title,
          ...(seed.step === "translate" ? {} : { workflowTaskStep: seed.step }),
          ...(seed.file ? { sourcePath: seed.file.sourcePath } : {}),
        },
      },
    };
  });
  await insertJobs(db, { values: rows });
  const details = rows.flatMap(({ id }, index) => {
    const file = seeds[index]!.file;
    return file ? [{ jobId: id, type: "file" as const, sourceFileVersionId: file.versionId }] : [];
  });
  if (details.length > 0) await db.insert(schema.translationJobDetails).values(details);
  return rows.map(({ id }) => id);
}

export function myJobsPath(organizationSlug: string, query = "") {
  return organizationPath(organizationSlug, `/my-jobs${query}`);
}

export async function openMyJobs(page: Page, organizationSlug: string, query = "") {
  await openPage(page, myJobsPath(organizationSlug, query), "page-my-jobs");
}

export function myJobsSection(page: Page, intent: MyJobsIntent) {
  return page.locator(`[data-my-jobs-section="${intent}"]`);
}

/** Opens a section that starts folded: No recent activity, or Completed. */
export async function unfoldSection(page: Page, intent: MyJobsIntent) {
  const section = myJobsSection(page, intent);
  await section.locator("button[aria-expanded=false]").first().click({ timeout: LIST_TIMEOUT_MS });
  await section.locator("[data-job-id]").first().waitFor({ state: "visible" });
}

/** The row of one job. */
export function myJobRow(page: Page, jobId: string) {
  return page.locator(`[data-my-jobs-section] [data-job-id="${jobId}"]`);
}

/** Waits until a section shows exactly these jobs from top to bottom. */
export async function expectRowsInOrder(
  page: Page,
  intent: MyJobsIntent,
  jobIds: readonly string[],
) {
  await expect
    .poll(
      () =>
        myJobsSection(page, intent)
          .locator("[data-job-id]")
          .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-job-id"))),
      { timeout: LIST_TIMEOUT_MS },
    )
    .toEqual([...jobIds]);
}

/** Waits until the page has these sections from top to bottom, and no other. */
export async function expectSections(page: Page, intents: readonly MyJobsIntent[]) {
  await expect
    .poll(
      () =>
        page
          .locator("[data-my-jobs-section]")
          .evaluateAll((sections) =>
            sections.map((section) => section.getAttribute("data-my-jobs-section")),
          ),
      { timeout: LIST_TIMEOUT_MS },
    )
    .toEqual([...intents]);
}

/** A tab's name ends with its number of active jobs, when it has any. */
export function myJobsTab(page: Page, tab: "assigned" | "created") {
  const label = uiText(
    tab === "assigned"
      ? jobsPageViewMessages.sectionAssignedToMe
      : jobsPageViewMessages.sectionCreatedByMe,
  );
  return page.getByRole("tab", { name: new RegExp(`^${label}`) });
}
