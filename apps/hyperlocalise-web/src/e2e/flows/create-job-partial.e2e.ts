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
import { asc, eq, inArray } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { jobFileTreeMessages } from "@/packages/creating-jobs/job-file-tree.messages";
import { createJobDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/create-job-dialog.messages";
import { nativeJobDetailContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-detail-content.messages";
import { db, schema } from "@/lib/database/client";
import { updateJobs } from "@/lib/job-change-events/job-writes";
import { taskOverlapErrorMessages } from "@/lib/projects/jobs/task-overlap-error.messages";
import { jobPropertiesMessages } from "@/packages/creating-jobs/job-properties.messages";

import { organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  openTaskContentEditor,
  readTranslations,
  SAVED,
  saveDraft,
  seedSourceFile,
  seedTranslations,
  type SeededString,
} from "../helpers/content-editor-fixture";
import {
  dialogFileRow,
  expectSummary,
  fillTitle,
  pickDueDate,
  pickLocales,
  pickProofreader,
  splitByWords,
  pickStrings,
  pickTaskType,
  pickTranslator,
  submitButton,
  summaryOf,
} from "../helpers/create-job-dialog";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { expectToast, jobButton, openJobPage, readJob } from "../helpers/job-page-fixture";
import {
  addTeammate,
  openCreateJobDialog,
  submitCreateJob,
  switchTo,
} from "../helpers/job-template-fixture";
import { uploadFileInBrowser, waitForImport } from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const PAGE_TIMEOUT_MS = 60_000;
/** Uploads and the AI translation wait for background work, and people sign in in turn. */
const TEST_TIMEOUT_MS = 480_000;

const FRENCH = "fr-FR";
const GERMAN = "de-DE";

const { scopeAll, scopeUntranslated, scopeUnapproved, taskTypeProofread } = jobPropertiesMessages;

type JobInput = { sourceFileId?: string; targetLocales: string[] };

/**
 * The project's jobs, oldest first. `strings` has the keys of a job on some strings, and is null
 * for a job on a whole file, which `file` names.
 */
async function readProjectJobs(projectId: string) {
  const jobs = await db
    .select({
      id: schema.jobs.id,
      kind: schema.jobs.kind,
      status: schema.jobs.status,
      assigneeType: schema.jobs.assigneeType,
      ownerUserId: schema.jobs.ownerUserId,
      dueAt: schema.jobs.dueAt,
      inputPayload: schema.jobs.inputPayload,
      type: schema.translationJobDetails.type,
    })
    .from(schema.jobs)
    .innerJoin(schema.translationJobDetails, eq(schema.translationJobDetails.jobId, schema.jobs.id))
    .where(eq(schema.jobs.projectId, projectId))
    .orderBy(asc(schema.jobs.createdAt), asc(schema.jobs.id));
  if (jobs.length === 0) return [];

  const held = await db
    .select({ jobId: schema.translationJobKeys.jobId, key: schema.projectTranslationKeys.key })
    .from(schema.translationJobKeys)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslationKeys.id, schema.translationJobKeys.translationKeyId),
    )
    .where(
      inArray(
        schema.translationJobKeys.jobId,
        jobs.map(({ id }) => id),
      ),
    );
  const files = await db
    .select({ id: schema.storedFiles.id, filename: schema.storedFiles.filename })
    .from(schema.storedFiles)
    .where(eq(schema.storedFiles.projectId, projectId));

  return jobs.map(({ inputPayload, type, ...job }) => {
    const input = inputPayload as JobInput;
    return {
      ...job,
      targetLocales: [...input.targetLocales].sort(),
      file: files.find(({ id }) => id === input.sourceFileId)?.filename ?? null,
      strings:
        type === "keys"
          ? held
              .filter(({ jobId }) => jobId === job.id)
              .map(({ key }) => key)
              .sort()
          : null,
    };
  });
}

/** Strings with no translation, with keys that are unique in the project. */
function untranslated(prefix: string, count: number): SeededString[] {
  return Array.from({ length: count }, (_, index) => ({
    key: `${prefix}.${index + 1}`,
    sourceText: `${prefix} text ${index + 1}`,
  }));
}

/** A day this many days from now, as `YYYY-MM-DD`. */
function dayFromNow(days: number) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

describe("creating jobs for part of a project's strings", () => {
  useE2eBrowser();

  // @journey start.part.missing > assign.person > edit.work
  it(
    "holds only the strings missing or rejected in the picked language, and shows their translator no others",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Untranslated only E2E", {
        targetLocales: [FRENCH, GERMAN],
      });
      const { organizationId, projectId } = project;
      const translator = await addTeammate(admin, organizationId, "translator", {
        firstName: "Missing",
        lastName: "Strings",
      });
      await seedSourceFile(project, "checkout.json", [
        { key: "pay", sourceText: "Pay now", text: "Payer", status: "approved" },
        { key: "ship", sourceText: "Ship today" },
        { key: "tax", sourceText: "Tax included", text: "TVA comprise", status: "draft" },
      ]);
      await seedSourceFile(project, "legal.json", [
        { key: "terms", sourceText: "Terms of sale", text: "Conditions", status: "needs_review" },
        { key: "returns", sourceText: "Free returns" },
        { key: "refund", sourceText: "Refund", text: "Rembourser", status: "rejected" },
      ]);
      // German lacks one string that French has, and has those that French lacks.
      await seedTranslations(project, GERMAN, {
        ship: { text: "Heute versenden", status: "approved" },
        tax: { text: "Inklusive Steuern", status: "approved" },
        terms: { text: "Verkaufsbedingungen", status: "draft" },
        returns: { text: "Kostenlose Rückgabe", status: "approved" },
        refund: { text: "Erstattung", status: "approved" },
      });
      const frenchBefore = await readTranslations(projectId, FRENCH);
      const germanBefore = await readTranslations(projectId, GERMAN);

      for (const { locale, strings } of [
        { locale: FRENCH, strings: 3 },
        { locale: GERMAN, strings: 1 },
      ]) {
        const dialog = await openCreateJobDialog(page, project, ["checkout.json", "legal.json"]);
        await fillTitle(dialog, `Missing in ${locale}`);
        await pickLocales(page, dialog, [locale]);
        await pickStrings(page, dialog, scopeUntranslated);
        await pickTranslator(page, dialog, translator);
        await expectSummary(dialog, summaryOf({ jobs: 1, strings, scoped: true }));
        await submitCreateJob(dialog);
        await dialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });
      }

      const jobs = await readProjectJobs(projectId);
      const forTranslator = {
        kind: "translation",
        assigneeType: "user",
        ownerUserId: translator.userId,
        status: "waiting_for_review",
        dueAt: null,
      };
      expect(jobs).toEqual([
        expect.objectContaining({
          ...forTranslator,
          targetLocales: [FRENCH],
          strings: ["refund", "returns", "ship"],
        }),
        expect.objectContaining({ ...forTranslator, targetLocales: [GERMAN], strings: ["pay"] }),
      ]);
      // Making the jobs changed no translation.
      expect(await readTranslations(projectId, FRENCH)).toEqual(frenchBefore);
      expect(await readTranslations(projectId, GERMAN)).toEqual(germanBefore);

      // The translator sees the job's three strings, from both files, and nothing else. The
      // editor opens on Untranslated, which shows the rejected one too.
      await switchTo(page, translator);
      await openTaskContentEditor(page, project, jobs[0]!.id);
      await editorRow(page, "Ship today").waitFor({ state: "visible", timeout: 30_000 });
      await editorRow(page, "Free returns").waitFor({ state: "visible", timeout: 30_000 });
      await editorRow(page, "Refund").waitFor({ state: "visible", timeout: 30_000 });
      expect(await page.locator("[data-segment-row]").count()).toBe(3);

      await saveDraft(page, editorRow(page, "Ship today"), "Expédier");
      await vi.waitFor(async () => {
        expect(await readTranslations(projectId, FRENCH)).toEqual({
          ...frenchBefore,
          ship: { text: "Expédier", status: "draft" },
        });
      }, SAVED);
      expect(await readTranslations(projectId, GERMAN)).toEqual(germanBefore);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.part.unapproved
  it(
    "holds drafts, rejected and untranslated strings when asked for what is not approved yet",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Not approved yet E2E");
      const { organizationId, projectId } = project;
      const reviewer = await addTeammate(admin, organizationId, "reviewer", {
        firstName: "Unapproved",
        lastName: "Strings",
      });
      await seedSourceFile(project, "checkout.json", [
        { key: "pay", sourceText: "Pay now", text: "Payer", status: "approved" },
        { key: "tax", sourceText: "Tax included", text: "TVA comprise", status: "draft" },
        { key: "cart", sourceText: "Your cart", text: "Panier", status: "needs_review" },
        { key: "refund", sourceText: "Refund", text: "Rembourser", status: "rejected" },
        { key: "ship", sourceText: "Ship today" },
      ]);
      await seedSourceFile(project, "legal.json", [
        { key: "terms", sourceText: "Terms of sale", text: "Conditions", status: "approved" },
      ]);
      const before = await readTranslations(projectId);

      const dialog = await openCreateJobDialog(page, project, ["checkout.json", "legal.json"]);
      await fillTitle(dialog, "Finish the review");
      await pickTaskType(page, dialog, taskTypeProofread);
      await pickStrings(page, dialog, scopeUnapproved);
      await pickTranslator(page, dialog, reviewer);
      await expectSummary(dialog, summaryOf({ jobs: 1, strings: 4, scoped: true }));
      await submitCreateJob(dialog);
      await dialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });

      expect(await readProjectJobs(projectId)).toEqual([
        expect.objectContaining({
          kind: "proofread",
          assigneeType: "user",
          ownerUserId: reviewer.userId,
          targetLocales: [FRENCH],
          strings: ["cart", "refund", "ship", "tax"],
        }),
      ]);
      expect(await readTranslations(projectId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.part.nothing
  it(
    "says when nothing is left to do, and creates nothing",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Nothing to do E2E", {
        targetLocales: [FRENCH, GERMAN],
      });
      await seedSourceFile(project, "checkout.json", [
        { key: "pay", sourceText: "Pay now", text: "Payer", status: "approved" },
        { key: "ship", sourceText: "Ship today", text: "Expédier", status: "approved" },
      ]);

      const dialog = await openCreateJobDialog(page, project, ["checkout.json"]);
      await fillTitle(dialog, "Nothing left");
      await pickLocales(page, dialog, [FRENCH]);
      for (const scope of [scopeUntranslated, scopeUnapproved]) {
        await pickStrings(page, dialog, scope);
        await expectSummary(dialog, uiText(createJobDialogMessages.nothingToDo));
        expect(await submitButton(dialog).isDisabled()).toBe(true);
      }
      expect(await readProjectJobs(project.projectId)).toEqual([]);

      // German still needs both strings, so the same dialog offers a job again.
      await pickLocales(page, dialog, [GERMAN]);
      await expectSummary(dialog, summaryOf({ jobs: 1, strings: 2, scoped: true }));
      expect(await submitButton(dialog).isEnabled()).toBe(true);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.part.locked
  it(
    "puts locked strings in the job and leaves hidden ones out",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Locked and hidden E2E");
      const { organizationId, projectId } = project;
      const translator = await addTeammate(admin, organizationId, "translator", {
        firstName: "Locked",
        lastName: "Strings",
      });
      const file = await seedSourceFile(project, "checkout.json", [
        { key: "pay", sourceText: "Pay now" },
        { key: "brand", sourceText: "Acme Pay", locked: true },
        { key: "debug", sourceText: "Debug panel" },
      ]);
      await db
        .update(schema.projectTranslationKeys)
        .set({ isHidden: true })
        .where(eq(schema.projectTranslationKeys.id, file.keyIds.debug!));

      const dialog = await openCreateJobDialog(page, project, ["checkout.json"]);
      await fillTitle(dialog, "Checkout copy");
      await pickStrings(page, dialog, scopeUntranslated);
      await pickTranslator(page, dialog, translator);
      await expectSummary(dialog, summaryOf({ jobs: 1, strings: 2, scoped: true }));
      await submitCreateJob(dialog);
      await dialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });
      const [job] = await readProjectJobs(projectId);
      expect(job).toMatchObject({ ownerUserId: translator.userId, strings: ["brand", "pay"] });

      // The locked string still counts as work: its translator cannot finish without it.
      await seedTranslations(project, FRENCH, { pay: { text: "Payer", status: "draft" } });
      await switchTo(page, translator);
      await openJobPage(page, project, job!.id);
      await jobButton(page, nativeJobDetailContentMessages.markTaskDone).click();
      const confirm = page.getByRole("alertdialog");
      await confirm
        .getByRole("button", {
          name: uiText(nativeJobDetailContentMessages.markTaskDone),
          exact: true,
        })
        .click();
      await confirm
        .getByText(uiText(nativeJobDetailContentMessages.markTaskDoneUntranslated, { count: 1 }), {
          exact: true,
        })
        .waitFor({ state: "visible", timeout: 30_000 });
      expect((await readJob(job!.id)).status).toBe("waiting_for_review");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.part.missing > ai.done
  // @journey start.part.unapproved > ai.done
  it(
    "has the agent fill what is missing, or replace all that is not approved",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Agent part job E2E", {
        targetLocales: [FRENCH, GERMAN],
      });
      const { projectId } = project;
      await seedSourceFile(project, "checkout.json", [
        { key: "pay", sourceText: "Pay now" },
        { key: "tax", sourceText: "Tax included", text: "TVA comprise", status: "draft" },
        { key: "refund", sourceText: "Refund", text: "Rembourser", status: "rejected" },
        { key: "terms", sourceText: "Terms of sale", text: "Conditions", status: "approved" },
        { key: "brand", sourceText: "Acme Pay", locked: true },
      ]);
      await seedTranslations(project, GERMAN, {
        pay: { text: "Jetzt bezahlen", status: "draft" },
        refund: { text: "Erstatten", status: "approved" },
        terms: { text: "Verkaufsbedingungen", status: "approved" },
        brand: { text: "Acme Pay", status: "approved" },
      });
      const frenchBefore = await readTranslations(projectId, FRENCH);
      const germanBefore = await readTranslations(projectId, GERMAN);

      const createAgentJob = async (
        scope: typeof scopeUntranslated | typeof scopeUnapproved,
        locales: string[],
      ) => {
        const dialog = await openCreateJobDialog(page, project, ["checkout.json"]);
        // The agent is the assignee until someone else is picked.
        await fillTitle(dialog, "AI translation");
        await pickLocales(page, dialog, locales);
        await pickStrings(page, dialog, scope);
        await submitCreateJob(dialog);
        await dialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });
        const job = (await readProjectJobs(projectId)).at(-1)!;
        expect(job).toMatchObject({
          kind: "translation",
          assigneeType: "agent",
          ownerUserId: null,
          targetLocales: [...locales].sort(),
        });
        await vi.waitFor(async () => {
          expect((await readJob(job.id)).status).toBe("succeeded");
        }, BACKGROUND_WORK);
        return job;
      };

      // One job takes both languages: a string goes in when either lacks it, and the agent
      // writes only the language that does.
      const missing = await createAgentJob(scopeUntranslated, [FRENCH, GERMAN]);
      // A rejected translation counts as missing.
      expect(missing.strings).toEqual(["brand", "pay", "refund", "tax"]);
      const frenchFilled = {
        ...frenchBefore,
        pay: { text: "[fr-FR] Pay now", status: "needs_review" },
        refund: { text: "[fr-FR] Refund", status: "needs_review" },
      };
      const germanFilled = {
        ...germanBefore,
        tax: { text: "[de-DE] Tax included", status: "needs_review" },
      };
      expect(await readTranslations(projectId, FRENCH)).toEqual(frenchFilled);
      expect(await readTranslations(projectId, GERMAN)).toEqual(germanFilled);

      // Approved and locked strings stay as they are.
      const unapproved = await createAgentJob(scopeUnapproved, [FRENCH]);
      expect(unapproved.strings).toEqual(["brand", "pay", "refund", "tax"]);
      expect(await readTranslations(projectId, FRENCH)).toEqual({
        ...frenchFilled,
        tax: { text: "[fr-FR] Tax included", status: "needs_review" },
      });
      expect(await readTranslations(projectId, GERMAN)).toEqual(germanFilled);
      expect(await readProjectJobs(projectId)).toHaveLength(2);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.part.later
  it(
    "leaves a string added later out of the job, and gives it alone to the next one",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Strings added later E2E");
      const { organizationId, projectId } = project;
      const translator = await addTeammate(admin, organizationId, "translator", {
        firstName: "Later",
        lastName: "Strings",
      });
      const upload = (strings: Record<string, string>) =>
        waitForImport(projectId, "checkout.json", undefined, () =>
          uploadFileInBrowser(page, project, {
            name: "checkout.json",
            mimeType: "application/json",
            content: `${JSON.stringify(strings, null, 2)}\n`,
          }),
        );
      const createJob = async (title: string, strings: number) => {
        const dialog = await openCreateJobDialog(page, project, ["checkout.json"]);
        await fillTitle(dialog, title);
        await pickStrings(page, dialog, scopeUntranslated);
        await pickTranslator(page, dialog, translator);
        await expectSummary(dialog, summaryOf({ jobs: 1, strings, scoped: true }));
        await submitCreateJob(dialog);
        await dialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });
      };

      await upload({ pay: "Pay now", ship: "Ship today" });
      await createJob("First strings", 2);
      await upload({ pay: "Pay now", ship: "Ship today", later: "Coming later" });
      expect((await readProjectJobs(projectId)).map(({ strings }) => strings)).toEqual([
        ["pay", "ship"],
      ]);

      // Nobody has translated the first strings yet. Their open task keeps them, and the new job
      // takes only the string that no task has.
      await createJob("New string", 3);
      await expectToast(page, uiText(createJobDialogMessages.skippedStrings, { count: 2 }));
      const jobs = await readProjectJobs(projectId);
      expect(jobs.map(({ strings }) => strings)).toEqual([["pay", "ship"], ["later"]]);
      expect(jobs.map(({ status }) => status)).toEqual([
        "waiting_for_review",
        "waiting_for_review",
      ]);
      expect(jobs[1]).toMatchObject({ ownerUserId: translator.userId, targetLocales: [FRENCH] });
    },
    TEST_TIMEOUT_MS,
  );
});

describe("sharing a project's files between people", () => {
  useE2eBrowser();

  // @journey start.files.shared > assign.person
  it(
    "gives each file to one person, evenly by strings, with the due date on every job",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Shared files E2E", {
        targetLocales: [FRENCH, GERMAN],
      });
      const { organizationId, projectId } = project;
      const people = [
        await addTeammate(admin, organizationId, "translator", {
          firstName: "Shares",
          lastName: "First",
        }),
        await addTeammate(admin, organizationId, "translator", {
          firstName: "Shares",
          lastName: "Second",
        }),
      ];
      const sizes = { "large.json": 5, "medium.json": 3, "small.json": 2 };
      const fileNames = Object.keys(sizes);
      for (const [name, count] of Object.entries(sizes)) {
        await seedSourceFile(project, name, untranslated(name.replace(".json", ""), count));
      }
      const dueDay = dayFromNow(30);

      const share = async (
        locale: string,
        scope: typeof scopeAll | typeof scopeUntranslated,
        summary: string,
      ) => {
        const dialog = await openCreateJobDialog(page, project, fileNames);
        await fillTitle(dialog, `Shared ${locale}`);
        await pickLocales(page, dialog, [locale]);
        await pickStrings(page, dialog, scope);
        for (const person of people) {
          await pickTranslator(page, dialog, person);
        }
        await pickDueDate(page, dialog, dueDay);
        await expectSummary(dialog, summary);
        await submitCreateJob(dialog);
        await dialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });
        return (await readProjectJobs(projectId)).filter(({ targetLocales }) =>
          targetLocales.includes(locale),
        );
      };
      // Which person gets the largest file is not promised, only how the files are split.
      const byPerson = (jobs: Awaited<ReturnType<typeof share>>) =>
        people.map(({ userId }) => jobs.filter(({ ownerUserId }) => ownerUserId === userId));

      // Every string: a job per file, five strings for each person.
      const wholeFiles = await share(
        FRENCH,
        scopeAll,
        summaryOf({ jobs: 3, strings: 10, scoped: false }),
      );
      expect(wholeFiles).toHaveLength(3);
      expect(
        byPerson(wholeFiles)
          .map((jobs) => jobs.map(({ file }) => file).sort())
          .sort((left, right) => left.length - right.length),
      ).toEqual([["large.json"], ["medium.json", "small.json"]]);

      // Untranslated only: one job of strings per person, split the same way.
      const someStrings = await share(
        GERMAN,
        scopeUntranslated,
        summaryOf({ jobs: 2, strings: 10, scoped: true }),
      );
      expect(someStrings).toHaveLength(2);
      expect(
        byPerson(someStrings)
          .map((jobs) => jobs.flatMap(({ strings }) => strings ?? []))
          .sort((left, right) => left[0]!.localeCompare(right[0]!)),
      ).toEqual([
        ["large.1", "large.2", "large.3", "large.4", "large.5"],
        ["medium.1", "medium.2", "medium.3", "small.1", "small.2"],
      ]);

      // Every job has the end of the picked day, in the time zone of whoever picked it.
      const jobs = [...wholeFiles, ...someStrings];
      const [dueAt] = jobs.map((job) => job.dueAt);
      expect(dueAt).not.toBeNull();
      expect(Math.abs(dueAt!.getTime() - Date.parse(`${dueDay}T12:00:00Z`))).toBeLessThan(
        36 * 60 * 60 * 1000,
      );
      for (const job of jobs) {
        expect(job.dueAt).toEqual(dueAt);
      }

      // My jobs lists a person's own jobs, each with that date.
      for (const [index, person] of people.entries()) {
        await switchTo(page, person);
        await openPage(
          page,
          organizationPath(project.organizationSlug, "/my-jobs"),
          "page-my-jobs",
        );
        for (const job of byPerson(jobs)[index]!) {
          const row = page.locator(`[data-job-id="${job.id}"]`);
          await row.waitFor({ state: "visible", timeout: 30_000 });
          const shown = await row.locator("time").getAttribute("datetime");
          expect(new Date(shown!)).toEqual(dueAt);
        }
        for (const job of byPerson(jobs)[1 - index]!) {
          expect(await page.locator(`[data-job-id="${job.id}"]`).count()).toBe(0);
        }
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.files.split > assign.person > edit.work
  it(
    "cuts one file between two people by words, each part with its own proofread",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Split file E2E");
      const { organizationId, projectId } = project;
      const first = await addTeammate(admin, organizationId, "translator", {
        firstName: "Splits",
        lastName: "First",
      });
      const second = await addTeammate(admin, organizationId, "translator", {
        firstName: "Splits",
        lastName: "Second",
      });
      const reviewer = await addTeammate(admin, organizationId, "reviewer", {
        firstName: "Reviews",
        lastName: "Both",
      });
      // The first string has as many words as the other four together.
      await seedSourceFile(project, "handbook.json", [
        { key: "intro", sourceText: "Read this whole page before your very first day here" },
        { key: "a", sourceText: "Lock the door" },
        { key: "b", sourceText: "Greet every guest" },
        { key: "c", sourceText: "Wash up" },
        { key: "d", sourceText: "Go home" },
      ]);

      const dialog = await openCreateJobDialog(page, project, ["handbook.json"]);
      await fillTitle(dialog, "Handbook");
      await pickTranslator(page, dialog, first);
      await pickTranslator(page, dialog, second);
      await splitByWords(page, dialog);
      await pickProofreader(page, dialog, reviewer.displayName);
      await expectSummary(dialog, summaryOf({ jobs: 4, strings: 5, scoped: false }));
      await submitCreateJob(dialog);
      await dialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });

      const jobs = await readProjectJobs(projectId);
      const parts = [
        { person: first, strings: ["intro"] },
        { person: second, strings: ["a", "b", "c", "d"] },
      ];
      expect(jobs).toHaveLength(4);
      for (const { person, strings } of parts) {
        // The part is open now, and its review waits for it.
        expect(jobs).toContainEqual(
          expect.objectContaining({
            kind: "translation",
            status: "waiting_for_review",
            ownerUserId: person.userId,
            strings,
          }),
        );
        expect(jobs).toContainEqual(
          expect.objectContaining({
            kind: "proofread",
            status: "queued",
            ownerUserId: reviewer.userId,
            strings,
          }),
        );
      }

      // The second person sees their part of the file and nothing else.
      await switchTo(page, second);
      const task = jobs.find(({ ownerUserId }) => ownerUserId === second.userId)!;
      await openTaskContentEditor(page, project, task.id);
      await editorRow(page, "Lock the door").waitFor({ state: "visible", timeout: 30_000 });
      await editorRow(page, "Go home").waitFor({ state: "visible", timeout: 30_000 });
      expect(await page.locator("[data-segment-row]").count()).toBe(4);
      await saveDraft(page, editorRow(page, "Go home"), "Rentrer");
      await vi.waitFor(async () => {
        expect(await readTranslations(projectId, FRENCH)).toEqual({
          d: { text: "Rentrer", status: "draft" },
        });
      }, SAVED);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.taken
  it(
    "marks files that an open job already covers, whole or in part, and leaves them out",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "In a job E2E");
      const { organizationId, projectId } = project;
      const translator = await addTeammate(admin, organizationId, "translator", {
        firstName: "Busy",
        lastName: "Translator",
      });
      await seedSourceFile(project, "whole.json", untranslated("whole", 1));
      await seedSourceFile(project, "part.json", [
        ...untranslated("part", 1),
        { key: "part.done", sourceText: "Part done", text: "Fini", status: "approved" },
      ]);
      await seedSourceFile(project, "free.json", untranslated("free", 1));

      for (const { fileName, scope } of [
        { fileName: "whole.json", scope: scopeAll },
        { fileName: "part.json", scope: scopeUntranslated },
      ]) {
        const dialog = await openCreateJobDialog(page, project, [fileName]);
        await fillTitle(dialog, `Job for ${fileName}`);
        await pickStrings(page, dialog, scope);
        await pickTranslator(page, dialog, translator);
        await submitCreateJob(dialog);
        await dialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });
      }

      const fileNames = ["whole.json", "part.json", "free.json"];
      const dialog = await openCreateJobDialog(page, project, fileNames);
      const inAJob = uiText(jobFileTreeMessages.fileInOpenJob);
      for (const name of ["whole.json", "part.json"]) {
        await dialogFileRow(dialog, name)
          .getByText(inAJob, { exact: true })
          .waitFor({ state: "visible", timeout: 30_000 });
      }
      const free = dialogFileRow(dialog, "free.json");
      expect(await free.getByText(inAJob, { exact: true }).count()).toBe(0);

      const warning = dialog.getByText(
        uiText(createJobDialogMessages.openJobsWarning, { count: 2 }),
        { exact: true },
      );
      await warning.waitFor({ state: "visible" });
      await dialog
        .getByRole("button", {
          name: uiText(createJobDialogMessages.leaveOutOpenJobFiles),
          exact: true,
        })
        .click();
      await warning.waitFor({ state: "hidden" });
      const ticked = await Promise.all(
        fileNames.map((name) => dialog.getByRole("checkbox", { name, exact: true }).isChecked()),
      );
      expect(ticked).toEqual([false, false, true]);

      await fillTitle(dialog, "The rest");
      await pickTranslator(page, dialog, translator);
      await expectSummary(dialog, summaryOf({ jobs: 1, strings: 1, scoped: false }));
      await submitCreateJob(dialog);
      await dialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });
      expect(
        (await readProjectJobs(projectId)).map(({ file, strings }) => ({ file, strings })),
      ).toEqual([
        { file: "whole.json", strings: null },
        { file: null, strings: ["part.1"] },
        { file: "free.json", strings: null },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey start.partly
  it(
    "says which jobs were not created, and makes only those when tried again",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Partly created E2E");
      const { organizationId, projectId } = project;
      const busy = await addTeammate(admin, organizationId, "translator", {
        firstName: "Already",
        lastName: "Assigned",
      });
      const translator = await addTeammate(admin, organizationId, "translator", {
        firstName: "Takes",
        lastName: "Files",
      });
      const fileNames = ["alpha.json", "beta.json", "gamma.json"];
      for (const name of fileNames) {
        await seedSourceFile(project, name, untranslated(name.replace(".json", ""), 1));
      }

      // Someone already translates the second file, so a second task on it is refused.
      let dialog = await openCreateJobDialog(page, project, ["beta.json"]);
      await fillTitle(dialog, "Earlier task");
      await pickTranslator(page, dialog, busy);
      await submitCreateJob(dialog);
      await dialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });
      const [earlier] = await readProjectJobs(projectId);
      expect(earlier).toMatchObject({ ownerUserId: busy.userId, file: "beta.json" });

      dialog = await openCreateJobDialog(page, project, fileNames);
      await fillTitle(dialog, "All files");
      await pickTranslator(page, dialog, translator);
      await submitCreateJob(dialog);
      const notice = dialog.getByRole("alert");
      await notice
        .getByText(
          uiText(createJobDialogMessages.unfinishedTitle, { createdCount: 2, totalCount: 3 }),
          { exact: true },
        )
        .waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
      expect(await notice.innerText()).toContain(
        uiText(createJobDialogMessages.unfinishedReason, {
          filesLeft: 1,
          errorMessage: uiText(taskOverlapErrorMessages.stringsInActiveTask),
        }),
      );
      const newFiles = async () =>
        (await readProjectJobs(projectId))
          .filter(({ ownerUserId }) => ownerUserId === translator.userId)
          .map(({ file }) => file);
      expect(await newFiles()).toEqual(["alpha.json", "gamma.json"]);

      // The dialog stays open with only the file that has no job.
      const checkbox = (name: string) => dialog.getByRole("checkbox", { name, exact: true });
      await vi.waitFor(async () => {
        const ticked = await Promise.all(fileNames.map((name) => checkbox(name).isChecked()));
        expect(ticked).toEqual([false, true, false]);
      }, SAVED);

      // Once the earlier task is out of the way, trying again makes only the missing job.
      await updateJobs(db, {
        set: { status: "cancelled" },
        where: eq(schema.jobs.id, earlier!.id),
      });
      await submitCreateJob(dialog);
      await dialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });
      expect(await newFiles()).toEqual(["alpha.json", "gamma.json", "beta.json"]);
    },
    TEST_TIMEOUT_MS,
  );
});
