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

import { and, asc, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { jobActivityViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-activity-view.messages";
import { nativeJobDetailContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-detail-content.messages";
import { db, schema } from "@/lib/database/client";
import { insertJobs } from "@/lib/job-change-events/job-writes";

import { organizationPath } from "../constants";
import { openPage } from "../fixtures/browser";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { uploadFileInBrowser } from "./project-files";
import { BACKGROUND_WORK } from "./public-api";
import { uiPattern, uiText } from "./ui-text";

const PAGE_TIMEOUT_MS = 60_000;
const UI_TIMEOUT_MS = 30_000;
const TARGET_LOCALE = "fr-FR";

type MessageDescriptor = Parameters<typeof uiText>[0];

/** A step of a seeded chain. Each comes after the one before it. */
export type ChainStep =
  | {
      /** An AI translation of strings, which a person can retry, cancel or mark failed. */
      kind: "agent";
      status: "queued" | "running" | "failed";
      /** A workflow run that never answers, so the job stays where it is. */
      workflowRunId?: string;
      title: string;
    }
  | {
      /** A person's post-edit or proofread of strings. */
      kind: "task";
      status: "queued" | "waiting_for_review";
      ownerUserId: string;
      title: string;
    };

/**
 * Inserts jobs on these strings, each after the one before it, all made by `createdByUserId`, so
 * a translator is neither a manager nor their creator. String jobs have the Activity feed.
 */
export async function seedJobChain(
  project: NativeProjectFixture,
  input: { createdByUserId: string; keyIds: readonly string[]; steps: readonly ChainStep[] },
) {
  const ids: string[] = [];
  for (const step of input.steps) {
    const id = `job_${randomUUID()}`;
    const metadata =
      step.kind === "agent"
        ? { title: step.title }
        : { title: step.title, workflowTaskStep: ids.length === 0 ? "edit" : "proofread" };
    await insertJobs(db, {
      values: {
        id,
        organizationId: project.organizationId,
        projectId: project.projectId,
        createdByUserId: input.createdByUserId,
        afterJobId: ids.at(-1) ?? null,
        kind: step.kind === "agent" ? "translation" : "proofread",
        status: step.status,
        ...(step.kind === "agent"
          ? {
              assigneeType: "agent" as const,
              ownerUserId: null,
              workflowRunId: step.workflowRunId ?? null,
              lastError: step.status === "failed" ? "The AI mock was asked to fail" : null,
            }
          : { assigneeType: "user" as const, ownerUserId: step.ownerUserId }),
        inputPayload: { sourceLocale: "en-US", targetLocales: [TARGET_LOCALE], metadata },
      },
    });
    await db.insert(schema.translationJobDetails).values({ jobId: id, type: "keys" });
    await db
      .insert(schema.translationJobKeys)
      .values(input.keyIds.map((translationKeyId) => ({ jobId: id, translationKeyId })));
    ids.push(id);
  }
  return ids;
}

export function jobPath(project: NativeProjectFixture, jobId: string) {
  return organizationPath(project.organizationSlug, `/projects/${project.projectId}/jobs/${jobId}`);
}

/** Opens a job's page and waits until the job has loaded. */
export async function openJobPage(page: Page, project: NativeProjectFixture, jobId: string) {
  await openPage(page, jobPath(project, jobId), "page-job-detail");
  await page
    .getByRole("heading", { name: uiText(jobActivityViewMessages.heading), exact: true })
    .or(page.getByRole("link", { name: uiText(nativeJobDetailContentMessages.openEditor) }))
    .first()
    .waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
}

/**
 * Opens a job's page and returns the `Authorization` header it sent to go-svc, so a test can send
 * the requests the page does not offer, as this person.
 */
export async function openJobPageWithAuthorization(
  page: Page,
  project: NativeProjectFixture,
  jobId: string,
) {
  const jobApiPath = `/v1/orgs/${project.organizationSlug}/jobs/${jobId}`;
  const [request] = await Promise.all([
    page.waitForRequest(
      (candidate) =>
        candidate.method() === "GET" && new URL(candidate.url()).pathname === jobApiPath,
      { timeout: PAGE_TIMEOUT_MS },
    ),
    openJobPage(page, project, jobId),
  ]);
  const { authorization } = await request.allHeaders();
  if (!authorization) {
    throw new Error("The job page sent no Authorization header to go-svc");
  }
  return authorization;
}

/**
 * Opens a job's page and keeps showing the job as it was then: the page's later reads of the job
 * get the first answer. That is a tab left open while someone else changes the job, without the
 * page's polling catching up first.
 */
export async function openStaleJobPage(page: Page, project: NativeProjectFixture, jobId: string) {
  const jobApiPath = `/v1/orgs/${project.organizationSlug}/jobs/${jobId}`;
  const isJobRead = (url: URL) => url.pathname === jobApiPath;
  // The page may already show this job. Leave it, so that the first answer is the new page's.
  await page.goto("about:blank");
  const [first] = await Promise.all([
    page.waitForResponse(
      (response) => response.request().method() === "GET" && isJobRead(new URL(response.url())),
      { timeout: PAGE_TIMEOUT_MS },
    ),
    openJobPage(page, project, jobId),
  ]);
  const stale = (await first.json()) as unknown;
  await page.route(isJobRead, async (route) => {
    if (route.request().method() !== "GET") {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    await route.fulfill({ response, json: stale });
  });
  // Waits for an answer still on its way: unrouting under it makes its handler throw.
  return () => page.unrouteAll({ behavior: "wait" });
}

export function jobButton(page: Page, message: MessageDescriptor) {
  return page.getByRole("button", { name: uiText(message), exact: true });
}

/** Opens the run's timeline on an open job page, and waits until it says why a language failed. */
export async function expectLanguageFailure(page: Page, reason: MessageDescriptor) {
  await jobButton(page, jobActivityViewMessages.showTimeline).click({ timeout: UI_TIMEOUT_MS });
  await page
    .getByText(uiPattern(reason))
    .first()
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** Opens "More job actions" and clicks one of its items. */
export async function chooseJobAction(page: Page, message: MessageDescriptor) {
  await jobButton(page, nativeJobDetailContentMessages.moreActions).click({
    timeout: UI_TIMEOUT_MS,
  });
  await page
    .getByRole("menuitem", { name: uiText(message), exact: true })
    .click({ timeout: UI_TIMEOUT_MS });
}

/** Clicks a button of the open confirmation dialog. */
export async function confirmInDialog(page: Page, message: MessageDescriptor) {
  const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog")).last();
  await dialog
    .getByRole("button", { name: uiText(message), exact: true })
    .click({ timeout: UI_TIMEOUT_MS });
}

function toasts(page: Page, text: string) {
  return page.locator("[data-sonner-toast]").filter({ hasText: text });
}

/** Waits for a toast with this text. */
export async function expectToast(page: Page, text: string) {
  await toasts(page, text).first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** Waits until the page has shown this toast `count` times in all. */
export async function expectToastCount(page: Page, text: string, count: number) {
  await vi.waitFor(
    async () => {
      expect(await toasts(page, text).count()).toBeGreaterThanOrEqual(count);
    },
    { timeout: UI_TIMEOUT_MS, interval: 250 },
  );
}

/** The row of the job's Activity that says this, with the time it happened. */
export function activityRow(page: Page, text: string | RegExp) {
  // The innermost item: a list around the rows has their text too.
  return page
    .getByRole("listitem")
    .filter({ hasText: text })
    .filter({ hasNot: page.getByRole("listitem") });
}

/** Waits for an Activity row that says this, and checks it shows when. */
export async function expectActivity(page: Page, text: string) {
  const row = activityRow(page, text);
  await row.first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  expect(await row.first().locator("time").count()).toBe(1);
}

/** Checks what the open job page says about one language. */
export async function expectLanguageCounts(
  page: Page,
  locale: string,
  counts: { translated: number; total: number; held?: number },
) {
  const row = activityRow(page, locale).filter({
    hasText: uiText(jobActivityViewMessages.localeProgress, {
      translated: counts.translated,
      total: counts.total,
    }),
  });
  await row.first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  const text = await row.first().innerText();
  const leftForPeople = uiText(jobActivityViewMessages.localeHeld, { count: counts.held ?? "" });
  expect(text.includes(leftForPeople.trim()), `${locale} strings left for people: ${text}`).toBe(
    counts.held !== undefined,
  );
}

/** The name the app shows for a person: their full name, else their email address. */
export async function displayNameOf(userId: string) {
  const [user] = await db
    .select({
      firstName: schema.users.firstName,
      lastName: schema.users.lastName,
      email: schema.users.email,
    })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim();
  return name || user!.email;
}

/** The same name, for someone a test knows only by their email address. */
export async function displayNameOfEmail(email: string) {
  const [user] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.email, email))
    .limit(1);
  return displayNameOf(user!.id);
}

export async function readJob(jobId: string) {
  const [job] = await db
    .select({
      id: schema.jobs.id,
      status: schema.jobs.status,
      ownerUserId: schema.jobs.ownerUserId,
      dueAt: schema.jobs.dueAt,
      afterJobId: schema.jobs.afterJobId,
      workflowRunId: schema.jobs.workflowRunId,
      lastError: schema.jobs.lastError,
      outcomePayload: schema.jobs.outcomePayload,
      inputPayload: schema.jobs.inputPayload,
    })
    .from(schema.jobs)
    .where(eq(schema.jobs.id, jobId))
    .limit(1);
  if (!job) {
    throw new Error(`No job ${jobId}`);
  }
  const metadata = (job.inputPayload as { metadata?: Record<string, string> } | null)?.metadata;
  return { ...job, title: metadata?.title, description: metadata?.description };
}

export async function readStatuses(jobIds: readonly string[]) {
  return Promise.all(jobIds.map(async (jobId) => (await readJob(jobId)).status));
}

/** What the job's history recorded, oldest first. */
export async function readJobEvents(jobId: string) {
  return db
    .select({
      type: schema.jobEvents.type,
      actorUserId: schema.jobEvents.actorUserId,
      payload: schema.jobEvents.payload,
    })
    .from(schema.jobEvents)
    .where(eq(schema.jobEvents.jobId, jobId))
    .orderBy(asc(schema.jobEvents.createdAt), asc(schema.jobEvents.id));
}

/** The events people caused: everything a workflow run did not write. */
export async function readActionEvents(jobId: string) {
  const events = await readJobEvents(jobId);
  return events.filter((event) => event.actorUserId !== null);
}

/** Who was told about a job, and why, oldest first. */
export async function readNotices(jobId: string) {
  return db
    .select({
      type: schema.issueNotifications.type,
      recipientUserId: schema.issueNotifications.recipientUserId,
    })
    .from(schema.issueNotifications)
    .where(eq(schema.issueNotifications.jobId, jobId))
    .orderBy(asc(schema.issueNotifications.createdAt));
}

export type SourceFile = { name: string; content: string; keys: readonly string[] };

/** Uploads the files and waits until their strings are in the project. */
export async function uploadSources(
  page: Page,
  project: NativeProjectFixture,
  files: readonly SourceFile[],
) {
  for (const file of files) {
    await uploadFileInBrowser(page, project, {
      name: file.name,
      mimeType: "application/json",
      content: file.content,
    });
  }
  await vi.waitFor(async () => {
    const keys = await db
      .select({ key: schema.projectTranslationKeys.key })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.projectId, project.projectId));
    expect(keys.map(({ key }) => key).sort()).toEqual(files.flatMap((file) => file.keys).sort());
  }, BACKGROUND_WORK);
}

/** The project's AI translation jobs, oldest first. */
export async function readTranslationJobs(projectId: string) {
  return db
    .select({ id: schema.jobs.id, status: schema.jobs.status })
    .from(schema.jobs)
    .where(and(eq(schema.jobs.projectId, projectId), eq(schema.jobs.kind, "translation")))
    .orderBy(asc(schema.jobs.createdAt), asc(schema.jobs.id));
}

/** The project's saved translations in one language, by string key. */
export async function readSavedTranslations(projectId: string, targetLocale = TARGET_LOCALE) {
  return db
    .select({
      key: schema.projectTranslationKeys.key,
      text: schema.projectTranslations.text,
    })
    .from(schema.projectTranslations)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslationKeys.id, schema.projectTranslations.translationKeyId),
    )
    .where(
      and(
        eq(schema.projectTranslations.projectId, projectId),
        eq(schema.projectTranslations.targetLocale, targetLocale),
      ),
    )
    .orderBy(asc(schema.projectTranslationKeys.key));
}

/** How many revisions each string has in one language, by string key. */
export async function readRevisionCounts(projectId: string, targetLocale = TARGET_LOCALE) {
  const rows = await db
    .select({ key: schema.projectTranslationKeys.key })
    .from(schema.projectTranslationRevisions)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslationKeys.id, schema.projectTranslationRevisions.translationKeyId),
    )
    .where(
      and(
        eq(schema.projectTranslationRevisions.projectId, projectId),
        eq(schema.projectTranslationRevisions.targetLocale, targetLocale),
      ),
    );
  const counts: Record<string, number> = {};
  for (const { key } of rows) counts[key] = (counts[key] ?? 0) + 1;
  return counts;
}
