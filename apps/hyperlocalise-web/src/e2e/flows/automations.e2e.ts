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
 * Automations that an agent runs: made by a person, started by hand or by an upload. The AI mock
 * calls each tool the automation plans, so a run does what a real one does.
 */
import { randomUUID } from "node:crypto";

import { eq, inArray } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { automationUndoMessages as undoMessages } from "@/packages/automations/editing-automations/automation-undo.messages";
import { automationDetailPageContentMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automation-detail-page-content.messages";
import { workspaceAutomationFormMessages as formMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-form.messages";
import { workspaceAutomationTriggerMessages as triggerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-trigger-settings.messages";
import { viewToolbarMessages } from "@/components/ui/view-toolbar.messages";
import { db, schema } from "@/lib/database/client";
import { automationListMessages } from "@/packages/automations/tracking-automations/automation-list.messages";
import { runHistoryMessages } from "@/packages/automations/following-runs/run-history.messages";
import { runStatusBadgeMessages } from "@/packages/automations/following-runs/run-status-badge.messages";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openPage,
  provisionWorkspaceIdentity,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  chooseFormMenuItem,
  createAutomation,
  formButton,
  INSTRUCTIONS,
  nameField,
  openAutomation,
  openRunHistoryRow,
  readAutomation,
  readAutomationRuns,
  seedUploadAutomation,
  setAutomationActive,
  startNewAutomation,
  waitForAutomationRuns,
  waitForUploadTriggers,
} from "../helpers/automation-fixture";
import { SAVED } from "../helpers/content-editor-fixture";
import { waitForFileJob } from "../helpers/file-job-fixture";
import { toggleFilter } from "../helpers/filter-menu";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { addTeammate, switchTo } from "../helpers/job-template-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import { uploadFileInBrowser } from "../helpers/project-files";
import { createApiKey, uploadSourceFile } from "../helpers/public-api";
import { pickViewIcon, savedView, saveViewButton, viewForm } from "../helpers/saved-views";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;

const source = (text: string) => JSON.stringify({ title: text });
const newPath = (name: string) => `${name}-${randomUUID().slice(0, 8)}.json`;

async function readIssueTitles(projectId: string) {
  const issues = await db
    .select({ title: schema.issueSheetIssues.title })
    .from(schema.issueSheetIssues)
    .where(eq(schema.issueSheetIssues.projectId, projectId));
  return issues.map(({ title }) => title).sort();
}

async function readJobs(projectId: string) {
  return db
    .select({ id: schema.jobs.id, inputPayload: schema.jobs.inputPayload })
    .from(schema.jobs)
    .where(eq(schema.jobs.projectId, projectId));
}

describe("automations", () => {
  useE2eBrowser();

  // @journey flow.automation
  it(
    "runs by hand, and asks what to do with unsaved edits first",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Automation E2E");
      const name = `Weekly questions ${randomUUID().slice(0, 8)}`;

      await startNewAutomation(page, project, name);
      await chooseFormMenuItem(
        page,
        uiText(formMessages.addTool),
        uiText(formMessages.issuesToolsMenu),
        uiText(formMessages.createIssue),
      );
      const id = await createAutomation(page);
      expect(await readAutomation(id)).toMatchObject({
        name,
        status: "active",
        projectId: project.projectId,
        instructions: INSTRUCTIONS,
        triggerConfig: { mode: "manual" },
        toolConfig: { createIssue: { enabled: true } },
      });

      // One run, which files the issue the AI mock asks for.
      const runNow = formButton(page, uiText(detailMessages.runNow));
      await runNow.click();
      const run = await waitForAutomationRuns(id, 1);
      expect(run).toMatchObject({
        status: "succeeded",
        triggerSource: "manual",
        error: null,
        output: { createIssue: { createdCount: 1, issues: [{ title: `Filed by ${name}` }] } },
      });
      expect(await readIssueTitles(project.projectId)).toEqual([`Filed by ${name}`]);

      // The history says it finished, and what it made.
      await openAutomation(page, project.organizationSlug, id);
      const row = await openRunHistoryRow(page, {
        status: uiText(runStatusBadgeMessages.runStatusSucceeded),
        trigger: uiText(runHistoryMessages.triggerSourceManual),
      });
      await row.click();
      await page
        .locator("dd")
        .getByText(`Filed by ${name}`, { exact: true })
        .first()
        .waitFor({ state: "visible" });

      // Unsaved edits: Cancel starts nothing and keeps them.
      await openAutomation(page, project.organizationSlug, id);
      const askFirst = page.getByRole("alertdialog", {
        name: uiText(detailMessages.runUnsavedTitle),
      });
      const answer = (label: string) => askFirst.getByRole("button", { name: label, exact: true });
      await nameField(page).fill(`${name} discarded`);
      await runNow.click();
      await answer(uiText(detailMessages.runUnsavedCancel)).click();
      await askFirst.waitFor({ state: "hidden" });
      expect(await nameField(page).inputValue()).toBe(`${name} discarded`);
      expect(await readAutomationRuns(id)).toHaveLength(1);

      // Discard runs the automation as it was saved.
      await runNow.click();
      await answer(uiText(detailMessages.discardAndRun)).click();
      expect(await waitForAutomationRuns(id, 2)).toMatchObject({
        status: "succeeded",
        output: { createIssue: { issues: [{ title: `Filed by ${name}` }] } },
      });
      expect(await nameField(page).inputValue()).toBe(name);
      expect((await readAutomation(id)).name).toBe(name);

      // Save runs it with the edits.
      await nameField(page).fill(`${name} saved`);
      await runNow.click();
      await answer(uiText(detailMessages.saveAndRun)).click();
      expect(await waitForAutomationRuns(id, 3)).toMatchObject({
        status: "succeeded",
        output: { createIssue: { issues: [{ title: `Filed by ${name} saved` }] } },
      });
      expect((await readAutomation(id)).name).toBe(`${name} saved`);
      expect(await readIssueTitles(project.projectId)).toEqual([
        `Filed by ${name}`,
        `Filed by ${name}`,
        `Filed by ${name} saved`,
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.automation
  it(
    "translates each file uploaded to its project, except while it is paused",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Upload automation E2E");
      const otherProject = await provisionNativeProjectFixture(owner, "Other project E2E");
      const { secret } = await createApiKey(page, owner);
      const upload = async (projectId: string, name: string) => {
        const path = newPath(name);
        await uploadSourceFile(secret, projectId, path, source(name));
        await waitForUploadTriggers(projectId, path);
        return path;
      };

      await startNewAutomation(page, project, `Translate uploads ${randomUUID().slice(0, 8)}`);
      // This trigger adds the tools that create the job and have the agent translate it.
      await chooseFormMenuItem(
        page,
        uiText(triggerMessages.manual),
        uiText(triggerMessages.sourceUpload),
      );
      const id = await createAutomation(page);
      expect(await readAutomation(id)).toMatchObject({
        status: "active",
        triggerConfig: { mode: "source_upload" },
        toolConfig: {
          createNativeTmsJob: { enabled: true, useProjectTargetLocales: true },
          assignTranslateWithAgent: { enabled: true },
        },
      });

      // A file of another project starts nothing: the next upload's run is the first one.
      await upload(otherProject.projectId, "elsewhere");
      const first = newPath("first");
      await uploadFileInBrowser(page, project, {
        name: first,
        mimeType: "application/json",
        content: source("Welcome back"),
      });
      const run = await waitForAutomationRuns(id, 1);
      expect(run).toMatchObject({
        status: "succeeded",
        triggerSource: "source_upload",
        error: null,
        input: { projectId: project.projectId, sourcePath: first },
        output: { createNativeTmsJob: { targetLocales: ["fr-FR"] } },
      });

      // The run made one job, for that file, and the agent translated it.
      const { jobId } = run.output.createNativeTmsJob as { jobId: string };
      expect(await readJobs(project.projectId)).toMatchObject([
        {
          id: jobId,
          inputPayload: { sourceFileId: run.input.sourceFileId, targetLocales: ["fr-FR"] },
        },
      ]);
      expect(await readJobs(otherProject.projectId)).toEqual([]);
      expect(await waitForFileJob(jobId)).toMatchObject({ status: "succeeded" });

      // Paused, an upload starts nothing, also not once the automation is active again.
      await setAutomationActive(page, project.organizationSlug, id, false);
      await upload(project.projectId, "paused");
      await setAutomationActive(page, project.organizationSlug, id, true);
      const resumed = await upload(project.projectId, "resumed");
      expect(await waitForAutomationRuns(id, 2)).toMatchObject({
        status: "succeeded",
        input: { sourcePath: resumed },
      });
      expect(await readJobs(project.projectId)).toHaveLength(2);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.automation.failed
  it(
    "shows why a run failed, and ignores the uploads of another workspace",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      // Another workspace with a project and an automation of its own.
      const neighbour = await provisionWorkspaceIdentity();
      await loginAsIdentity(page, neighbour);
      const neighbourProject = await provisionNativeProjectFixture(neighbour, "Neighbour E2E");
      const neighbourKey = await createApiKey(page, neighbour);
      const neighbourAutomation = await seedUploadAutomation(neighbourProject, "Neighbour uploads");

      await page.context().clearCookies();
      const owner = await loginAsAdmin(page);
      // No target languages, so there is nothing to make a job for.
      const project = await provisionNativeProjectFixture(owner, "Failing automation E2E", {
        targetLocales: [],
      });
      const { secret } = await createApiKey(page, owner);
      const id = await seedUploadAutomation(project, "Uploads without languages");

      // The same path in both workspaces, the other workspace first.
      const path = newPath("shared");
      await uploadSourceFile(neighbourKey.secret, neighbourProject.projectId, path, source("Ours"));
      expect(await waitForAutomationRuns(neighbourAutomation, 1)).toMatchObject({
        status: "succeeded",
        input: { projectId: neighbourProject.projectId, sourcePath: path },
      });
      expect(await readAutomationRuns(id)).toEqual([]);

      await uploadSourceFile(secret, project.projectId, path, source("Yours"));
      // The app has no text for this reason: it shows the code.
      const reason = "translation_target_locales_missing";
      expect(await waitForAutomationRuns(id, 1)).toMatchObject({
        status: "failed",
        input: { projectId: project.projectId, sourcePath: path },
        error: { message: reason },
      });
      expect(await readJobs(project.projectId)).toEqual([]);
      expect(await readAutomationRuns(neighbourAutomation)).toHaveLength(1);

      await openAutomation(page, project.organizationSlug, id);
      const row = await openRunHistoryRow(page, {
        status: uiText(runStatusBadgeMessages.runStatusFailed),
        trigger: uiText(runHistoryMessages.triggerSourceSourceUpload),
      });
      await row.click();
      await page.locator("dd").getByText(reason, { exact: true }).waitFor({ state: "visible" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.automation.clash
  it(
    "refuses a save over another person's changes, and keeps both people's edits",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Shared automation E2E");
      const id = await seedUploadAutomation(project, "Shared automation");
      const teammate = await addTeammate(owner, project.organizationId, "admin", {
        firstName: "Tove",
        lastName: "Lindqvist",
      });

      // The teammate saves new instructions while the owner has a new name typed in.
      await openAutomation(page, project.organizationSlug, id);
      await nameField(page).fill("Named by the owner");
      const instructions = "Written by the teammate.";
      const { configVersion } = await readAutomation(id);
      const theirs = await requestAs(teammate, "PATCH", `/automations/${id}`, {
        instructions,
        expectedConfigVersion: configVersion,
      });
      expect(theirs.status).toBe(200);

      // The owner's save is refused, and the form takes up the teammate's version.
      const save = formButton(page, uiText(detailMessages.saveChanges));
      await save.click();
      const notice = page
        .locator('[data-slot="failure-notice"]')
        .filter({ hasText: uiText(detailMessages.updateConflictDescription) });
      await notice.waitFor({ state: "visible", timeout: 30_000 });
      await vi.waitFor(async () => {
        expect(await nameField(page).inputValue()).toBe("Shared automation");
      }, SAVED);
      // The instructions have no label.
      const theirText = page.getByPlaceholder(uiText(formMessages.instructionsPlaceholder));
      expect(await theirText.inputValue()).toBe(instructions);
      expect(await readAutomation(id)).toMatchObject({ name: "Shared automation", instructions });

      // Undo brings the owner's name back, to look at and save again.
      await notice.getByRole("button", { name: uiText(undoMessages.undo), exact: true }).click();
      expect(await nameField(page).inputValue()).toBe("Named by the owner");
      await save.click();
      await vi.waitFor(async () => {
        expect((await readAutomation(id)).name).toBe("Named by the owner");
      }, SAVED);

      // go-svc refuses a save from an old version too.
      const late = await requestAs(teammate, "PATCH", `/automations/${id}`, {
        instructions: "Too late.",
        expectedConfigVersion: configVersion,
      });
      expect(late.status).toBe(409);
      expect((await readAutomation(id)).instructions).toBe(instructions);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.automation.save
  it(
    "saves the filters of the list as a view, and opens it again after a reload",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const owner = await loginAsAdmin(page);
      const shop = await provisionNativeProjectFixture(owner, "Shop E2E");
      const manual = await provisionNativeProjectFixture(owner, "Manual E2E");
      await seedUploadAutomation(shop, "Shop uploads");
      const paused = [
        await seedUploadAutomation(shop, "Old shop uploads"),
        await seedUploadAutomation(manual, "Old manual uploads"),
      ];
      await db
        .update(schema.workspaceAutomations)
        .set({ status: "paused" })
        .where(inArray(schema.workspaceAutomations.id, paused));

      const openList = async (path: string) => {
        await page.goto(e2eUrl(organizationPath(shop.organizationSlug, path)), {
          waitUntil: "domcontentloaded",
          timeout: 60_000,
        });
        await page.getByTestId("page-automations").waitFor({ state: "visible", timeout: 60_000 });
      };
      const expectListed = (names: string[]) =>
        vi.waitFor(async () => {
          const rows = await page
            .getByTestId("page-automations")
            .getByRole("link", { name: /uploads/ })
            .allTextContents();
          expect(rows).toHaveLength(names.length);
          for (const name of names) {
            expect(rows).toContainEqual(expect.stringMatching(new RegExp(`^${name}`)));
          }
        }, SAVED);

      await openList("/automations");
      await expectListed(["Shop uploads", "Old shop uploads", "Old manual uploads"]);
      await toggleFilter(page, uiText(automationListMessages.columnProject), shop.projectName);
      await expectListed(["Shop uploads", "Old shop uploads"]);
      await page.getByRole("button", { name: /^Paused/ }).click();
      await expectListed(["Old shop uploads"]);

      await saveViewButton(page).click();
      const newView = viewForm(page);
      await newView.name.fill("Paused in the shop");
      await pickViewIcon(page, { icon: "warning", color: "Butter" });
      await newView.create.click();
      await savedView(page, "Paused in the shop", { open: true }).waitFor();

      await openList("/automations");
      await expectListed(["Shop uploads", "Old shop uploads", "Old manual uploads"]);
      await savedView(page, "Paused in the shop").click();
      await savedView(page, "Paused in the shop", { open: true }).waitFor();
      await expectListed(["Old shop uploads"]);

      // A project's own list has no project filter, so it leaves the view out.
      await openList(`/projects/${shop.projectId}/automations`);
      await expectListed(["Shop uploads", "Old shop uploads"]);
      await page
        .getByRole("button", { name: uiText(viewToolbarMessages.newView), exact: true })
        .waitFor();
      expect(await savedView(page, "Paused in the shop").count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.automation.roles
  it(
    "refuses a translator in the app and in both APIs",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Private automation E2E");
      const id = await seedUploadAutomation(project, "Managers only");
      const translator = await addTeammate(owner, project.organizationId, "translator", {
        firstName: "Tove",
        lastName: "Lindqvist",
      });
      const readAutomations = () =>
        db
          .select()
          .from(schema.workspaceAutomations)
          .where(eq(schema.workspaceAutomations.organizationId, project.organizationId));
      const before = await readAutomations();

      await switchTo(page, translator);
      await page.goto(e2eUrl(organizationPath(project.organizationSlug, `/automations/${id}`)), {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
      await page
        .getByText(uiText(detailMessages.loadFailedNotFound), { exact: true })
        .waitFor({ state: "visible", timeout: 30_000 });
      expect(await page.getByTestId("page-automation").count()).toBe(0);

      const requests = [
        { method: "GET", path: "/automations" },
        {
          method: "POST",
          path: "/automations",
          body: {
            name: "Made by a translator",
            instructions: INSTRUCTIONS,
            projectId: project.projectId,
            triggerConfig: { mode: "manual" },
            toolConfig: { createIssue: { enabled: true } },
          },
        },
        { method: "GET", path: `/automations/${id}` },
        { method: "GET", path: `/automations/${id}/runs` },
        { method: "POST", path: `/automations/${id}/runs`, body: {} },
      ] as const;
      for (const request of requests) {
        const body = "body" in request ? request.body : undefined;
        const label = `${request.method} ${request.path}`;
        // The app's own API, with the translator's session.
        const inApp = await page.request.fetch(
          e2eUrl(`/api/orgs/${project.organizationSlug}${request.path}`),
          { method: request.method, data: body },
        );
        expect(inApp.status(), `${label} in the app`).toBe(403);
        const inGoSvc = await requestAs(translator, request.method, request.path, body);
        expect(inGoSvc.status, `${label} in go-svc`).toBe(403);
      }

      expect(await readAutomations()).toEqual(before);
      expect(await readAutomationRuns(id)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
