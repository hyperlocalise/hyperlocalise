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
import { describe, expect, it, vi } from "vite-plus/test";

import { dashboardPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/dashboard/_components/dashboard-page-content.messages";
import { overviewPageMessages } from "@/packages/workspace/viewing-overview/overview-page.messages";
import type { GetStartedStepId } from "@/packages/workspace/viewing-overview/overview-mode";
import { overviewStateMessages as messages } from "@/packages/workspace/viewing-overview/overview-state.messages";
import { projectDialogMessages } from "@/packages/projects/editing-projects/project-dialog.messages";
import { projectsPageViewMessages } from "@/packages/projects/tracking-projects/projects-page-view.messages";
import { chatDockMessages } from "@/components/app-shell/chat-dock/chat-dock.messages";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { loadErrorMessages } from "@/components/ui/load-error.messages";
import { db, schema } from "@/lib/database/client";
import { WORKSPACE_FEATURE_UNAVAILABLE_REASON } from "@/lib/flags/workos-flag-entities";
import { insertJobs, updateJobs } from "@/lib/job-change-events/job-writes";

import { organizationDashboardPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  provisionWorkspaceMember,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { openSecondBrowser } from "../helpers/access-fixture";
import { seedUploadAutomation } from "../helpers/automation-fixture";
import {
  editorRow,
  seedSourceFile,
  seedStringsTask,
  seedTranslations,
  signInMember,
} from "../helpers/content-editor-fixture";
import {
  addSourceFile,
  readKeyIds,
  signInToNewWorkspace,
  startFileJob,
  waitForFileJob,
} from "../helpers/file-job-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { expectToast, jobPath, seedJobChain } from "../helpers/job-page-fixture";
import { addTeammate, switchTo, type Teammate } from "../helpers/job-template-fixture";
import { createTeam, localIds, seedGlossary, setProjectTeam } from "../helpers/library-fixture";
import { requestAs, seedPersonTasks } from "../helpers/person-task-fixture";
import {
  downloadTranslations,
  gotoFilesPage,
  openFilesPage,
  pickUploadFile,
  uploadPickedFile,
} from "../helpers/project-files";
import { languageName } from "../helpers/project-overview";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { addQuery } from "../helpers/query-fixture";
import { seedTranslateTask } from "../helpers/reporting-fixture";
import { uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const UI_TIMEOUT_MS = 30_000;
/** For tests in which AI translates files. */
const AI_TEST_TIMEOUT_MS = 600_000;
/** Time for the overview to say what changed, with the page opened again for each try. */
const OVERVIEW_RELOADS = { timeout: 60_000, interval: 2_000 };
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
  return section(page, label).getByRole("listitem").getByRole("heading").allTextContents();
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

/** Checks the steps of a new workspace, and which are done. */
async function expectSetup(
  page: Page,
  done: number,
  steps: readonly (readonly [GetStartedStepId, boolean])[],
) {
  const setup = section(page, messages.setupLabel);
  await setup
    .getByText(uiText(messages.setupProgress, { done, total: steps.length }), { exact: true })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  expect(await rowTitles(page, messages.setupLabel)).toEqual(
    steps.map(([step]) => uiText(messages[`${step}StepTitle`])),
  );
  for (const [step, isDone] of steps) {
    const stepRow = row(page, uiText(messages[`${step}StepTitle`]));
    expect(await stepRow.getByText(uiText(messages.stepDone), { exact: true }).count()).toBe(
      isDone ? 1 : 0,
    );
  }
}

async function hideGetStarted(page: Page) {
  const setup = section(page, messages.setupLabel);
  const saved = page.waitForResponse(
    (response) =>
      response.request().method() !== "GET" && response.url().endsWith("/v1/me/preferences"),
    { timeout: UI_TIMEOUT_MS },
  );
  await setup.getByRole("button", { name: uiText(messages.setupHide), exact: true }).click();
  await setup.waitFor({ state: "detached", timeout: UI_TIMEOUT_MS });
  await saved;
}

/** A query's own page, whose address has its number. */
const isQueryPage = (url: URL) => /\/issues\/[^/]+$/.test(url.pathname);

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
        ["languageAssets", false],
        ["job", false],
        ["teammates", false],
        ["delivery", false],
      ]);

      // The first step opens the form of a new project.
      await waitForSettledPage(page);
      await rowAction(page, uiText(messages.projectStepTitle), messages.projectStepAction).click();
      const dialog = page.getByRole("dialog", {
        name: uiText(projectsPageViewMessages.createProjectTitle),
      });
      await dialog.waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
      await dialog
        .getByRole("textbox", { name: uiText(projectDialogMessages.nameLabel) })
        .fill("First project");
      await dialog
        .getByRole("button", { name: uiText(projectDialogMessages.createProject), exact: true })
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
        ["languageAssets", false],
        ["job", false],
        ["teammates", false],
        ["delivery", false],
      ]);

      await provisionWorkspaceMember(identity, "translator");
      await openOverview(page, slug);
      await expectSetup(page, 2, [
        ["project", true],
        ["content", false],
        ["languageAssets", false],
        ["job", false],
        ["teammates", true],
        ["delivery", false],
      ]);

      // This step opens the new project's files. With content, the usual page joins the steps.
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
      await expectSetup(page, 3, [
        ["project", true],
        ["content", true],
        ["languageAssets", false],
        ["job", false],
        ["teammates", true],
        ["delivery", false],
      ]);

      // Hidden steps stay hidden, and the New request button takes their place.
      await waitForSettledPage(page);
      await hideGetStarted(page);
      await openOverview(page, slug);
      await waitForText(page, uiText(messages.openWorkNone));
      expect(await section(page, messages.setupLabel).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.overview.first-delivery
  it(
    "leads a new workspace from its first file to its first delivery, step by step",
    async () => {
      const { page, identity, slug, organizationId, userId } = await signInWithWorkspace();
      const project = await provisionNativeProjectFixture(identity, "First delivery E2E");
      const sourcePath = "checkout.json";
      await gotoFilesPage(page, project);
      await pickUploadFile(page, {
        name: sourcePath,
        mimeType: "application/json",
        content: JSON.stringify({ pay: "Pay now" }),
      });
      await uploadPickedFile(page, sourcePath);
      // The strings come in after the file.
      const keyIds = await vi.waitFor(async () => {
        const ids = Object.values(await readKeyIds(project.projectId));
        expect(ids).toHaveLength(1);
        return ids;
      }, BACKGROUND_WORK);
      const expectNextStep = async (next: GetStartedStepId, done: readonly GetStartedStepId[]) => {
        await openOverview(page, slug);
        const steps = ["project", "content", "languageAssets", "job", "teammates", "delivery"];
        await expectSetup(
          page,
          done.length,
          (steps as GetStartedStepId[]).map((step) => [step, done.includes(step)]),
        );
        const current = section(page, messages.setupLabel).locator('[aria-current="step"]');
        expect(await current.getByRole("heading").allTextContents()).toEqual([
          uiText(messages[`${next}StepTitle`]),
        ]);
        await waitForSettledPage(page);
      };

      await expectNextStep("languageAssets", ["project", "content"]);
      await seedGlossary(organizationId);
      await expectNextStep("job", ["project", "content", "languageAssets"]);
      await seedTranslateTask(project, {
        ownerUserId: userId,
        keyIds,
        title: "First job",
      });
      await seedTranslations(project, FRENCH, { pay: { text: "Payer", status: "approved" } });
      await expectNextStep("teammates", ["project", "content", "languageAssets", "job"]);
      await provisionWorkspaceMember(identity, "translator");
      await expectNextStep("delivery", [
        "project",
        "content",
        "languageAssets",
        "job",
        "teammates",
      ]);

      // The last step leads to Sync. Without one, a file that is downloaded is delivered too.
      await rowAction(
        page,
        uiText(messages.deliveryStepTitle),
        messages.deliveryStepAction,
      ).click();
      await page.waitForURL((url) => url.pathname.endsWith(`/projects/${project.projectId}/sync`), {
        timeout: PAGE_TIMEOUT_MS,
      });
      await openFilesPage(page, project, sourcePath);
      const { content } = await downloadTranslations(page, sourcePath, FRENCH);
      expect(JSON.parse(content.toString())).toEqual({ pay: "Payer" });

      // With the last step done, the steps have done their work and leave the page.
      await openOverview(page, slug);
      await waitForText(page, openWork(1, 1));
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
        .locator('[data-slot="due-date"][data-urgency="overdue"]')
        .waitFor({ state: "visible" });
      await row(page, failedTitle)
        .getByText(uiText(messages.jobFailed), { exact: true })
        .waitFor({ state: "visible" });

      const numbers = await readTeamNumbers(organizationId);
      // The older job and the older translation are left out.
      expect(numbers).toEqual({ jobs: 3, translations: 2 });
      const lastSevenDays = uiText(overviewPageMessages.lastSevenDays);
      await expectMetric(page, overviewPageMessages.jobsMetric, numbers.jobs, lastSevenDays);
      await expectMetric(
        page,
        overviewPageMessages.translationsMetric,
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

  // @journey home.overview.attention > home.overview.attention.dismiss
  it(
    "dismisses a failed job for the whole workspace, and brings it back with Undo",
    async () => {
      const { page, identity, slug, organizationId, userId } = await signInWithWorkspace();
      const help = await provisionNativeProjectFixture(identity, "Help E2E");
      const file = await seedCheckoutFile(help);
      const [failedId] = await seedJobChain(help, {
        createdByUserId: userId,
        keyIds: Object.values(file.keyIds),
        steps: [{ kind: "agent", status: "failed", title: "Help center translation" }],
      });
      // A late task that nobody dismisses keeps the section open for both people.
      const [overdue] = await seedPersonTasks(help, userId, [
        { title: "Spring sale review", dueAt: daysFromNow(-2) },
      ]);
      const colleague = await addTeammate(identity, organizationId, "admin", {
        firstName: "Cora",
        lastName: "Colleague",
      });
      const failedTitle = `Help center translation · ${languageName(FRENCH)}`;
      const overdueTitle = `${overdue!.title} · ${languageName(FRENCH)}`;
      const dismissButton = (of: Page, action: MessageDescriptor) =>
        row(of, failedTitle).getByRole("button", {
          name: uiText(messages.actionLabel, { action: uiText(action), title: failedTitle }),
          exact: true,
        });
      const readDismissedAt = async () => {
        const [job] = await db
          .select({
            dismissedAt: schema.jobs.failureDismissedAt,
            status: schema.jobs.status,
          })
          .from(schema.jobs)
          .where(eq(schema.jobs.id, failedId!));
        return job!;
      };
      /** Opens the overview and waits until these rows, and no others, ask for attention. */
      const expectAttention = async (of: Page, titles: readonly string[]) => {
        await openOverview(of, slug);
        await vi.waitFor(
          async () => expect(await rowTitles(of, messages.attentionLabel)).toEqual(titles),
          { timeout: UI_TIMEOUT_MS, interval: 250 },
        );
      };

      const second = await openSecondBrowser(page);
      try {
        await switchTo(second.page, colleague);
        await expectAttention(second.page, [overdueTitle, failedTitle]);
        await expectAttention(page, [overdueTitle, failedTitle]);

        await dismissButton(page, messages.dismiss).click();
        await row(page, failedTitle)
          .getByText(uiText(messages.dismissed), { exact: true })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        // The job still failed: only its call for attention is gone.
        const dismissed = await readDismissedAt();
        expect(dismissed.dismissedAt).not.toBeNull();
        expect(dismissed.status).toBe("failed");
        await expectAttention(second.page, [overdueTitle]);

        await dismissButton(page, doneMarkMessages.undo).click();
        await dismissButton(page, messages.dismiss).waitFor({
          state: "visible",
          timeout: UI_TIMEOUT_MS,
        });
        expect((await readDismissedAt()).dismissedAt).toBeNull();
        await expectAttention(second.page, [overdueTitle, failedTitle]);
      } finally {
        await second.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey translate.file > home.overview.attention.settled
  it(
    "takes a failed job off the list once later jobs have translated its file into every language",
    async () => {
      const page = getE2ePage();
      const workspace = await signInToNewWorkspace();
      const slug = workspace.identity.organizationSlug;
      const file = await addSourceFile(workspace, {
        strings: { "checkout.pay": "Pay now", "checkout.back": "Back to the cart" },
        targetLocales: [FRENCH, GERMAN],
      });
      const { userId } = await localIds(workspace.identity);
      const uploaded = await db
        .select({ versionId: schema.repositorySourceFileVersions.id })
        .from(schema.repositorySourceFileVersions)
        .where(eq(schema.repositorySourceFileVersions.storedFileId, file.fileId));
      expect(uploaded).toHaveLength(1);
      const failedId = `job_${randomUUID()}`;
      await insertJobs(db, {
        values: {
          id: failedId,
          organizationId: file.organizationId,
          projectId: file.projectId,
          createdByUserId: userId,
          kind: "translation",
          status: "failed",
          createdAt: daysFromNow(-1),
          updatedAt: daysFromNow(-1),
          inputPayload: {
            sourceFileId: file.fileId,
            fileFormat: file.fileFormat,
            sourceLocale: file.sourceLocale,
            targetLocales: file.targetLocales,
            metadata: { title: "First translation" },
          },
        },
      });
      await db.insert(schema.translationJobDetails).values({
        jobId: failedId,
        type: "file",
        sourceFileVersionId: uploaded[0]!.versionId,
      });
      const failedRow = page.getByRole("listitem", { name: /^First translation · / });
      const openAndCount = async () => {
        await openOverview(page, slug);
        await waitForSettledPage(page);
        return failedRow.count();
      };
      await vi.waitFor(async () => expect(await openAndCount()).toBe(1), OVERVIEW_RELOADS);

      // French alone is not enough: the failed job was for German too.
      const french = await waitForFileJob(await startFileJob({ ...file, targetLocales: [FRENCH] }));
      expect(french.status).toBe("succeeded");
      expect(await openAndCount()).toBe(1);

      const german = await waitForFileJob(await startFileJob({ ...file, targetLocales: [GERMAN] }));
      expect(german.status).toBe("succeeded");
      await vi.waitFor(async () => expect(await openAndCount()).toBe(0), OVERVIEW_RELOADS);
      // The job is not rewritten: its page still says that it failed.
      const [failed] = await db
        .select({ status: schema.jobs.status, dismissedAt: schema.jobs.failureDismissedAt })
        .from(schema.jobs)
        .where(eq(schema.jobs.id, failedId));
      expect(failed).toEqual({ status: "failed", dismissedAt: null });
    },
    AI_TEST_TIMEOUT_MS,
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
        uiText(overviewPageMessages.lastSevenDays),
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
        overviewPageMessages.jobsMetric,
        overviewPageMessages.translationsMetric,
        overviewPageMessages.automationsMetric,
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

  // @journey home.overview.deliveries
  it(
    "puts failed deliveries first and counts what does not fit, until the delivery works",
    async () => {
      const { page, identity, slug, organizationId, userId } = await signInWithWorkspace();
      const shop = await provisionNativeProjectFixture(identity, "Shop E2E");
      await seedCheckoutFile(shop);
      const { projectId } = shop;
      const [sync] = await db
        .insert(schema.projectContentSyncs)
        .values({ organizationId, projectId, syncConfig: {} })
        .returning({ id: schema.projectContentSyncs.id });
      const finishSync = (status: "failed" | "succeeded") =>
        db.insert(schema.projectContentSyncRuns).values({
          syncId: sync!.id,
          organizationId,
          projectId,
          trigger: "manual",
          status,
          completedAt: new Date(),
        });
      const [distribution] = await db
        .insert(schema.otaDistributions)
        .values({
          organizationId,
          projectId,
          name: "Mobile app",
          publicHash: randomUUID().replaceAll("-", ""),
          locales: [FRENCH],
          format: "json",
        })
        .returning({ id: schema.otaDistributions.id });
      const finishRelease = (sequence: number, status: "failed" | "success") =>
        db.insert(schema.otaReleases).values({
          organizationId,
          distributionId: distribution!.id,
          sequence,
          status,
          manifest: {
            schema_version: 1,
            format: "json",
            files: [],
            languages: [FRENCH],
            language_mapping: {},
            timestamp: 0,
            content: {},
          },
        });
      await finishRelease(1, "failed");
      await finishSync("failed");
      await seedPersonTasks(shop, userId, [
        { title: "Due soon review", ownerUserId: userId, dueAt: new Date(Date.now() + 3_600_000) },
      ]);
      await seedPersonTasks(shop, userId, [{ title: "Late review", dueAt: daysFromNow(-3) }]);

      const syncTitle = uiText(messages.contentSyncFailed);
      const releaseTitle = `Mobile app · ${languageName(FRENCH)}`;
      const lateTitle = `Late review · ${languageName(FRENCH)}`;
      const soonTitle = `Due soon review · ${languageName(FRENCH)}`;
      const expectAttention = async (total: number, titles: readonly string[]) => {
        await openOverview(page, slug);
        await waitForText(
          page,
          total > titles.length
            ? uiText(messages.attentionSummary, { count: total })
            : uiText(messages.attentionSummaryInProjects, {
                items: uiText(messages.attentionCount, { count: total }),
                projects: uiText(messages.projectCount, { count: 1 }),
              }),
        );
        await expect
          .poll(() => rowTitles(page, messages.attentionLabel), { timeout: UI_TIMEOUT_MS })
          .toEqual(titles);
        await waitForSettledPage(page);
      };
      await expectAttention(4, [syncTitle, releaseTitle, lateTitle]);
      await row(page, syncTitle)
        .getByText(uiText(messages.syncBlocked), { exact: true })
        .waitFor({ state: "visible" });
      await row(page, releaseTitle)
        .getByText(uiText(messages.releaseFailed), { exact: true })
        .waitFor({ state: "visible" });
      for (const [title, projectPage] of [
        [syncTitle, "sync"],
        [releaseTitle, "releases"],
      ] as const) {
        await rowAction(page, title, messages.viewError).click();
        await page.waitForURL(
          (url) => url.pathname.endsWith(`/projects/${projectId}/${projectPage}`),
          { timeout: PAGE_TIMEOUT_MS },
        );
        await expectAttention(4, [syncTitle, releaseTitle, lateTitle]);
      }

      await finishSync("succeeded");
      await expectAttention(3, [releaseTitle, lateTitle, soonTitle]);
      await finishRelease(2, "success");
      await expectAttention(2, [lateTitle, soonTitle]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.overview.feeds
  it(
    "shows a manager the latest jobs, projects, queries and automation runs, each with its page",
    async () => {
      const { page, identity, slug, organizationId, userId } = await signInWithWorkspace();
      const shop = await provisionNativeProjectFixture(identity, "Shop E2E");
      const help = await provisionNativeProjectFixture(identity, "Help E2E");
      const shopFile = await seedCheckoutFile(shop);
      const helpFile = await seedCheckoutFile(help);
      const openId = await seedStringsTask(shop, {
        ownerUserId: userId,
        keyIds: [shopFile.keyIds["checkout.pay"]!],
        title: "Checkout review",
      });
      const [failedId] = await seedJobChain(help, {
        createdByUserId: userId,
        keyIds: Object.values(helpFile.keyIds),
        steps: [{ kind: "agent", status: "failed", title: "Help translation" }],
      });
      const query = await addQuery(shop, { title: "What is a cart?", priority: "P1" });
      const automationId = await seedUploadAutomation(shop, "Translate uploads");
      const pausedId = await seedUploadAutomation(shop, "Resting automation");
      await db
        .update(schema.workspaceAutomations)
        .set({ status: "paused" })
        .where(eq(schema.workspaceAutomations.id, pausedId));

      const overview = page.getByTestId("page-dashboard");
      const link = (path: string, text: string) =>
        overview.locator(`a[href$="/org/${slug}${path}"]`).filter({ hasText: text });
      const expectLink = (path: string, ...texts: string[]) =>
        texts
          .reduce((found, text) => found.filter({ hasText: text }), link(path, ""))
          .first()
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      const automationsMetric = overviewPageMessages.automationsMetric;

      await openOverview(page, slug);
      await expectMetric(
        page,
        automationsMetric,
        2,
        uiText(overviewPageMessages.pausedCount, { count: 1 }),
      );
      await expectMetric(
        page,
        overviewPageMessages.issuesMetric,
        1,
        uiText(overviewPageMessages.p1Count, { count: 1 }),
      );
      await waitForText(page, uiText(overviewPageMessages.automationsEmpty));

      await db.insert(schema.workspaceAutomationRuns).values({
        automationId,
        organizationId,
        triggerSource: "source_upload",
        status: "failed",
        completedAt: new Date(),
      });
      await openOverview(page, slug);
      await expectMetric(page, automationsMetric, 2, uiText(messages.failedRuns, { count: 1 }));
      const failed = uiText(overviewPageMessages.runStatusFailed);
      const count = (message: MessageDescriptor) => uiText(message, { count: 1 });
      await expectLink(`/projects/${help.projectId}/jobs/${failedId}`, "Help translation", failed);
      await expectLink(
        `/projects/${shop.projectId}/jobs/${openId}`,
        "Checkout review",
        uiText(overviewPageMessages.jobStatusWaiting),
      );
      await expectLink(
        `/projects/${help.projectId}`,
        help.projectName,
        count(overviewPageMessages.projectFailedCount),
      );
      await expectLink(
        `/projects/${shop.projectId}`,
        shop.projectName,
        count(overviewPageMessages.projectOpenCount),
      );
      await expectLink(
        `/automations/${automationId}`,
        "Translate uploads",
        uiText(overviewPageMessages.triggerSourceUpload),
        failed,
      );
      await expectLink("/projects", uiText(overviewPageMessages.viewAll));
      await expectLink("/issues", uiText(overviewPageMessages.viewBoard));
      await expectLink("/automations", uiText(overviewPageMessages.viewAutomations));

      await waitForSettledPage(page);
      await overview.getByRole("link").filter({ hasText: query.title }).click();
      await page.waitForURL(isQueryPage, { timeout: PAGE_TIMEOUT_MS });
      await page
        .getByText(query.title)
        .first()
        .waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });

      // The button of the page starts a request to the assistant.
      await openOverview(page, slug);
      await waitForSettledPage(page);
      await hideGetStarted(page);
      await overview.getByRole("button", { name: uiText(overviewPageMessages.newRequest) }).click();
      await page
        .getByPlaceholder(uiText(chatDockMessages.emptyComposer))
        .waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.overview.waiting
  it(
    "keeps a reviewer's question under Waiting on others until someone answers it",
    async () => {
      const { page, identity: owner, slug, organizationId, userId } = await signInWithWorkspace();
      const project = await provisionNativeProjectFixture(owner, "Shop E2E");
      const file = await seedCheckoutFile(project);
      const admin = { identity: owner };
      const reviewer = await addTeammate(owner, organizationId, "reviewer", {
        firstName: "Rosa",
        lastName: "Asks",
      });
      await seedStringsTask(project, {
        ownerUserId: reviewer.userId,
        keyIds: [file.keyIds["checkout.pay"]!],
        title: "Checkout review",
      });
      const asked = await addQuery(
        { ...project, userId: reviewer.userId },
        { title: "Is Pay a verb here?", assigneeUserId: userId },
      );
      await addQuery(project, { title: "Someone else's question" });
      const comment = async (person: Pick<Teammate, "identity">, body: string) => {
        const path = `/projects/${project.projectId}/issue-sheet/${asked.id}/comments`;
        expect((await requestAs(person, "POST", path, { body })).status).toBe(201);
      };
      const overview = page.getByTestId("page-dashboard");
      const question = overview.getByRole("link").filter({ hasText: asked.title });
      const queriesMetric = overviewPageMessages.issuesMetric;

      await switchTo(page, reviewer);
      const expectWaiting = async () => {
        await openOverview(page, slug);
        await question
          .filter({ hasText: uiPattern(messages.askedName) })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await expectMetric(page, queriesMetric, 1, uiText(messages.awaitingReplies));
        expect(await overview.getByText("Someone else's question").count()).toBe(0);
      };
      await expectWaiting();

      await comment(admin, "Yes, it is a button.");
      await openOverview(page, slug);
      await waitForText(page, uiText(messages.waitingEmpty));
      await expectMetric(page, queriesMetric, 0, uiText(messages.noReplies));
      expect(await question.count()).toBe(0);

      await comment(reviewer, "And on the receipt?");
      await expectWaiting();
      await waitForSettledPage(page);
      await question.click();
      await page.waitForURL(isQueryPage, { timeout: PAGE_TIMEOUT_MS });
      await page
        .getByText("And on the receipt?")
        .waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.overview.own
  it(
    "tells a translator that their work did not load, or that a page is not available to them",
    async () => {
      const { page, identity: owner, slug } = await signInWithWorkspace();
      const { userId: translatorId } = await signInMember(page, owner, "translator");
      const project = await provisionNativeProjectFixture(owner, "Shop E2E");
      const file = await seedCheckoutFile(project);
      await seedStringsTask(project, {
        ownerUserId: translatorId,
        keyIds: [file.keyIds["checkout.pay"]!],
        title: "Checkout review",
      });

      const isJobs = (url: URL) => url.pathname === `/v1/orgs/${slug}/jobs`;
      await page.route(isJobs, (route) => route.abort());
      try {
        await openOverview(page, slug);
        const alert = section(page, messages.assignedLabel)
          .getByRole("alert")
          .filter({ hasText: uiText(messages.assignmentsError) });
        await alert.waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
        await page.unroute(isJobs);
        await alert
          .getByRole("button", { name: uiText(loadErrorMessages.retry), exact: true })
          .click();
        await row(page, "Checkout review").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await alert.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      } finally {
        await page.unroute(isJobs);
      }

      // A page behind a switched off feature sends them here.
      await openPage(
        page,
        `${organizationDashboardPath(slug)}?reason=${WORKSPACE_FEATURE_UNAVAILABLE_REASON}`,
        "page-dashboard",
      );
      await expectToast(page, uiText(dashboardPageContentMessages.featureUnavailable));
      // Once: the address no longer says so.
      expect(new URL(page.url()).search).toBe("");
    },
    TEST_TIMEOUT_MS,
  );
});
