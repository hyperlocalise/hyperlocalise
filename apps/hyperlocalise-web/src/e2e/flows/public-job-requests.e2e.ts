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
 * What an integration may ask of `POST /v1/jobs`: one job for many languages, strings picked by
 * tag, and a task with its details. A request that is refused says why and makes no job.
 */
import { randomUUID } from "node:crypto";

import { asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import { issueAssigneePickerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-assignee-picker.messages";
import { createJobDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/create-job-dialog.messages";
import { jobActivityViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-activity-view.messages";
import { jobDetailEditableTitleMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-detail-editable-title.messages";
import { jobFailureNoticeMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-failure-notice.messages";
import { nativeJobDueDateFieldMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-due-date-field.messages";
import { db, schema } from "@/lib/database/client";
import { COMMON_LOCALES } from "@/lib/i18n/locales";

import { useE2eBrowser } from "../fixtures/browser";
import { downloadJobOutput, FILE_JOB_WORK, waitForFileJob } from "../helpers/file-job-fixture";
import { openJobPage, readJob as readSavedJob } from "../helpers/job-page-fixture";
import { addTeammate, openCreateJobDialog, submitCreateJob } from "../helpers/job-template-fixture";
import { publicApiJson } from "../helpers/public-api";
import {
  createJob,
  keyJob,
  postJob,
  projectJobCount,
  provisionProjectWithStrings,
  readJob,
} from "../helpers/public-jobs-fixture";
import { uiPattern, uiText } from "../helpers/ui-text";
import { expectFailure } from "../helpers/failure-notice";

const UI_TIMEOUT_MS = 30_000;
/** A job with a failed language runs `hl` again for each of its languages in turn. */
const MANY_LANGUAGES_WORK = { ...FILE_JOB_WORK, timeout: 480_000 };
const TEST_TIMEOUT_MS = 300_000;
const MANY_LANGUAGES_TEST_TIMEOUT_MS = 900_000;

/** The most target languages a job may have. */
const LANGUAGE_LIMIT = 40;
/** One language more than a job may have. */
const TOO_MANY_LOCALES = COMMON_LOCALES.filter(
  (locale) => locale !== "en" && locale !== "en-US",
).slice(0, LANGUAGE_LIMIT + 1);
const TOO_MANY_LOCALES_MESSAGE = "A job can have at most 40 target languages (got 41)";
const LOCALES_25 = COMMON_LOCALES.filter((locale) => !locale.startsWith("en")).slice(0, 25);

function fileJob(projectId: string, sourceFileId: string, targetLocales: string[]) {
  return {
    type: "file",
    projectId,
    fileInput: { sourceFileId, fileFormat: "json", sourceLocale: "en-US", targetLocales },
  };
}

/** The project's saved translations: by language, then by key. */
async function readTranslationsByLocale(projectId: string) {
  const rows = await db
    .select({
      locale: schema.projectTranslations.targetLocale,
      key: schema.projectTranslationKeys.key,
      text: schema.projectTranslations.text,
    })
    .from(schema.projectTranslations)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslationKeys.id, schema.projectTranslations.translationKeyId),
    )
    .where(eq(schema.projectTranslations.projectId, projectId));
  const byLocale: Record<string, Record<string, string>> = {};
  for (const { locale, key, text } of rows) {
    (byLocale[locale] ??= {})[key] = text;
  }
  return byLocale;
}

/** What the AI mock answers for these strings in each language. */
function mockTranslations(source: Record<string, string>, locales: readonly string[]) {
  return Object.fromEntries(
    locales.map((locale) => [
      locale,
      Object.fromEntries(Object.entries(source).map(([key, text]) => [key, `[${locale}] ${text}`])),
    ]),
  );
}

/** The keys a key job covers. */
async function readJobKeys(jobId: string) {
  const rows = await db
    .select({ key: schema.projectTranslationKeys.key })
    .from(schema.translationJobKeys)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslationKeys.id, schema.translationJobKeys.translationKeyId),
    )
    .where(eq(schema.translationJobKeys.jobId, jobId))
    .orderBy(asc(schema.projectTranslationKeys.key));
  return rows.map(({ key }) => key);
}

async function addTag(secret: string, projectId: string, tag: string, keys: string[]) {
  const { updated } = await publicApiJson<{ updated: number }>(
    secret,
    `/v1/projects/${projectId}/strings/bulk-update`,
    200,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ keys, addTags: [tag] }),
    },
  );
  expect(updated).toBe(keys.length);
}

describe("requests to the public jobs API", () => {
  useE2eBrowser();

  // @journey dev.job.many
  it(
    "translates a file into 25 languages with one job",
    async () => {
      const source = { "home.title": "Welcome back", "home.cta": "Start now" };
      const { project, file, writer, reader } = await provisionProjectWithStrings(source, {
        targetLocales: LOCALES_25,
      });
      const { projectId } = project;

      const created = await createJob(writer, fileJob(projectId, file.id, LOCALES_25));
      expect(created).toMatchObject({ type: "file", status: "queued" });
      const finished = await waitForFileJob(created.id, MANY_LANGUAGES_WORK);
      expect(finished).toMatchObject({ status: "succeeded", lastError: null });
      expect(finished.outcome.failedLocales).toBeUndefined();

      // One output file for each language, which the API lists as well.
      const job = await readJob(reader, created.id);
      expect(job).toMatchObject({
        status: "succeeded",
        targetLocales: LOCALES_25,
        failedLocales: [],
        followUpJobId: null,
      });
      expect(job.outputFiles?.map(({ locale }) => locale).sort()).toEqual(LOCALES_25.toSorted());
      expect(new Set(job.outputFiles?.map(({ fileId }) => fileId)).size).toBe(LOCALES_25.length);

      const translated = mockTranslations(source, LOCALES_25);
      expect(await readTranslationsByLocale(projectId)).toEqual(translated);
      for (const locale of LOCALES_25) {
        const output = await downloadJobOutput(reader, finished.outcome, locale);
        expect(JSON.parse(output.text), locale).toEqual(translated[locale]);
      }
      expect(await projectJobCount(projectId)).toBe(1);
    },
    MANY_LANGUAGES_TEST_TIMEOUT_MS,
  );

  // @journey dev.job.many
  it(
    "delivers the other 24 languages when one fails, and names that one",
    async () => {
      const failing = "sv-SE";
      const delivered = LOCALES_25.filter((locale) => locale !== failing);
      expect(delivered).toHaveLength(24);
      // The AI mock refuses this string in one language only.
      const source = { broken: `MOCK_AI_FAIL_${failing}`, fine: "Sign out" };
      const { page, project, file, writer, reader } = await provisionProjectWithStrings(source, {
        targetLocales: LOCALES_25,
      });
      const { projectId } = project;

      const created = await createJob(writer, fileJob(projectId, file.id, LOCALES_25));
      const finished = await waitForFileJob(created.id, MANY_LANGUAGES_WORK);
      expect(finished.status).toBe("succeeded");
      expect(finished.outcome.failedLocales).toEqual([failing]);

      // The API says so too: the job succeeded, without this language.
      const job = await readJob(reader, created.id);
      expect(job).toMatchObject({
        status: "succeeded",
        failedLocales: [failing],
        followUpJobId: finished.outcome.followUpJobId,
      });
      expect(job.outputFiles?.map(({ locale }) => locale).sort()).toEqual(delivered.toSorted());
      const translated = mockTranslations(source, delivered);
      for (const locale of delivered) {
        const output = await downloadJobOutput(reader, finished.outcome, locale);
        expect(JSON.parse(output.text), locale).toEqual(translated[locale]);
      }
      const saved = await readTranslationsByLocale(projectId);
      expect(saved).toMatchObject(translated);
      expect(saved[failing]?.broken).toBeUndefined();

      // The failed language is tried again once, alone, and fails the same way.
      const followUpId = finished.outcome.followUpJobId;
      expect(followUpId).toBeTruthy();
      const followUp = await waitForFileJob(followUpId!, MANY_LANGUAGES_WORK);
      expect(followUp).toMatchObject({ status: "failed", outcome: { failedLocales: [failing] } });
      expect(await readJob(reader, followUpId!)).toMatchObject({
        status: "failed",
        targetLocales: [failing],
        failedLocales: [failing],
        followUpJobId: null,
      });
      expect(await projectJobCount(projectId)).toBe(2);

      // The job's page names the language and links to the retry.
      await openJobPage(page, project, created.id);
      const notice = page
        .locator("[data-slot='alert']")
        .filter({ hasText: uiText(jobFailureNoticeMessages.partialTitle) });
      await notice.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      // It gives the language's progress once the job's history has loaded, and its name before.
      const namesFailed = [
        uiPattern(jobActivityViewMessages.progressUpdate, { locale: failing, total: 2 }),
        uiPattern(jobFailureNoticeMessages.failedLocales, { locales: failing }),
      ];
      const noticeText = (await notice.textContent()) ?? "";
      expect(
        namesFailed.some((pattern) => pattern.test(noticeText)),
        noticeText,
      ).toBe(true);
      expect(
        await notice
          .getByRole("link", { name: uiText(jobFailureNoticeMessages.followUpLink) })
          .getAttribute("href"),
      ).toContain(followUpId);
    },
    MANY_LANGUAGES_TEST_TIMEOUT_MS,
  );

  // @journey dev.job.people
  it(
    "gives people a task on the strings that carry both tags, and refuses tags no string has",
    async () => {
      const { project, writer, reader } = await provisionProjectWithStrings({
        "cart.pay": "Pay now",
        "cart.ship": "Ship today",
        "home.title": "Home",
        "legal.terms": "Terms of sale",
      });
      const { projectId } = project;
      await addTag(writer, projectId, "spring", ["cart.pay", "cart.ship", "home.title"]);
      await addTag(writer, projectId, "checkout", ["cart.pay", "cart.ship", "legal.terms"]);
      await addTag(writer, projectId, "legal", ["legal.terms"]);
      const taggedJob = (tags: string[]) => ({
        type: "keys",
        projectId,
        title: "Spring checkout",
        keysInput: { sourceLocale: "en-US", targetLocales: ["fr-FR"], tags },
      });

      // A tag no string has, and two tags that no one string carries together.
      for (const tags of [["no-such-tag"], ["spring", "legal"]]) {
        expect(await postJob(writer, taggedJob(tags)), tags.join()).toEqual({
          status: 400,
          body: {
            error: "no_strings_matched",
            message: "No visible strings in the project's files match the selection",
          },
        });
      }
      expect(await projectJobCount(projectId)).toBe(0);

      const job = await createJob(writer, taggedJob(["spring", "checkout"]));
      expect(job).toMatchObject({ type: "keys", status: "waiting_for_review" });
      expect(await readJobKeys(job.id)).toEqual(["cart.pay", "cart.ship"]);
      const { strings } = await publicApiJson<{ strings: Array<{ key: string }> }>(
        reader,
        `/v1/jobs/${job.id}/strings`,
      );
      expect(strings.map(({ key }) => key).sort()).toEqual(["cart.pay", "cart.ship"]);
      // It is work for people, so AI translates nothing.
      expect(await readSavedJob(job.id)).toMatchObject({
        status: "waiting_for_review",
        workflowRunId: null,
      });
      expect(await readTranslationsByLocale(projectId)).toEqual({});
      expect(await projectJobCount(projectId)).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.job.details
  it(
    "keeps a job's title, description, due date and owner, and shows them on its page",
    async () => {
      const { page, identity, project, writer, reader } = await provisionProjectWithStrings({
        "home.title": "Home",
      });
      const owner = await addTeammate(identity, project.organizationId, "reviewer", {
        firstName: "Named",
        lastName: "Owner",
      });
      const details = {
        title: `Spring homepage ${randomUUID().slice(0, 8)}`,
        description: "Keep the tone friendly.",
        // Noon, so it is the same day in most time zones.
        dueAt: "2027-03-15T12:00:00Z",
        ownerEmail: owner.identity.email,
      };
      const created = await createJob(writer, {
        ...keyJob(project.projectId, ["home.title"]),
        ...details,
      });

      const saved = await readSavedJob(created.id);
      expect(saved).toMatchObject({
        title: details.title,
        description: details.description,
        ownerUserId: owner.userId,
      });
      expect(saved.dueAt).toEqual(new Date(details.dueAt));
      const job = await readJob(reader, created.id);
      expect(job).toMatchObject({
        title: details.title,
        description: details.description,
        ownerEmail: details.ownerEmail,
      });
      expect(Date.parse(job.dueAt!)).toBe(Date.parse(details.dueAt));

      await openJobPage(page, project, created.id);
      const title = page.getByRole("textbox", {
        name: uiText(jobDetailEditableTitleMessages.titleAriaLabel),
        exact: true,
      });
      await expect.poll(() => title.inputValue(), { timeout: UI_TIMEOUT_MS }).toBe(details.title);
      await page
        .getByText(details.description)
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      const dueDate = page.getByRole("button", {
        // The date follows the label in the name.
        name: uiText(nativeJobDueDateFieldMessages.dueDateAriaLabel),
      });
      expect(await dueDate.textContent()).toMatch(/\bMar 15\b/);
      // The picker's name is "Select assignee"; the person it shows is its text.
      const assignee = page
        .getByRole("button", { name: uiText(issueAssigneePickerMessages.triggerAria) })
        .first();
      await expect
        .poll(
          async () => {
            const text = (await assignee.textContent()) ?? "";
            return text.includes(owner.displayName) || text.includes(owner.identity.email);
          },
          { timeout: UI_TIMEOUT_MS },
        )
        .toBe(true);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.job.refused
  it(
    "refuses a job for 41 languages with the limit and the number sent, as the app does",
    async () => {
      expect(TOO_MANY_LOCALES).toHaveLength(LANGUAGE_LIMIT + 1);
      const sourcePath = `limit-${randomUUID().slice(0, 8)}.json`;
      const { page, project, file, writer } = await provisionProjectWithStrings(
        { "home.title": "Home" },
        // The project has them all, so only their number is wrong.
        { targetLocales: TOO_MANY_LOCALES, sourcePath },
      );
      const { projectId } = project;

      for (const body of [
        fileJob(projectId, file.id, TOO_MANY_LOCALES),
        keyJob(projectId, ["home.title"], TOO_MANY_LOCALES),
      ]) {
        expect(await postJob(writer, body), body.type).toEqual({
          status: 400,
          body: { error: "invalid_job_payload", message: TOO_MANY_LOCALES_MESSAGE },
        });
      }
      expect(await projectJobCount(projectId)).toBe(0);

      // The dialog starts with every language of the project ticked.
      const dialog = await openCreateJobDialog(page, project, [sourcePath]);
      await dialog
        .getByRole("textbox", { name: uiText(createJobDialogMessages.titleLabel), exact: true })
        .fill("Too many languages");
      await submitCreateJob(dialog);
      await expectFailure(page, TOO_MANY_LOCALES_MESSAGE);
      expect(await dialog.isVisible()).toBe(true);
      expect(await projectJobCount(projectId)).toBe(0);

      // One language fewer is accepted.
      const atLimit = TOO_MANY_LOCALES.slice(0, LANGUAGE_LIMIT);
      const job = await createJob(writer, keyJob(projectId, ["home.title"], atLimit));
      expect((await readJob(writer, job.id)).targetLocales).toEqual(atLimit);
      expect(await projectJobCount(projectId)).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.job.refused
  it(
    "refuses a field it does not take, by name, and creates nothing",
    async () => {
      const { project, file, writer } = await provisionProjectWithStrings({ "home.title": "Home" });
      const { projectId } = project;
      const aiJob = fileJob(projectId, file.id, ["fr-FR"]);
      const task = keyJob(projectId, ["home.title"]);

      for (const [field, body] of [
        ["customFields", { ...aiJob, customFields: { market: "France" } }],
        ["customFields", { ...task, customFields: { market: "France" } }],
        ["notes", { ...aiJob, fileInput: { ...aiJob.fileInput, notes: "Rush" } }],
      ] as const) {
        expect(await postJob(writer, body), `${field} on a ${body.type} job`).toEqual({
          status: 400,
          body: {
            error: "invalid_body",
            message: `${field} is not a field this request accepts`,
            details: { field, reason: "unknown_field" },
          },
        });
      }
      expect(await projectJobCount(projectId)).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );
});
