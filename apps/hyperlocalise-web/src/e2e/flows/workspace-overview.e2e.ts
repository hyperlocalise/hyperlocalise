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

import { and, eq, gte, inArray } from "drizzle-orm";
import type { Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { dashboardPageViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/dashboard/_components/dashboard-page-view.messages";
import { overviewStateMessages as messages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/dashboard/_components/overview-state.messages";
import { projectDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/_components/project-dialog.messages";
import { projectsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/_components/projects-page-content.messages";
import { db, schema } from "@/lib/database/client";
import { insertJobs, updateJobs } from "@/lib/job-change-events/job-writes";
import { loadErrorMessages } from "@/components/ui/load-error.messages";

import { organizationDashboardPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  provisionWorkspaceMember,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  editorRow,
  seedSourceFile,
  seedStringsTask,
  seedTranslations,
  signInMember,
  skipEditorIntroduction,
} from "../helpers/content-editor-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { jobPath, seedJobChain } from "../helpers/job-page-fixture";
import { createTeam, localIds, setProjectTeam } from "../helpers/library-fixture";
import { seedPersonTasks } from "../helpers/person-task-fixture";
import { pickUploadFile, uploadPickedFile } from "../helpers/project-files";
import { languageName } from "../helpers/project-overview";
import { seedTranslateTask } from "../helpers/reporting-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const UI_TIMEOUT_MS = 30_000;
const PAGE_TIMEOUT_MS = 60_000;
const DAY_MS = 86_400_000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const OPEN_STATUSES = ["queued", "running", "waiting_for_review"] as const;

const daysFromNow = (days: number) => new Date(Date.now() + days * DAY_MS);

async function signInWithWorkspace() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  return { page, identity, slug: identity.organizationSlug, ...(await localIds(identity)) };
}

async function openOverview(page: Page, organizationSlug: string) {
  await openPage(page, organizationDashboardPath(organizationSlug), "page-dashboard");
}

/** A section of the overview, found by its heading. */
function section(page: Page, label: MessageDescriptor) {
  return page.getByRole("region", { name: uiText(label), exact: true });
}

/** A thing to act on, found by its title. */
function row(page: Page, title: string) {
  return page.getByRole("listitem", { name: title, exact: true });
}

/** The titles of a section's rows, from the top. */
function rowTitles(page: Page, label: MessageDescriptor) {
  return section(page, label)
    .getByRole("listitem")
    .getByRole("heading", { level: 3 })
    .allTextContents();
}

/** The button of a row, whose name also says which row it is. */
function rowAction(page: Page, title: string, action: MessageDescriptor) {
  return row(page, title).getByRole("link", {
    name: uiText(messages.actionLabel, { action: uiText(action), title }),
    exact: true,
  });
}

async function waitForText(page: Page, text: string) {
  await page
    .getByTestId("page-dashboard")
    .getByText(text, { exact: true })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** The card of a number at the top of the overview. */
function metricCard(page: Page, label: MessageDescriptor) {
  return page
    .getByTestId("page-dashboard")
    .locator('[data-slot="stat"]')
    .filter({ has: page.getByText(uiText(label), { exact: true }) });
}

async function expectMetric(page: Page, label: MessageDescriptor, value: number, detail: string) {
  const card = metricCard(page, label);
  await card
    .getByText(String(value), { exact: true })
    .first()
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  await card.getByText(detail, { exact: true }).waitFor({ state: "visible" });
}

/** Checks the steps of a new workspace: those done, and the action of each that is not. */
async function expectSetup(page: Page, done: number, steps: readonly (readonly [Step, boolean])[]) {
  const setup = section(page, messages.setupLabel);
  await setup
    .getByText(uiText(messages.setupProgress, { done, total: steps.length }), { exact: true })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  expect(await rowTitles(page, messages.setupLabel)).toEqual(
    steps.map(([step]) => uiText(messages[`${step}StepTitle`])),
  );
  for (const [index, [step, isDone]] of steps.entries()) {
    const stepRow = row(page, uiText(messages[`${step}StepTitle`]));
    const status = isDone
      ? uiText(messages.stepDone)
      : uiText(messages.stepNumber, { number: index + 1 });
    await stepRow.getByText(status, { exact: true }).waitFor({ state: "visible" });
    expect(await stepRow.getByRole("link").count()).toBe(isDone ? 0 : 1);
  }
}

type Step = "project" | "content" | "teammates";

/** The jobs still open in these projects, as the database has them. */
async function countOpenJobs(projectIds: readonly string[]) {
  return db.$count(
    schema.jobs,
    and(
      inArray(schema.jobs.projectId, [...projectIds]),
      inArray(schema.jobs.status, [...OPEN_STATUSES]),
    ),
  );
}

/** What the numbers of the last seven days must be, worked out from the database. */
async function readTeamNumbers(organizationId: string) {
  const since = daysFromNow(-7);
  const [jobs, translations] = await Promise.all([
    db.$count(
      schema.jobs,
      and(eq(schema.jobs.organizationId, organizationId), gte(schema.jobs.createdAt, since)),
    ),
    db.$count(
      schema.projectTranslations,
      and(
        eq(schema.projectTranslations.organizationId, organizationId),
        gte(schema.projectTranslations.updatedAt, since),
      ),
    ),
  ]);
  return { jobs, translations };
}

function openWork(jobs: number, projects: number) {
  return uiText(messages.openWork, {
    jobs: uiText(messages.openJobCount, { count: jobs }),
    projects: uiText(messages.projectCount, { count: projects }),
  });
}

async function seedCheckoutFile(project: NativeProjectFixture) {
  return seedSourceFile(project, "locales/checkout.json", [
    { key: "checkout.pay", sourceText: "Pay now", text: "Payer", status: "needs_review" },
    { key: "checkout.cancel", sourceText: "Cancel order" },
  ]);
}

/** A project in French and German with every string approved: two strings of two words. */
async function seedReviewedProject(identity: Parameters<typeof provisionNativeProjectFixture>[0]) {
  const project = await provisionNativeProjectFixture(identity, "Reviewed E2E", {
    targetLocales: [FRENCH, GERMAN],
  });
  await seedSourceFile(project, "locales/account.json", [
    { key: "account.open", sourceText: "Open account", text: "Ouvrir compte", status: "approved" },
    {
      key: "account.close",
      sourceText: "Close account",
      text: "Fermer compte",
      status: "approved",
    },
  ]);
  await seedTranslations(project, GERMAN, {
    "account.open": { text: "Konto eröffnen", status: "approved" },
    "account.close": { text: "Konto schließen", status: "approved" },
  });
  return project;
}

function projectProgress(page: Page, reviewed: number, awaiting: number) {
  return page.getByTestId("page-dashboard").getByRole("meter", {
    name: uiText(messages.progressLabel, { reviewed, awaiting, untranslated: 0 }),
    exact: true,
  });
}

describe("workspace overview", () => {
  useE2eBrowser();

  // @journey home.overview.new
  it(
    "ticks off the steps of a new workspace as each is done",
    async () => {
      const { page, identity, slug, organizationId } = await signInWithWorkspace();
      await expectSetup(page, 0, [
        ["project", false],
        ["content", false],
        ["teammates", false],
      ]);

      // The first step opens the form of a new project.
      await waitForSettledPage(page);
      await rowAction(page, uiText(messages.projectStepTitle), messages.projectStepAction).click();
      const dialog = page.getByRole("dialog", {
        name: uiText(projectsPageContentMessages.createProjectTitle),
      });
      await dialog.waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
      await dialog
        .getByRole("textbox", { name: uiText(projectDialogMessages.nameLabel) })
        .fill("First project");
      await dialog
        .getByRole("button", { name: uiText(projectDialogMessages.saveProject), exact: true })
        .click();
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      const [project] = await db
        .select({ id: schema.projects.id })
        .from(schema.projects)
        .where(eq(schema.projects.organizationId, organizationId));
      await openOverview(page, slug);
      await expectSetup(page, 1, [
        ["project", true],
        ["content", false],
        ["teammates", false],
      ]);

      await provisionWorkspaceMember(identity, "translator");
      await openOverview(page, slug);
      await expectSetup(page, 2, [
        ["project", true],
        ["content", false],
        ["teammates", true],
      ]);

      // The last step opens the new project's files. With content, the workspace is set up.
      await waitForSettledPage(page);
      await rowAction(page, uiText(messages.contentStepTitle), messages.contentStepAction).click();
      await page.waitForURL((url) => url.pathname.endsWith(`/projects/${project!.id}/files`), {
        timeout: PAGE_TIMEOUT_MS,
      });
      await pickUploadFile(page, {
        name: "checkout.json",
        mimeType: "application/json",
        content: JSON.stringify({ pay: "Pay now" }),
      });
      await uploadPickedFile(page, "checkout.json");
      await openOverview(page, slug);
      await waitForText(page, uiText(messages.openWorkNone));
      expect(await section(page, messages.setupLabel).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.overview.attention
  it(
    "lists late and failed jobs, and opens each one",
    async () => {
      const { page, identity, slug, organizationId, userId } = await signInWithWorkspace();
      const shop = await provisionNativeProjectFixture(identity, "Shop E2E");
      const help = await provisionNativeProjectFixture(identity, "Help E2E");
      const shopFile = await seedCheckoutFile(shop);
      const [overdue] = await seedPersonTasks(shop, userId, [
        { title: "Spring sale review", dueAt: daysFromNow(-2) },
      ]);
      const helpFile = await seedCheckoutFile(help);
      const [failedId] = await seedJobChain(help, {
        createdByUserId: userId,
        keyIds: Object.values(helpFile.keyIds),
        steps: [{ kind: "agent", status: "failed", title: "Help center translation" }],
      });
      // Work that needs no attention, and work from before the week the numbers cover.
      await seedStringsTask(shop, {
        ownerUserId: userId,
        keyIds: [shopFile.keyIds["checkout.pay"]!],
        title: "Later review",
        dueAt: daysFromNow(20),
      });
      const oldId = await seedStringsTask(shop, {
        ownerUserId: userId,
        keyIds: [shopFile.keyIds["checkout.pay"]!],
        title: "Older review",
      });
      await updateJobs(db, {
        set: { createdAt: daysFromNow(-20) },
        where: eq(schema.jobs.id, oldId),
      });
      await db
        .update(schema.projectTranslations)
        .set({ updatedAt: daysFromNow(-20) })
        .where(eq(schema.projectTranslations.projectId, help.projectId));

      const overdueTitle = `${overdue!.title} · ${languageName(FRENCH)}`;
      const failedTitle = `Help center translation · ${languageName(FRENCH)}`;
      const openAttention = async () => {
        await openOverview(page, slug);
        await section(page, messages.attentionLabel).waitFor({
          state: "visible",
          timeout: UI_TIMEOUT_MS,
        });
        await waitForSettledPage(page);
      };
      await openAttention();
      expect(await rowTitles(page, messages.attentionLabel)).toEqual([overdueTitle, failedTitle]);
      await waitForText(
        page,
        uiText(messages.attentionSummaryInProjects, {
          items: uiText(messages.attentionCount, { count: 2 }),
          projects: uiText(messages.projectCount, { count: 2 }),
        }),
      );
      await row(page, overdueTitle)
        .getByText(uiText(messages.daysOverdue, { count: 2 }), { exact: true })
        .waitFor({ state: "visible" });
      await row(page, failedTitle)
        .getByText(uiText(messages.jobFailed), { exact: true })
        .waitFor({ state: "visible" });

      const numbers = await readTeamNumbers(organizationId);
      // The older job and the older translation are left out.
      expect(numbers).toEqual({ jobs: 3, translations: 2 });
      const lastSevenDays = uiText(dashboardPageViewMessages.lastSevenDays);
      await expectMetric(page, dashboardPageViewMessages.jobsMetric, numbers.jobs, lastSevenDays);
      await expectMetric(
        page,
        dashboardPageViewMessages.translationsMetric,
        numbers.translations,
        lastSevenDays,
      );

      // Nobody has the late task yet, so an admin is asked to assign it.
      for (const [title, action, project, jobId] of [
        [overdueTitle, messages.assign, shop, overdue!.id],
        [failedTitle, messages.viewError, help, failedId!],
      ] as const) {
        await rowAction(page, title, action).click();
        await page.waitForURL((url) => url.pathname === jobPath(project, jobId), {
          timeout: PAGE_TIMEOUT_MS,
        });
        await page
          .getByTestId("page-job-detail")
          .waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
        await openAttention();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.overview.own
  it(
    "gives a translator their own work first, and only that of projects they can open",
    async () => {
      const { page, identity: owner, slug, organizationId, userId } = await signInWithWorkspace();
      const { userId: translatorId } = await signInMember(page, owner, "translator");

      // The steps of a new workspace are not theirs to do.
      await openOverview(page, slug);
      await waitForText(page, uiText(messages.openWorkNone));
      expect(await section(page, messages.setupLabel).count()).toBe(0);

      const shop = await provisionNativeProjectFixture(owner, "Shop E2E");
      const hidden = await provisionNativeProjectFixture(owner, "Hidden E2E");
      await setProjectTeam(hidden.projectId, await createTeam(organizationId, "Another team"));
      const shopFile = await seedCheckoutFile(shop);
      const hiddenFile = await seedCheckoutFile(hidden);
      const review = { ownerUserId: userId, keyIds: [shopFile.keyIds["checkout.pay"]!] };
      await seedStringsTask(shop, { ...review, title: "A colleague's review" });
      await seedJobChain(hidden, {
        createdByUserId: userId,
        keyIds: Object.values(hiddenFile.keyIds),
        steps: [{ kind: "agent", status: "failed", title: "Hidden translation" }],
      });
      await seedStringsTask(hidden, {
        ownerUserId: userId,
        keyIds: Object.values(hiddenFile.keyIds),
        title: "Hidden review",
      });

      // Without work of their own, they see how much is open in the projects of their team.
      await openOverview(page, slug);
      const visibleJobs = await countOpenJobs([shop.projectId]);
      expect(visibleJobs).toBe(1);
      expect(await countOpenJobs([shop.projectId, hidden.projectId])).toBe(2);
      await waitForText(page, openWork(visibleJobs, 1));
      const overview = page.getByTestId("page-dashboard");
      await waitForSettledPage(page);
      expect(await overview.getByText(shop.projectName).count()).toBeGreaterThan(0);
      expect(await overview.getByText(hidden.projectName).count()).toBe(0);
      expect(await overview.getByText("Hidden translation").count()).toBe(0);
      expect(await overview.getByText("Hidden review").count()).toBe(0);

      // Not in the order they are due.
      await seedTranslateTask(shop, {
        ownerUserId: translatorId,
        keyIds: [shopFile.keyIds["checkout.cancel"]!],
        title: "Translate buttons",
      });
      const mine = { ...review, ownerUserId: translatorId };
      await seedStringsTask(shop, { ...mine, title: "Next review", dueAt: daysFromNow(5) });
      const lateId = await seedStringsTask(shop, {
        ...mine,
        title: "Late review",
        dueAt: daysFromNow(-2),
      });
      for (const completedAt of [daysFromNow(-1), daysFromNow(-20)]) {
        await insertJobs(db, {
          values: {
            id: `job_${randomUUID()}`,
            organizationId,
            projectId: shop.projectId,
            ownerUserId: translatorId,
            assigneeType: "user",
            kind: "proofread",
            status: "succeeded",
            completedAt,
            inputPayload: {
              sourceLocale: "en-US",
              targetLocales: [FRENCH],
              metadata: { title: "Finished review" },
            },
          },
        });
      }

      await openOverview(page, slug);
      await section(page, messages.assignedLabel).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      expect(await rowTitles(page, messages.assignedLabel)).toEqual([
        "Late review",
        "Next review",
        "Translate buttons",
      ]);
      const assigned = await db.$count(
        schema.jobs,
        and(
          eq(schema.jobs.ownerUserId, translatorId),
          inArray(schema.jobs.status, [...OPEN_STATUSES]),
        ),
      );
      const completed = await db.$count(
        schema.jobs,
        and(
          eq(schema.jobs.ownerUserId, translatorId),
          eq(schema.jobs.status, "succeeded"),
          gte(schema.jobs.completedAt, daysFromNow(-7)),
        ),
      );
      expect({ assigned, completed }).toEqual({ assigned: 3, completed: 1 });
      await expectMetric(
        page,
        messages.assignedMetric,
        assigned,
        uiText(messages.assignedOverdue, { count: 1 }),
      );
      await expectMetric(
        page,
        messages.jobsCompletedMetric,
        completed,
        uiText(dashboardPageViewMessages.lastSevenDays),
      );
      await row(page, "Late review")
        .getByText(uiText(messages.stringsToReview, { count: 1 }))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await rowAction(page, "Translate buttons", messages.translateAction).waitFor({
        state: "visible",
      });

      // Neither the team's numbers and problems, nor what only a manager may do.
      await waitForSettledPage(page);
      for (const label of [
        dashboardPageViewMessages.jobsMetric,
        dashboardPageViewMessages.translationsMetric,
        dashboardPageViewMessages.automationsMetric,
      ]) {
        expect(await metricCard(page, label).count()).toBe(0);
      }
      expect(await section(page, messages.attentionLabel).count()).toBe(0);
      expect(await overview.getByText("A colleague's review").count()).toBe(0);
      expect(await overview.getByText(hidden.projectName).count()).toBe(0);
      expect(
        await overview.getByRole("link", { name: uiText(messages.assign), exact: true }).count(),
      ).toBe(0);

      await rowAction(page, "Late review", messages.reviewAction).click();
      await page.waitForURL((url) => url.href.includes(lateId), { timeout: PAGE_TIMEOUT_MS });
      await skipEditorIntroduction(page);
      await editorRow(page, "Pay now").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      // The task's own string, not the rest of the file.
      expect(await editorRow(page, "Cancel order").count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.overview.clear
  it(
    "says when everything is reviewed, and stops saying it when a string is not",
    async () => {
      const { page, identity, slug } = await signInWithWorkspace();
      const project = await seedReviewedProject(identity);
      const caughtUp = uiText(messages.caughtUpSummary, { count: 2 });

      await openOverview(page, slug);
      await waitForText(page, caughtUp);
      await projectProgress(page, 100, 0).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await section(page, messages.attentionLabel).count()).toBe(0);

      await db
        .update(schema.projectTranslations)
        .set({ status: "needs_review" })
        .where(
          and(
            eq(schema.projectTranslations.projectId, project.projectId),
            eq(schema.projectTranslations.text, "Konto schließen"),
          ),
        );
      await openOverview(page, slug);
      // One of four translations of the same length.
      await projectProgress(page, 75, 25).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await waitForText(page, uiText(messages.openWorkNone));
      expect(await page.getByText(caughtUp).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.overview.clear
  it(
    "says that late and failed work did not load, instead of that everything is done",
    async () => {
      const { page, identity, slug } = await signInWithWorkspace();
      await seedReviewedProject(identity);
      const caughtUp = uiText(messages.caughtUpSummary, { count: 2 });
      const isRisks = (url: URL) => url.pathname === `/v1/orgs/${slug}/overview/risks`;

      await page.route(isRisks, (route) => route.abort());
      try {
        await openOverview(page, slug);
        // The page asks a few times before it gives up.
        const alert = section(page, messages.attentionLabel)
          .getByRole("alert")
          .filter({ hasText: uiText(messages.attentionError) });
        await alert.waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
        // The rest of the page did load.
        await projectProgress(page, 100, 0).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await page.getByText(caughtUp).count()).toBe(0);
        await page.unroute(isRisks);
        await alert
          .getByRole("button", { name: uiText(loadErrorMessages.retry), exact: true })
          .click();
        await alert.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
        await waitForText(page, caughtUp);
      } finally {
        await page.unroute(isRisks);
      }
    },
    TEST_TIMEOUT_MS,
  );
});
