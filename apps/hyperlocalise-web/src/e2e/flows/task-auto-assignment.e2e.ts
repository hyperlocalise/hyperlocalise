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
 * Tasks nobody hands out: the platform picks who gets one when it opens, and nobody is given,
 * picked for or able to claim a review of their own work.
 */
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { workloadMessages } from "@/components/ui/workload.messages";
import { issueAssigneeMenuMessages } from "@/packages/queries/tracking-queries/issue-assignee-menu.messages";
import { issueAssigneePickerMessages } from "@/packages/queries/tracking-queries/issue-assignee-picker.messages";
import { jobTemplateStepsMessages } from "@/packages/jobs/creating-jobs/job-template-steps.messages";
import { nativeJobDetailContentMessages as jobMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-detail-content.messages";
import { jobActionsMessages } from "@/packages/jobs/completing-jobs/job-actions.messages";
import { taskAudienceFieldMessages } from "@/packages/jobs/completing-jobs/task-audience-field.messages";
import { jobStatusDialogsMessages } from "@/packages/jobs/completing-jobs/job-status-dialogs.messages";
import { taskAnswerMessages } from "@/packages/jobs/completing-jobs/task-answer.messages";
import { taskAudienceListMessages } from "@/packages/jobs/completing-jobs/task-audience-list.messages";
import { taskAudienceDialogMessages } from "@/packages/jobs/completing-jobs/task-audience-dialog.messages";
import { jobTemplateAssignmentFieldsMessages } from "@/packages/jobs/setting-up-job-templates/step-assignment-fields.messages";
import { taskAssignmentOptionsMessages } from "@/packages/jobs/completing-jobs/task-assignment-options.messages";
import { choosingPeopleMessages } from "@/packages/workspace/choosing-people/choosing-people.messages";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";

import { waitForDone, waitForDoneOrToast } from "../helpers/done-mark";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openDialog,
  useE2eBrowser,
} from "../fixtures/browser";
import { sayAvailability } from "../helpers/availability";
import { shareProjectWithPerson } from "../helpers/access-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { jobButton, readJob, uploadSources, type SourceFile } from "../helpers/job-page-fixture";
import {
  addTeammate,
  applyTemplate,
  assignStep,
  autoAssignStep,
  chooseOption,
  openCreateJobDialog,
  openNewTemplate,
  readChain,
  readTemplate,
  saveTemplateDialog,
  stepModeField,
  submitCreateJob,
  switchTo,
  templatePicker,
  templateStep,
  type Teammate,
} from "../helpers/job-template-fixture";
import { createTeam, moveToTeam } from "../helpers/library-fixture";
import {
  announceChanges,
  expectAvailable,
  expectNotAvailable,
  expectNotices,
  expectOwner,
  joinTeam,
  openTask,
  openTaskFromInbox,
  requestAs,
  seedPersonTasks,
  type PersonTask,
  type PersonTaskStep,
} from "../helpers/person-task-fixture";
import { propertyField, toggleProperties } from "../helpers/property-menu";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { emulatorAccessToken } from "../helpers/session-cookie";
import { languageNameText, uiText } from "../helpers/ui-text";

const UI_TIMEOUT_MS = 30_000;
/** Time for a click to reach the database. */
const SAVED = { timeout: 15_000, interval: 250 };
/** Several people sign in in turn, and some tests wait for an import and an AI translation. */
const TEST_TIMEOUT_MS = 480_000;
const TEMPLATE_NAME = "Automatic hand-over E2E";
const FILE: SourceFile = {
  name: "checkout.json",
  content: `{ "pay": "Pay now" }\n`,
  keys: ["pay"],
};

/** A signed-in admin with a project. */
async function signIn(targetLocales?: string[]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Auto assignment E2E", {
    targetLocales,
  });
  const add = (firstName: string, role: OrganizationMembershipRole) =>
    addTeammate(identity, project.organizationId, role, { firstName, lastName: "Autotest" });
  return { page, project, admin: { identity, userId: project.userId }, add };
}

type Admin = Awaited<ReturnType<typeof signIn>>["admin"];

async function seedOne(
  project: NativeProjectFixture,
  admin: Admin,
  step: PersonTaskStep,
  targetLocale?: string,
) {
  const [task] = await seedPersonTasks(project, admin.userId, [step], targetLocale);
  return task!;
}

/** Marks a task done as the person who has it, through the route the task's page uses. */
async function finish(person: Pick<Teammate, "identity">, task: PersonTask) {
  expect((await requestAs(person, "POST", `/jobs/${task.id}/mark-done`)).status).toBe(200);
}

async function claimAs(person: Teammate, task: PersonTask) {
  return requestAs(person, "POST", `/jobs/${task.id}/claim`);
}

/** Opens the Assignee field on the open task's page, and returns how to find a person in it. */
async function openAssigneeField(page: Page) {
  await page
    .getByRole("button", { name: uiText(issueAssigneePickerMessages.triggerAria) })
    .click({ timeout: UI_TIMEOUT_MS });
  return (person: Teammate) => page.getByRole("option").filter({ hasText: person.displayName });
}

async function readAssignmentMode(task: PersonTask) {
  const [job] = await db
    .select({ mode: schema.jobs.assignmentMode })
    .from(schema.jobs)
    .where(eq(schema.jobs.id, task.id));
  return job?.mode;
}

const assigned = (person: Pick<Teammate, "userId">) => ["job_assigned", person.userId] as const;
const available = (person: Pick<Teammate, "userId">) => ["job_available", person.userId] as const;

describe("a task given out automatically", () => {
  useE2eBrowser();

  // @journey start.template > assign.auto
  it(
    "goes to whoever has the fewest open tasks when a template's step opens, and tells them",
    async () => {
      const { page, project, admin, add } = await signIn();
      const eve = await add("Eve", "translator");
      const ana = await add("Ana", "reviewer");
      const ben = await add("Ben", "reviewer");
      await uploadSources(page, project, [FILE]);

      const dialog = await openNewTemplate(page, project.organizationSlug, TEMPLATE_NAME);
      await assignStep(page, dialog, 1, eve);
      await autoAssignStep(page, dialog, 2, {
        strategy: taskAssignmentOptionsMessages.strategyLeastBusy,
        people: [ana, ben],
      });
      await saveTemplateDialog(dialog);
      await applyTemplate(page, project, {
        templateName: TEMPLATE_NAME,
        fileNames: [FILE.name],
      });
      const [aiJob, postEditJob, proofreadJob] = await readChain(project.projectId);
      const postEdit = { id: postEditJob!.id, title: "" };
      const proofread = { id: proofreadJob!.id, title: "" };
      // Nobody is picked while the task waits.
      expect(proofreadJob).toMatchObject({ status: "queued", ownerUserId: null });

      // Ana comes first in the list, and only now gets busy: who is free counts when it opens. Her
      // task is in another project, as open tasks count across the workspace.
      const otherProject = await provisionNativeProjectFixture(admin.identity, "Other work E2E");
      await seedOne(otherProject, admin, { title: "Ana's other task", ownerUserId: ana.userId });

      await vi.waitFor(async () => {
        expect((await readJob(aiJob!.id)).status).toBe("succeeded");
      }, BACKGROUND_WORK);
      await announceChanges([postEdit, proofread]);
      expect(await readJob(proofread.id)).toMatchObject({ status: "queued", ownerUserId: null });
      await expectNotices(project, proofread, []);

      await finish(eve, postEdit);
      await announceChanges([postEdit, proofread]);
      expect(await readJob(proofread.id)).toMatchObject({
        status: "waiting_for_review",
        ownerUserId: ben.userId,
      });
      // Ben hears that it is his and that it can start; Ana hears nothing.
      await expectNotices(project, proofread, [assigned(ben), ["job_opened", ben.userId]]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey assign.auto
  it(
    "opens from the notice of the person it was given to",
    async () => {
      const { page, project, admin, add } = await signIn();
      const ana = await add("Ana", "reviewer");
      const task = await seedOne(project, admin, {
        title: "Proofread the receipt",
        autoAssign: { strategy: "least_busy", people: [ana] },
      });
      await announceChanges([task]);
      await expectOwner(task, ana);
      await expectNotices(project, task, [assigned(ana)]);

      await switchTo(page, ana);
      await openTaskFromInbox(page, project, task, {
        typeLabel: "jobAssignedType",
        button: "startTask",
      });
      // It is hers to finish, and to accept or decline.
      for (const message of [
        jobStatusDialogsMessages.markTaskDone,
        taskAnswerMessages.accept,
        taskAnswerMessages.decline,
      ]) {
        await jobButton(page, message).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey assign.auto
  it(
    "goes to two people when two tasks open together",
    async () => {
      const { project, admin, add } = await signIn();
      const eve = await add("Eve", "translator");
      const ana = await add("Ana", "reviewer");
      const ben = await add("Ben", "reviewer");
      // Ben has one task, so Ana is the least busy until she is given the first of the two. Then
      // they have one each, and a tie goes to whoever is first in the list: Ben.
      await seedOne(project, admin, { title: "Ben's other task", ownerUserId: ben.userId });
      const chains: [PersonTask, PersonTask][] = [];
      for (const name of ["cart", "invoice"]) {
        chains.push(
          (await seedPersonTasks(project, admin.userId, [
            { title: `Post-edit the ${name}`, ownerUserId: eve.userId },
            {
              title: `Proofread the ${name}`,
              autoAssign: { strategy: "least_busy", people: [ben, ana] },
            },
          ])) as [PersonTask, PersonTask],
        );
      }
      for (const [postEdit] of chains) await finish(eve, postEdit);
      await announceChanges(chains.flat());

      const owners = [];
      for (const [, proofread] of chains) owners.push((await readJob(proofread.id)).ownerUserId);
      expect(owners.toSorted()).toEqual([ana.userId, ben.userId].toSorted());
      for (const [index, [, proofread]] of chains.entries()) {
        await expectNotices(project, proofread, [["job_assigned", owners[index]!]], "job_assigned");
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey assign.away
  // @journey assign.away.workload
  it(
    "shows who knows the language and how much everyone has to do, whoever fits best first",
    async () => {
      const { page, project, admin, add } = await signIn();
      const ana = await add("Ana", "reviewer");
      const ben = await add("Ben", "reviewer");
      const cleo = await add("Cleo", "reviewer");
      // What the reports counted: Ana and Ben translated into French before, Cleo into German.
      await db.insert(schema.reportingDailyByPerson).values(
        [
          { person: ana, targetLocale: "fr-FR", finishedWords: 900 },
          { person: ben, targetLocale: "fr-FR", finishedWords: 20 },
          { person: cleo, targetLocale: "de-DE", finishedWords: 400 },
        ].map(({ person, ...work }) => ({
          ...work,
          organizationId: project.organizationId,
          projectId: project.projectId,
          actorUserId: person.userId,
          sourceLocale: "en-US",
          step: "translation" as const,
          bucket: "new" as const,
          day: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10),
        })),
      );
      const HOUR_MS = 3_600_000;
      for (const [title, hours] of [
        ["Ana's late task", -2],
        ["Ana's next task", 6],
        ["Ana's later task", 240],
      ] as const) {
        const dueAt = new Date(Date.now() + hours * HOUR_MS);
        await seedOne(project, admin, { title, ownerUserId: ana.userId, dueAt });
      }
      const task = await seedOne(project, admin, { title: "Proofread the receipt" });

      await openTask(page, project, task);
      const option = await openAssigneeField(page);
      const jobs = (person: Teammate, count: number) =>
        option(person).getByText(uiText(workloadMessages.openJobs, { count }), { exact: true });
      await jobs(ana, 3).waitFor({ timeout: UI_TIMEOUT_MS });
      await option(ana)
        .getByText(uiText(workloadMessages.overdue, { count: 1 }))
        .waitFor();
      await option(ana)
        .getByText(uiText(workloadMessages.dueSoon, { count: 1 }))
        .waitFor();
      await jobs(ben, 0).waitFor();
      await jobs(cleo, 0).waitFor();

      // Ben is as good at French as Ana and has more time; Cleo is free, but never did French.
      const french = page.getByRole("group", {
        name: uiText(choosingPeopleMessages.knowsLanguages, {
          languages: languageNameText("fr-FR"),
        }),
      });
      const names = await french.getByRole("option").allInnerTexts();
      expect(names).toHaveLength(2);
      expect(names[0]).toContain(ben.displayName);
      expect(names[1]).toContain(ana.displayName);
      await page
        .getByRole("group", { name: uiText(choosingPeopleMessages.otherPeople), exact: true })
        .getByRole("option")
        .filter({ hasText: cleo.displayName })
        .waitFor();

      // People are also found by a language they know.
      await page
        .getByPlaceholder(uiText(issueAssigneeMenuMessages.search), { exact: true })
        .fill("German");
      await option(ben).waitFor({ state: "hidden" });
      await option(cleo).click();
      await expectOwner(task, cleo);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey assign.away.shown
  it(
    "skips someone who said they are away, and shows it to the manager",
    async () => {
      const { page, project, admin, add } = await signIn();
      const slug = project.organizationSlug;
      const ana = await add("Ana", "reviewer");
      const ben = await add("Ben", "reviewer");
      await switchTo(page, ana);
      await sayAvailability(page, slug, ana, "away");

      // Ana is first in the list, and gets neither.
      const people = [ana, ben];
      const tasks: PersonTask[] = [];
      for (const strategy of ["first", "least_busy"] as const) {
        const task = await seedOne(project, admin, {
          title: `Proofread by ${strategy}`,
          autoAssign: { strategy, people },
        });
        await announceChanges([task]);
        await expectOwner(task, ben);
        await expectNotices(project, task, [assigned(ben)]);
        tasks.push(task);
      }

      // The manager sees it before giving the task to Ana anyway.
      await page.context().clearCookies();
      await loginAsIdentity(page, admin.identity);
      await openTask(page, project, tasks[0]!);
      const option = await openAssigneeField(page);
      await option(ana)
        .getByText(/^Away until /)
        .waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await option(ben).getByText(/^Away/).count()).toBe(0);
      await option(ana).click();
      await expectOwner(tasks[0]!, ana);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey assign.away.time
  it(
    "prefers someone who said they have time when two people are equally busy",
    async () => {
      const { page, project, admin, add } = await signIn();
      const ana = await add("Ana", "reviewer");
      const ben = await add("Ben", "reviewer");
      await switchTo(page, ben);
      await sayAvailability(page, project.organizationSlug, ben, "has_time");
      const task = await seedOne(project, admin, {
        title: "Proofread the invoice",
        autoAssign: { strategy: "least_busy", people: [ana, ben] },
      });
      await announceChanges([task]);
      await expectOwner(task, ben);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey assign.auto.turns
  it(
    "goes to each person in turn, whatever happens to the tasks given before",
    async () => {
      const { project, admin, add } = await signIn();
      const ana = await add("Ana", "reviewer");
      const ben = await add("Ben", "reviewer");
      const chloe = await add("Chloe", "reviewer");
      const people = [ana, ben, chloe];
      const giveNext = async (title: string) => {
        const task = await seedOne(project, admin, {
          title,
          autoAssign: { strategy: "round_robin", people },
        });
        await announceChanges([task]);
        return task;
      };

      const first: PersonTask[] = [];
      for (const [index, person] of people.entries()) {
        const task = await giveNext(`Turn ${index + 1}`);
        await expectOwner(task, person);
        await expectNotices(project, task, [assigned(person)]);
        first.push(task);
      }

      // Ana finishes hers after Chloe was given the last one. It is still Ana's turn.
      await finish(ana, first[0]!);
      for (const [index, person] of people.entries()) {
        await expectOwner(await giveNext(`Turn ${index + 4}`), person);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey assign.auto.first
  it(
    "goes to the first in the list, and to the next when the first may not work in its language",
    async () => {
      const { project, admin, add } = await signIn(["fr-FR", "de-DE"]);
      const fran = await add("Fran", "translator");
      const ben = await add("Ben", "translator");
      // The project's own team works in every language, so Fran is in another one.
      await moveToTeam(fran.userId, await createTeam(project.organizationId, "French freelancers"));
      await shareProjectWithPerson(
        `Bearer ${await emulatorAccessToken(admin.identity)}`,
        project.organizationSlug,
        {
          projectId: project.projectId,
          workosUserId: fran.identity.workosUserId,
          locales: ["fr-FR"],
        },
      );
      const autoAssign = { strategy: "first" as const, people: [fran, ben] };

      // Being busy does not change who comes first.
      for (const title of ["French, one", "French, two"]) {
        const french = await seedOne(project, admin, { title, autoAssign });
        await announceChanges([french]);
        await expectOwner(french, fran);
        await expectNotices(project, french, [assigned(fran)]);
      }

      const german = await seedOne(project, admin, { title: "German", autoAssign }, "de-DE");
      await announceChanges([german]);
      await expectOwner(german, ben);
      await expectNotices(project, german, [assigned(ben)]);

      // Nor can she claim a German task given to both of them, or hear of one.
      const toClaim = await seedOne(
        project,
        admin,
        { title: "German to claim", claimPeople: [fran, ben] },
        "de-DE",
      );
      await announceChanges([toClaim]);
      await expectNotices(project, toClaim, [available(ben)]);
      expect(await claimAs(fran, toClaim)).toMatchObject({
        status: 403,
        body: { error: "not_in_task_audience" },
      });
      await expectOwner(toClaim, null);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey assign.auto.back
  it(
    "goes to the next person when given back, and to the whole group when nobody is left",
    async () => {
      const { page, project, admin, add } = await signIn();
      const ana = await add("Ana", "reviewer");
      const ben = await add("Ben", "reviewer");
      const manager = await add("Mia", "localization_manager");
      const task = await seedOne(project, admin, {
        title: "Given back twice",
        autoAssign: { strategy: "first", people: [ana, ben] },
      });
      await announceChanges([task]);
      await expectOwner(task, ana);

      await switchTo(page, ana);
      await openTask(page, project, task);
      await jobButton(page, taskAnswerMessages.accept).click({ timeout: UI_TIMEOUT_MS });
      await waitForDone(page, taskAnswerMessages.accepted);
      await jobButton(page, jobActionsMessages.releaseTask).click({ timeout: UI_TIMEOUT_MS });
      await waitForDoneOrToast(page, jobMessages.taskReleased);
      await expectOwner(task, ben);
      await announceChanges([task]);
      await expectNotices(project, task, [assigned(ana), assigned(ben)]);

      // It does not go back to Ana by itself, but she may claim it.
      expect((await requestAs(ben, "POST", `/jobs/${task.id}/release`)).status).toBe(200);
      await expectOwner(task, null);
      await expect.poll(() => readAssignmentMode(task), SAVED).toBe("claim");
      await announceChanges([task]);
      await expectNotices(project, task, [
        assigned(ana),
        assigned(ben),
        available(ana),
        ["job_unclaimed", admin.userId],
        ["job_unclaimed", manager.userId],
      ]);
      await expectAvailable(page, project.organizationSlug, task);
      expect((await claimAs(ana, task)).status).toBe(200);
      await expectOwner(task, ana);
    },
    TEST_TIMEOUT_MS,
  );
});

describe("who a task is offered to", () => {
  useE2eBrowser();

  // @journey start.template.choose > assign.auto
  it(
    "is asked when a template that says Choose when applying is used",
    async () => {
      const { page, project, add } = await signIn();
      const eve = await add("Eve", "translator");
      const ana = await add("Ana", "reviewer");
      await uploadSources(page, project, [FILE]);

      const templateDialog = await openNewTemplate(page, project.organizationSlug, TEMPLATE_NAME);
      for (const index of [1, 2]) {
        await chooseOption(
          page,
          stepModeField(templateStep(templateDialog, index)),
          uiText(jobTemplateAssignmentFieldsMessages.modeAtApply),
        );
      }
      await saveTemplateDialog(templateDialog);
      const template = await readTemplate(project.organizationId);
      expect(template.steps.map(({ assignment }) => assignment.mode)).toEqual([
        "at_apply",
        "at_apply",
      ]);

      const dialog = await openCreateJobDialog(page, project, [FILE.name]);
      await chooseOption(page, templatePicker(dialog), TEMPLATE_NAME);
      const steps = [
        [jobTemplateStepsMessages.stepPostEdit, eve],
        [jobTemplateStepsMessages.stepProofread, ana],
      ] as const;
      for (const [index, [step, person]] of steps.entries()) {
        await chooseOption(
          page,
          dialog.getByRole("combobox", {
            name: uiText(jobTemplateStepsMessages.stepAssignmentLabel, {
              step: uiText(step),
            }),
            exact: true,
          }),
          uiText(taskAssignmentOptionsMessages.modeDirect),
        );
        await propertyField(dialog, uiText(jobTemplateAssignmentFieldsMessages.personLabel))
          .nth(index)
          .click();
        const option = page.getByRole("option").filter({ hasText: person.displayName });
        await option.click();
        await option.waitFor({ state: "hidden" });
      }
      await submitCreateJob(dialog);
      await dialog.waitFor({ state: "hidden", timeout: 60_000 });

      const [, postEdit, proofread] = await readChain(project.projectId);
      expect(postEdit).toMatchObject({ assigneeType: "user", ownerUserId: eve.userId });
      expect(proofread).toMatchObject({ assigneeType: "user", ownerUserId: ana.userId });
      const tasks = [postEdit!, proofread!].map(({ id }) => ({ id, title: "" }));
      await announceChanges(tasks);
      await expectNotices(project, tasks[0]!, [assigned(eve)], "job_assigned");
      await expectNotices(project, tasks[1]!, [assigned(ana)], "job_assigned");
      // The answer is for this job only.
      expect((await readTemplate(project.organizationId)).steps).toEqual(template.steps);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey assign.auto
  it(
    "is only the reviewers of a team when it is narrowed to them",
    async () => {
      const { page, project, admin, add } = await signIn();
      const ana = await add("Ana", "reviewer");
      const tom = await add("Tom", "translator");
      const teamId = await createTeam(project.organizationId, "French team");
      await joinTeam(teamId, [ana, tom]);
      const task = await seedOne(project, admin, { title: "Reviewers only" });

      await openTask(page, project, task);
      const dialog = await openDialog(
        page,
        jobButton(page, taskAudienceFieldMessages.editTaskAudience),
        uiText(taskAudienceDialogMessages.title),
      );
      await chooseOption(
        page,
        dialog.getByRole("combobox", { name: uiText(taskAudienceDialogMessages.modeLabel) }),
        uiText(taskAssignmentOptionsMessages.modeClaim),
      );
      await toggleProperties(dialog, uiText(taskAudienceListMessages.name), ["French team"]);
      await propertyField(
        dialog,
        uiText(taskAudienceListMessages.roles, { name: "French team" }),
      ).click();
      await page
        .getByRole("menuitemcheckbox", { name: uiText(taskAudienceListMessages.roleReviewer) })
        .click();
      await page.keyboard.press("Escape");
      await dialog
        .getByRole("button", { name: uiText(taskAudienceDialogMessages.save), exact: true })
        .click();
      await waitForDone(page, doneMarkMessages.saved);

      await announceChanges([task]);
      await expectNotices(project, task, [available(ana)]);
      await switchTo(page, tom);
      await expectNotAvailable(page, project.organizationSlug, task);
      expect(await claimAs(tom, task)).toMatchObject({
        status: 403,
        body: { error: "not_in_task_audience" },
      });
      await switchTo(page, ana);
      await expectAvailable(page, project.organizationSlug, task);
      expect((await claimAs(ana, task)).status).toBe(200);
      await expectOwner(task, ana);
    },
    TEST_TIMEOUT_MS,
  );
});

describe("a task that asks for a different reviewer", () => {
  useE2eBrowser();

  // @journey assign.auto.different
  it(
    "is not claimed by, picked for or handed to whoever has the task before",
    async () => {
      const { page, project, admin, add } = await signIn();
      const ana = await add("Ana", "translator");
      const ben = await add("Ben", "translator");
      const seedReview = async (name: string, review: Omit<PersonTaskStep, "title">) => {
        const [postEdit, proofread] = (await seedPersonTasks(project, admin.userId, [
          { title: `Post-edit the ${name}`, ownerUserId: ana.userId },
          { title: `Proofread the ${name}`, differentReviewer: "previous", ...review },
        ])) as [PersonTask, PersonTask];
        await announceChanges([postEdit, proofread]);
        await finish(ana, postEdit);
        await announceChanges([postEdit, proofread]);
        expect((await readJob(proofread.id)).status).toBe("waiting_for_review");
        return proofread;
      };

      // Picked: Ana comes first in the list, and is passed over.
      const picked = await seedReview("cart", {
        autoAssign: { strategy: "first", people: [ana, ben] },
      });
      await expectOwner(picked, ben);
      await expectNotices(project, picked, [assigned(ben)], "job_assigned");

      // Claimed: Ana is not told, is not offered it and may not claim it.
      const claimed = await seedReview("invoice", { claimPeople: [ana, ben] });
      await expectNotices(project, claimed, [available(ben)]);
      expect(await claimAs(ana, claimed)).toMatchObject({
        status: 403,
        body: { error: "not_in_task_audience" },
      });
      // By hand: a manager is not offered her on the task's page, and cannot give it to her from
      // the jobs list.
      const byHand = await seedReview("receipt", {});
      for (const [task, error] of [
        [claimed, "assignee_not_in_task_audience"],
        [byHand, "assignee_same_as_previous_review"],
      ] as const) {
        await openTask(page, project, task);
        const option = await openAssigneeField(page);
        await option(ben).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await option(ana).count()).toBe(0);
        const bulk = await requestAs(admin, "POST", "/jobs/bulk", {
          jobIds: [task.id],
          action: "update",
          changes: { ownerWorkosUserId: ana.identity.workosUserId },
        });
        expect(bulk).toMatchObject({
          status: 200,
          body: { jobs: [{ id: task.id, outcome: "failed", error }] },
        });
        await expectOwner(task, null);
      }
      await openTask(page, project, byHand);
      await (await openAssigneeField(page))(ben).click({ timeout: UI_TIMEOUT_MS });
      await expectOwner(byHand, ben);
      await announceChanges([byHand]);
      await expectNotices(project, byHand, [assigned(ben)]);

      await switchTo(page, ana);
      await expectNotAvailable(page, project.organizationSlug, claimed);
      await switchTo(page, ben);
      await expectAvailable(page, project.organizationSlug, claimed);
      expect((await claimAs(ben, claimed)).status).toBe(200);
      await expectOwner(claimed, ben);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey assign.auto.different
  it(
    "keeps the step before it from someone who claimed the review ahead of time, until they give it back",
    async () => {
      const { page, project, admin, add } = await signIn();
      const ana = await add("Ana", "translator");
      const ben = await add("Ben", "translator");
      const [postEdit, proofread] = (await seedPersonTasks(project, admin.userId, [
        { title: "Post-edit the menu", claimPeople: [ana, ben] },
        { title: "Proofread the menu", claimPeople: [ana, ben], differentReviewer: "previous" },
      ])) as [PersonTask, PersonTask];

      expect((await claimAs(ana, proofread)).status).toBe(200);
      await expectOwner(proofread, ana);
      expect(await claimAs(ana, postEdit)).toMatchObject({
        status: 403,
        body: { error: "not_in_task_audience" },
      });
      await expectOwner(postEdit, null);
      await switchTo(page, ana);
      await expectNotAvailable(page, project.organizationSlug, postEdit);
      await switchTo(page, ben);
      await expectAvailable(page, project.organizationSlug, postEdit);

      expect((await requestAs(ana, "POST", `/jobs/${proofread.id}/release`)).status).toBe(200);
      expect((await claimAs(ana, postEdit)).status).toBe(200);
      await expectOwner(postEdit, ana);
      expect((await claimAs(ana, proofread)).status).toBe(403);
      expect((await claimAs(ben, proofread)).status).toBe(200);
      await expectOwner(proofread, ben);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey assign.auto.different
  it(
    "rules out whoever did the first of three steps only when it asks for nobody from an earlier step",
    async () => {
      const { project, admin, add } = await signIn();
      const ana = await add("Ana", "reviewer");
      const ben = await add("Ben", "reviewer");
      const chloe = await add("Chloe", "reviewer");
      for (const [differentReviewer, expected] of [
        ["all_earlier", chloe],
        ["previous", ana],
      ] as const) {
        const [first, second, last] = (await seedPersonTasks(project, admin.userId, [
          { title: `First step, ${differentReviewer}`, ownerUserId: ana.userId },
          { title: `Second step, ${differentReviewer}`, ownerUserId: ben.userId },
          {
            title: `Last step, ${differentReviewer}`,
            autoAssign: { strategy: "first", people: [ana, ben, chloe] },
            differentReviewer,
          },
        ])) as [PersonTask, PersonTask, PersonTask];
        await finish(ana, first);
        await announceChanges([first, second, last]);
        await finish(ben, second);
        await announceChanges([first, second, last]);
        await expectOwner(last, expected);
        await expectNotices(project, last, [assigned(expected)], "job_assigned");
      }
    },
    TEST_TIMEOUT_MS,
  );
});
