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
 * Building a visual workflow on the canvas: from nothing, from a template and with the assistant, then
 * trying it out, publishing it, repairing a failed run and removing it. What each kind of step does is
 * in visual-workflow-steps.e2e.ts.
 */
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { askingTheAssistantMessages as assistantMessages } from "@/packages/automations/asking-the-assistant/asking-the-assistant.messages";
import { automationUndoMessages as undoMessages } from "@/packages/automations/editing-automations/automation-undo.messages";
import { automationsPageViewMessages as listMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automations-page-view.messages";
import { visualWorkflowEditorMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/visual-workflow-editor/visual-workflow-editor.messages";
import { changingStepSettingsMessages as messages } from "@/packages/workflows/changing-step-settings/changing-step-settings.messages";
import { testingStepsMessages } from "@/packages/workflows/testing-steps/testing-steps.messages";
import { addingStepsMessages } from "@/packages/workflows/adding-steps/adding-steps.messages";
import { arrangingStepsMessages } from "@/packages/workflows/arranging-steps/arranging-steps.messages";
import { checkingWorkflowsMessages } from "@/packages/workflows/checking-workflows/checking-workflows.messages";
import { editingWorkflowsMessages } from "@/packages/workflows/editing-workflows/editing-workflows.messages";
import { workflowEditorMessages } from "@/packages/workflows/editing-workflows/workflow-editor.messages";
import { settingUpStepsMessages } from "@/packages/workflows/setting-up-steps/setting-up-steps.messages";
import { pastSyncPickerMessages as pastMessages } from "@/packages/workflows/testing-steps/past-sync-picker.messages";
import { visualWorkflowsPageMessages as pageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/visual-workflows-page.messages";
import { unsavedChangesLeaveGuardMessages as leaveMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/unsaved-changes-leave-guard.messages";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { db, schema } from "@/lib/database/client";
import { assistantUndoStepsMessages } from "@/packages/automations/editing-automations/assistant-undo-steps.messages";
import { workflowTemplateCardsMessages } from "@/packages/automations/starting-automations/workflow-template-cards.messages";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openPage,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import { waitForDone } from "../helpers/done-mark";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { uploadFileInBrowser } from "../helpers/project-files";
import { createApiKey, uploadSourceFile, waitForStrings } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";
import {
  openWorkflowEditor,
  patchWorkflow,
  readStepRuns,
  readStepStatuses,
  readWebhookUrl,
  readWorkflow,
  readWorkflowRuns,
  recordStep,
  requestPublish,
  seedPublishedWorkflow,
  seedWorkflow,
  sendWebhook,
  statusSwitch,
  stepCard,
  waitForWorkflowRuns,
  workflowDefinition,
  workflowRequest,
  type WorkflowEdge,
  type WorkflowNode,
} from "../helpers/visual-workflow-fixture";
import { openWebhookInbox, readWebhooks } from "../helpers/webhook-fixture";
import {
  addStep,
  chooseSetting,
  connection,
  connectSteps,
  createWorkflowFrom,
  EMPTY_WORKFLOW,
  fillSetting,
  openNewAutomation,
  publishIssues,
  runStepRows,
  saveWorkflow,
  selectStep,
  showWholeWorkflow,
  stepPanel,
  workflowNameBox,
} from "../helpers/workflow-editor";

const TEST_TIMEOUT_MS = 240_000;
const SERVER_WORK = { timeout: 30_000 };
const POLL = { ...SERVER_WORK, interval: 500 };
const PROJECT_NAME = "Workflow editor E2E";
const WEBHOOK_TRIGGER: WorkflowNode = { id: "trigger", type: "trigger.webhook" };

async function provisionProject() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, PROJECT_NAME);
  return { page, owner, project };
}

async function readJobs(projectId: string) {
  return db
    .select({ id: schema.jobs.id })
    .from(schema.jobs)
    .where(eq(schema.jobs.projectId, projectId));
}

async function waitForNotice(page: Page, text: string) {
  await page.getByText(text, { exact: true }).waitFor({ state: "visible", ...SERVER_WORK });
}

/** The button above the canvas. A notice about the last change can offer a second one, after it. */
function undoButton(page: Page) {
  return page.getByRole("button", { name: uiText(undoMessages.undo), exact: true }).first();
}

function redoButton(page: Page) {
  return page.getByRole("button", { name: uiText(undoMessages.redo), exact: true }).first();
}

/** Where a step is on the canvas, whatever part of the canvas is shown. */
function stepPosition(page: Page, stepId: string) {
  return stepCard(page, stepId).evaluate((card) => (card as HTMLElement).style.transform);
}

describe("building a visual workflow", () => {
  useE2eBrowser();

  // @journey flow.build
  it(
    "builds a workflow on an empty canvas, publishes it and runs it",
    async () => {
      const { page, project } = await provisionProject();
      const inbox = await openWebhookInbox();
      await openNewAutomation(page, project.organizationSlug);
      const id = await createWorkflowFrom(page, EMPTY_WORKFLOW);
      await workflowNameBox(page).fill("Translate the banner");
      await selectStep(page, "trigger");
      await chooseSetting(
        page,
        messages.triggerType,
        uiText(addingStepsMessages.nodeWebhookTrigger),
      );

      // A step without its settings cannot be published, and the page names the step and the setting.
      await addStep(page, addingStepsMessages.nodeCreateTranslationJob, "trigger");
      const issues = publishIssues(page);
      const missing = uiText(checkingWorkflowsMessages.issueFieldRequired, {
        field: uiText(settingUpStepsMessages.localizationProjectId),
      });
      await issues.filter({ hasText: missing }).waitFor({ state: "visible" });
      expect(await issues.innerText()).toContain(
        uiText(addingStepsMessages.nodeCreateTranslationJob),
      );
      expect(await statusSwitch(page, "draft").isEnabled()).toBe(false);
      await chooseSetting(page, settingUpStepsMessages.localizationProjectId, project.projectName);
      await fillSetting(
        page,
        settingUpStepsMessages.createTranslationJobSourceText,
        "Welcome back",
      );
      await fillSetting(page, settingUpStepsMessages.createTranslationJobSourceLocale, "en-US");
      await fillSetting(page, settingUpStepsMessages.localizationTargetLocales, "fr-FR");
      await issues.waitFor({ state: "hidden" });

      // Neither can a step that nothing leads to.
      await addStep(page, addingStepsMessages.nodeHttp);
      await fillSetting(
        page,
        settingUpStepsMessages.httpUrl,
        `${inbox.url}?job={{ nodes.create_translation_job.jobId }}`,
      );
      await issues
        .filter({ hasText: uiText(checkingWorkflowsMessages.orphanNode) })
        .waitFor({ state: "visible" });
      expect(await issues.innerText()).toContain(uiText(addingStepsMessages.nodeHttp));
      expect(await statusSwitch(page, "draft").isEnabled()).toBe(false);
      await connectSteps(page, "create_translation_job", "http");
      await issues.waitFor({ state: "hidden" });

      await saveWorkflow(page);
      await waitForDone(page, doneMarkMessages.saved);
      const saved = await readWorkflow(id);
      expect(saved).toMatchObject({
        name: "Translate the banner",
        status: "draft",
        publishedDefinition: null,
        definition: {
          nodes: [
            { id: "trigger", type: "trigger.webhook" },
            {
              id: "create_translation_job",
              config: { projectId: project.projectId, sourceText: "Welcome back" },
            },
            { id: "http", type: "action.http" },
          ],
          edges: [
            { source: "trigger", target: "create_translation_job" },
            { source: "create_translation_job", target: "http" },
          ],
        },
      });

      await statusSwitch(page, "draft").click();
      await statusSwitch(page, "active").waitFor({ state: "visible", ...SERVER_WORK });
      const published = await readWorkflow(id);
      expect(published).toMatchObject({ status: "active" });
      expect(published.publishedDefinition).toMatchObject({
        nodes: (saved.definition as { nodes: unknown[] }).nodes,
      });

      const { status } = await sendWebhook(await readWebhookUrl(page, project, id), "{}");
      expect(status).toBe(202);
      const run = await waitForWorkflowRuns(id, 1);
      expect(run).toMatchObject({ status: "succeeded", mode: "live" });
      const [job] = await readJobs(project.projectId);
      expect((await readStepRuns(run.id)).create_translation_job).toMatchObject([
        { status: "succeeded", output: { jobId: job!.id, targetLocales: ["fr-FR"] } },
      ]);
      expect(await readWebhooks(inbox)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.build.template
  it(
    "starts from a template, changes a step, and cannot publish it before it is set up",
    async () => {
      const { page, project } = await provisionProject();
      await openNewAutomation(page, project.organizationSlug);
      const id = await createWorkflowFrom(
        page,
        workflowTemplateCardsMessages.workflowTemplateAiTranslateTitle,
      );
      const template = await readWorkflow(id);
      expect(template).toMatchObject({
        name: uiText(workflowTemplateCardsMessages.workflowTemplateAiTranslateTitle),
        status: "draft",
      });

      await showWholeWorkflow(page);
      await selectStep(page, "machine_translate");
      await fillSetting(page, settingUpStepsMessages.localizationTargetLocales, "fr-FR");
      await saveWorkflow(page);
      await waitForDone(page, doneMarkMessages.saved);
      const { definition } = await readWorkflow(id);
      const before = template.definition as { nodes: { id: string; config: object }[] };
      expect(definition).toMatchObject({
        nodes: before.nodes.map((node) =>
          node.id === "machine_translate"
            ? { ...node, config: { ...node.config, targetLocales: "fr-FR" } }
            : node,
        ),
      });

      // The template cannot know which Slack channel to write to.
      expect(await publishIssues(page).innerText()).toContain(
        uiText(addingStepsMessages.nodeNotifySlack),
      );
      expect(await statusSwitch(page, "draft").isEnabled()).toBe(false);
      const refused = await requestPublish(page, project, id);
      expect(refused).toMatchObject({ status: 400, body: { error: "invalid_graph" } });
      expect(JSON.stringify(refused.body)).toContain('"nodeId":"notify_slack"');
      expect((await readWorkflow(id)).status).toBe("draft");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.build.try
  it(
    "tries a workflow with test data, which changes nothing",
    async () => {
      const { page, project } = await provisionProject();
      const inbox = await openWebhookInbox();
      const id = await seedWorkflow(
        project,
        workflowDefinition(
          "Translate and tell",
          [
            WEBHOOK_TRIGGER,
            {
              id: "translate",
              type: "action.create_translation_job",
              config: {
                projectId: project.projectId,
                sourceKind: "string",
                sourceText: "Welcome back",
                sourceLocale: "en-US",
                targetLocales: "fr-FR",
              },
            },
            { id: "tell", type: "action.http", config: { method: "GET", url: `${inbox.url}` } },
            recordStep("record", { job: "{{ nodes.translate.jobId }}" }),
          ],
          [
            ["trigger", "translate"],
            ["translate", "tell"],
            ["tell", "record"],
          ],
        ),
      );
      await openWorkflowEditor(page, project.organizationSlug, id);
      const test = page.getByRole("button", {
        name: uiText(arrangingStepsMessages.testWorkflow),
        exact: true,
      });
      // It makes no values up, and says which step needs one.
      await test.click();
      await page.getByText(uiText(addingStepsMessages.nodeWebhookTrigger)).last().waitFor();
      await page
        .getByRole("button", {
          name: uiText(workflowEditorMessages.testRunMissingDataShow),
          exact: true,
        })
        .waitFor({ state: "visible" });
      expect(await readWorkflowRuns(id)).toEqual([]);

      for (const stepId of ["trigger", "translate", "tell"]) {
        await selectStep(page, stepId);
        const panel = stepPanel(page);
        await panel.getByRole("tab", { name: uiText(messages.testTab), exact: true }).click();
        await panel
          .getByRole("button", { name: uiText(testingStepsMessages.testDataFillExamples) })
          .click();
      }
      await test.click();
      const run = await waitForWorkflowRuns(id, 1);
      expect(run).toMatchObject({ status: "succeeded", mode: "mock" });
      const { translate, record } = await readStepRuns(run.id);
      const job = String((translate?.[0]?.output as { jobId?: string }).jobId);
      expect(record).toMatchObject([{ status: "succeeded", output: { job } }]);
      // Each step's card shows its result.
      for (const stepId of ["translate", "record"]) {
        await stepCard(page, stepId)
          .getByText(job)
          .waitFor({ state: "visible", ...SERVER_WORK });
      }
      expect(await readJobs(project.projectId)).toEqual([]);
      expect(await readWebhooks(inbox)).toEqual([]);
      expect(await readWorkflow(id)).toMatchObject({ status: "draft", publishedDefinition: null });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.build.past
  it(
    "tries a workflow with the files of a past sync or upload, and still changes nothing",
    async () => {
      const { page, owner, project } = await provisionProject();
      const id = await seedWorkflow(
        project,
        workflowDefinition(
          "Translate app files",
          [
            {
              id: "trigger",
              type: "trigger.source_upload",
              config: {
                projectId: project.projectId,
                startRun: "batch",
                pathSyntax: "glob",
                pathPatterns: ["app/**/*.json"],
              },
            },
            {
              id: "translate",
              type: "action.create_translation_job",
              config: {
                projectId: project.projectId,
                sourceKind: "string",
                sourceText: "Welcome back",
                sourceLocale: "en-US",
                targetLocales: "fr-FR",
              },
            },
            recordStep("record", {
              files: "{{ trigger.files }}",
              job: "{{ nodes.translate.jobId }}",
            }),
          ],
          [
            ["trigger", "translate"],
            ["translate", "record"],
          ],
        ),
      );
      await openWorkflowEditor(page, project.organizationSlug, id);
      const panel = stepPanel(page);
      const openPastSyncs = async () => {
        await selectStep(page, "trigger");
        await panel.getByRole("tab", { name: uiText(messages.testTab), exact: true }).click();
        await panel.getByRole("button", { name: uiText(pastMessages.open), exact: true }).click();
      };
      await openPastSyncs();
      await panel.getByText(uiText(pastMessages.empty)).waitFor({ state: "visible" });

      // One sync of three files, then one file that a person uploads on the Files page.
      const { secret } = await createApiKey(page, owner);
      const sync = `sync-${randomUUID()}`;
      for (const path of ["app/cart.json", "app/menu.json", "site/home.json"]) {
        const content = JSON.stringify({ title: path });
        await uploadSourceFile(secret, project.projectId, path, content, path, "main", sync);
        await waitForStrings(secret, project.projectId, path, 1);
      }
      await uploadFileInBrowser(page, project, {
        name: "about.json",
        mimeType: "application/json",
        content: JSON.stringify({ title: "About us" }),
      });

      await openWorkflowEditor(page, project.organizationSlug, id);
      await openPastSyncs();
      const choice = (count: number) =>
        panel.getByRole("button", { name: `, ${uiText(pastMessages.fileCount, { count })}, ` });
      // The trigger does not start for the file on the Files page.
      await choice(1).waitFor({ state: "visible", ...SERVER_WORK });
      expect(await choice(1).textContent()).toContain(uiText(pastMessages.sourceFilesPage));
      await choice(1).click();
      await panel.getByText(uiText(pastMessages.noFilesLeft)).waitFor({ state: "visible" });
      await panel.getByRole("button", { name: uiText(pastMessages.open), exact: true }).click();
      await choice(3).click(SERVER_WORK);
      // Without the file that the trigger's paths leave out.
      await panel
        .getByText(uiText(pastMessages.loaded, { count: 2 }))
        .waitFor({ state: "visible", ...SERVER_WORK });

      await selectStep(page, "translate");
      await panel.getByRole("tab", { name: uiText(messages.testTab), exact: true }).click();
      await panel
        .getByRole("button", { name: uiText(testingStepsMessages.testDataFillExamples) })
        .click();
      await page
        .getByRole("button", { name: uiText(arrangingStepsMessages.testWorkflow), exact: true })
        .click();
      const run = await waitForWorkflowRuns(id, 1);
      expect(run).toMatchObject({ status: "succeeded", mode: "mock" });
      const { translate, record } = await readStepRuns(run.id);
      const job = String((translate?.[0]?.output as { jobId?: string }).jobId);
      expect(record).toMatchObject([{ status: "succeeded", output: { job } }]);
      expect(JSON.parse(String(record?.[0]?.output.files))).toMatchObject([
        { path: "app/cart.json" },
        { path: "app/menu.json" },
      ]);
      expect(await readJobs(project.projectId)).toEqual([]);
      expect(await readWorkflow(id)).toMatchObject({ status: "draft", publishedDefinition: null });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.build.undo
  it(
    "undoes and redoes changes, and asks before someone leaves without saving them",
    async () => {
      const { page, project } = await provisionProject();
      const id = await seedWorkflow(
        project,
        workflowDefinition(
          "Three steps",
          [WEBHOOK_TRIGGER, recordStep("first", { a: "1" }), recordStep("second", { b: "2" })],
          [
            ["trigger", "first"],
            ["first", "second"],
          ],
        ),
      );
      const { revision } = await readWorkflow(id);
      await openWorkflowEditor(page, project.organizationSlug, id);
      const start = await stepPosition(page, "second");

      await addStep(page, addingStepsMessages.nodeFail, "second");
      await connection(page, "second", "fail").waitFor({ state: "attached" });
      const card = (await stepCard(page, "second").boundingBox())!;
      const grip = { x: card.x + card.width / 4, y: card.y + 12 };
      await page.mouse.move(grip.x, grip.y);
      await page.mouse.down();
      await page.mouse.move(grip.x, grip.y + 150, { steps: 10 });
      await page.mouse.up();
      const moved = await stepPosition(page, "second");
      expect(moved).not.toBe(start);
      // The canvas library names a connection this way.
      await page.getByRole("group", { name: "Edge from first to second" }).click({ force: true });
      await page
        .getByRole("button", { name: uiText(arrangingStepsMessages.removeWire), exact: true })
        .click();
      const wire = connection(page, "first", "second");
      await wire.waitFor({ state: "detached" });

      await undoButton(page).click();
      await wire.waitFor({ state: "attached" });
      expect(await stepPosition(page, "second")).toBe(moved);
      await undoButton(page).click();
      await vi.waitFor(async () => expect(await stepPosition(page, "second")).toBe(start));
      await undoButton(page).click();
      await stepCard(page, "fail").waitFor({ state: "detached" });
      expect(await undoButton(page).isEnabled()).toBe(false);

      await redoButton(page).click();
      await connection(page, "second", "fail").waitFor({ state: "attached" });
      await redoButton(page).click();
      await vi.waitFor(async () => expect(await stepPosition(page, "second")).toBe(moved));
      await redoButton(page).click();
      await wire.waitFor({ state: "detached" });

      const editorUrl = page.url();
      const automations = page.getByRole("link", {
        name: uiText(listMessages.pageTitle),
        exact: true,
      });
      const question = page.getByRole("alertdialog", { name: uiText(leaveMessages.title) });
      await automations.first().click();
      await question.getByRole("button", { name: uiText(leaveMessages.keepEditing) }).click();
      await question.waitFor({ state: "hidden" });
      expect(page.url()).toBe(editorUrl);
      await automations.first().click();
      await question.getByRole("button", { name: uiText(leaveMessages.leave) }).click();
      await page.getByTestId("page-automations").waitFor({ state: "visible", ...SERVER_WORK });
      expect((await readWorkflow(id)).revision).toBe(revision);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.build.assistant
  // @journey flow.build.undo.assistant
  it(
    "sets up a workflow with the assistant and takes that back",
    async () => {
      const { page, project } = await provisionProject();
      await openNewAutomation(page, project.organizationSlug);
      const id = await createWorkflowFrom(page, EMPTY_WORKFLOW);
      await page
        .getByRole("button", { name: uiText(assistantMessages.openButton), exact: true })
        .click();
      // The AI mock makes these changes.
      const operations = [
        { op: "rename_workflow", name: "Tell the shop" },
        {
          op: "add_node",
          id: "tell_shop",
          type: "action.http",
          after: { nodeId: "trigger", handle: "success" },
          config: { method: "GET", url: "https://shop.example.com/ready" },
        },
      ];
      await page
        .getByRole("textbox", { name: uiText(assistantMessages.composerLabel), exact: true })
        .fill(`Tell our shop. MOCK_AI_EDIT_WORKFLOW ${JSON.stringify(operations)}`, SERVER_WORK);
      await page
        .getByRole("button", { name: uiText(assistantMessages.composerSend), exact: true })
        .click();
      await connection(page, "trigger", "tell_shop").waitFor({ state: "attached", ...SERVER_WORK });
      expect(await workflowNameBox(page).inputValue()).toBe("Tell the shop");
      // It counts the name, the step and its connection, and leaves saving to the person.
      await page
        .getByText(uiText(assistantMessages.toolUpdatedWorkflowCount, { count: 3 }))
        .first()
        .waitFor({ state: "visible", ...SERVER_WORK });
      const untouched = await readWorkflow(id);
      expect((untouched.definition as { nodes: unknown[] }).nodes).toHaveLength(1);

      await undoButton(page).click();
      await page
        .getByRole("alertdialog", { name: uiText(assistantUndoStepsMessages.undoTitle) })
        .getByRole("button", { name: uiText(assistantUndoStepsMessages.undoConfirm), exact: true })
        .click();
      await stepCard(page, "tell_shop").waitFor({ state: "detached" });
      expect(await workflowNameBox(page).inputValue()).toBe(untouched.name);

      await redoButton(page).click();
      await stepCard(page, "tell_shop").waitFor({ state: "visible" });
      await saveWorkflow(page);
      await waitForDone(page, doneMarkMessages.saved);
      expect(await readWorkflow(id)).toMatchObject({
        name: "Tell the shop",
        definition: {
          nodes: [
            { id: "trigger" },
            { id: "tell_shop", config: { url: "https://shop.example.com/ready" } },
          ],
        },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.history
  it(
    "finds a failed run in the history and runs what was left of it",
    async () => {
      const { page, project } = await provisionProject();
      const store = await openWebhookInbox();
      // Down for the three times the step tries.
      const shop = await openWebhookInbox([{ status: 500 }, { status: 500 }, { status: 500 }]);
      const id = await seedPublishedWorkflow(
        page,
        project,
        workflowDefinition(
          "Export and deliver",
          [
            WEBHOOK_TRIGGER,
            { id: "export", type: "action.http", config: { method: "GET", url: `${store.url}` } },
            { id: "deliver", type: "action.http", config: { method: "GET", url: `${shop.url}` } },
            recordStep("after", { outcome: "delivered" }),
          ],
          [
            ["trigger", "export"],
            ["export", "deliver"],
            ["deliver", "after"],
          ],
        ),
      );
      const url = await readWebhookUrl(page, project, id);
      await sendWebhook(url, "{}");
      const failed = await waitForWorkflowRuns(id, 1);
      expect(failed).toMatchObject({ status: "failed", error: { failedNodeId: "deliver" } });

      await openWorkflowEditor(page, project.organizationSlug, id);
      await page.getByRole("tab", { name: uiText(editingWorkflowsMessages.executionsTab) }).click();
      // Statuses and trigger names have no messages, and the retry's are not exported.
      await page
        .getByRole("button")
        .filter({ hasText: "webhook" })
        .filter({ hasText: "failed" })
        .click();
      const row = (step: string, status: string) => runStepRows(page, step, status);
      await row("export", "succeeded").waitFor({ state: "visible", ...SERVER_WORK });
      expect(await row("deliver", "failed").count()).toBe(3);
      await page.getByRole("button", { name: "Retry remaining actions", exact: true }).click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Retry with possible duplicates", exact: true })
        .click();
      await vi.waitFor(async () => {
        expect(await readWorkflowRuns(id)).toMatchObject([
          { id: failed.id, status: "succeeded", error: null },
        ]);
      }, POLL);
      expect(await readStepStatuses(failed.id)).toMatchObject({
        deliver: "succeeded",
        after: "succeeded",
      });
      await row("after", "succeeded").waitFor({ state: "visible", ...SERVER_WORK });
      expect(await readWebhooks(store)).toHaveLength(1);
      expect(await readWebhooks(shop)).toHaveLength(4);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.build.manage
  it(
    "keeps what someone else saved, and renames, turns off and deletes a workflow",
    async () => {
      const { page, project } = await provisionProject();
      const id = await seedPublishedWorkflow(
        page,
        project,
        workflowDefinition(
          "Weekly export",
          [WEBHOOK_TRIGGER, recordStep("record", { version: "published" })],
          [["trigger", "record"]],
        ),
      );
      const url = await readWebhookUrl(page, project, id);

      // A change nobody published does not reach the version that runs.
      await patchWorkflow(page, project, id, {
        definition: workflowDefinition(
          "Weekly export",
          [WEBHOOK_TRIGGER, recordStep("record", { version: "draft" })],
          [["trigger", "record"]],
        ),
      });
      await sendWebhook(url, "{}");
      const run = await waitForWorkflowRuns(id, 1);
      expect((await readStepRuns(run.id)).record).toMatchObject([
        { output: { version: "published" } },
      ]);

      // Two people have it open. The second save is refused, not laid over the first.
      const colleague = await page.context().newPage();
      await openWorkflowEditor(page, project.organizationSlug, id);
      await openWorkflowEditor(colleague, project.organizationSlug, id);
      await workflowNameBox(colleague).fill("Daily export");
      await saveWorkflow(colleague);
      await waitForDone(colleague, doneMarkMessages.saved);
      await workflowNameBox(page).fill("Hourly export");
      await saveWorkflow(page);
      await waitForNotice(page, uiText(visualWorkflowEditorMessages.saveFailed));
      expect((await readWorkflow(id)).name).toBe("Daily export");

      await statusSwitch(colleague, "active").click();
      await statusSwitch(colleague, "paused").waitFor({ state: "visible", ...SERVER_WORK });
      expect((await readWorkflow(id)).status).toBe("paused");
      const paused = await sendWebhook(url, "{}");
      expect(paused.runId).toBeUndefined();

      await colleague
        .getByRole("button", { name: uiText(editingWorkflowsMessages.deleteWorkflow), exact: true })
        .click();
      await colleague
        .getByRole("alertdialog")
        .getByRole("button", { name: uiText(pageMessages.deleteConfirm), exact: true })
        .click();
      await waitForNotice(colleague, uiText(pageMessages.deleteSuccess));
      await openPage(
        colleague,
        organizationPath(project.organizationSlug, "/automations"),
        "page-automations",
      );
      await expect.poll(() => colleague.getByText("Daily export").count(), POLL).toBe(0);
      expect((await workflowRequest(page, project, "GET", id)).status).toBe(404);
      const deleted = await sendWebhook(url, "{}");
      expect(deleted.runId).toBeUndefined();
      expect(await readWorkflowRuns(id)).toHaveLength(1);
      await colleague.close();
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.build.refused
  it(
    "refuses to publish a loop or a step nothing leads to, and keeps translators out",
    async () => {
      const { page, owner, project } = await provisionProject();
      const steps = [
        WEBHOOK_TRIGGER,
        recordStep("first", { outcome: "1" }),
        recordStep("second", { outcome: "2" }),
      ];
      const publish = async (name: string, edges: WorkflowEdge[]) => {
        const id = await seedWorkflow(project, workflowDefinition(name, steps, edges));
        const { status, body } = await requestPublish(page, project, id);
        expect((await readWorkflow(id)).publishedDefinition).toBeNull();
        return { id, status, answer: JSON.stringify(body) };
      };
      const loop = await publish("Goes round", [
        ["trigger", "first"],
        ["first", "second"],
        ["second", "first"],
      ]);
      expect(loop.status).toBe(400);
      expect(loop.answer).toContain("cycle");
      const loose = await publish("Leaves one out", [["trigger", "first"]]);
      expect(loose.status).toBe(400);
      expect(loose.answer).toContain('"nodeId":"second"');

      const translator = await provisionWorkspaceMember(owner, "translator");
      await page.context().clearCookies();
      await loginAsIdentity(page, translator);
      const answers = [
        await workflowRequest(page, project, "GET", loose.id),
        await workflowRequest(page, project, "PATCH", loose.id, { name: "Mine now" }),
        await requestPublish(page, project, loose.id),
      ];
      expect(answers.map(({ status }) => status)).toEqual([403, 403, 403]);
      const response = await page.goto(
        e2eUrl(
          organizationPath(project.organizationSlug, `/automations/visual-workflows/${loose.id}`),
        ),
      );
      expect(response?.status()).toBe(404);
      expect((await readWorkflow(loose.id)).name).toBe("Leaves one out");
    },
    TEST_TIMEOUT_MS,
  );
});
