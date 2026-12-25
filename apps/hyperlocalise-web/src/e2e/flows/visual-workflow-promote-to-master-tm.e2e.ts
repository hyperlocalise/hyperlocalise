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
import { and, desc, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { stepSummaryMessages as summaryMessages } from "@/packages/workflows/arranging-steps/step-summary.messages";
import { changingStepSettingsMessages } from "@/packages/workflows/changing-step-settings/changing-step-settings.messages";
import { testingStepsMessages } from "@/packages/workflows/testing-steps/testing-steps.messages";
import { addingStepsMessages } from "@/packages/workflows/adding-steps/adding-steps.messages";
import { arrangingStepsMessages } from "@/packages/workflows/arranging-steps/arranging-steps.messages";
import { checkingWorkflowsMessages } from "@/packages/workflows/checking-workflows/checking-workflows.messages";
import { editingWorkflowsMessages } from "@/packages/workflows/editing-workflows/editing-workflows.messages";
import { workflowEditorMessages } from "@/packages/workflows/editing-workflows/workflow-editor.messages";
import { settingUpStepsMessages } from "@/packages/workflows/setting-up-steps/setting-up-steps.messages";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { seedSourceFile, seedTranslations } from "../helpers/content-editor-fixture";
import { waitForDone } from "../helpers/done-mark";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  archiveMemory,
  attachMemoryWithRole,
  readMemoryUnits,
  SAVED,
  seedRoleMemory,
} from "../helpers/memory-role-fixture";
import { languageNameText, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
/** A test run runs inline in the app; the editor polls it. */
const RUN_FINISHED = { timeout: 60_000, interval: 500 };
const TERMINAL_RUN_STATUSES = ["succeeded", "failed", "cancelled", "skipped", "needs_attention"];

/** The node id the editor gives the first Promote to Master TM step it adds. */
const PROMOTE_NODE_ID = "promote_to_master_tm";

type Definition = Record<string, unknown>;

function triggerOnly(): Definition {
  return {
    schemaVersion: 3,
    name: "Promote E2E",
    nodes: [{ id: "trigger", type: "trigger.manual", config: { kind: "trigger.manual" } }],
    edges: [],
    editor: { positions: { trigger: { x: 0, y: 0 } } },
  };
}

/**
 * Promotes, then branches on `reason`. A null reason renders as nothing, so both sides of the
 * comparison carry a prefix: `r: == r:no_master_tm` is a real comparison that is false.
 */
function branchingDefinition(projectId: string, targetLocale = ""): Definition {
  const execution = (id: string, source: string, target: string, sourcePortId = "success") => ({
    id,
    kind: "execution",
    source,
    target,
    sourcePortId,
    targetPortId: "input",
  });
  return {
    schemaVersion: 3,
    name: "Promote and branch E2E",
    nodes: [
      { id: "trigger", type: "trigger.manual", config: { kind: "trigger.manual" } },
      {
        id: "promote",
        type: "action.promote_to_master_tm",
        config: { kind: "action.promote_to_master_tm", projectId, targetLocale, onError: "stop" },
      },
      {
        id: "branch",
        type: "logic.if",
        config: { kind: "logic.if", condition: "r:{{ nodes.promote.reason }} == r:no_master_tm" },
      },
      {
        id: "no_master",
        type: "logic.set",
        config: { kind: "logic.set", assignments: [{ key: "outcome", value: "no_master" }] },
      },
      {
        id: "other",
        type: "logic.set",
        config: { kind: "logic.set", assignments: [{ key: "outcome", value: "other" }] },
      },
    ],
    edges: [
      execution("e1", "trigger", "promote"),
      execution("e2", "promote", "branch"),
      execution("e3", "branch", "no_master", "true"),
      execution("e4", "branch", "other", "false"),
    ],
    editor: {
      positions: {
        trigger: { x: 0, y: 0 },
        promote: { x: 320, y: 0 },
        branch: { x: 640, y: 0 },
        no_master: { x: 960, y: -120 },
        other: { x: 960, y: 120 },
      },
    },
  };
}

async function seedWorkflow(project: NativeProjectFixture, definition: Definition) {
  const [workflow] = await db
    .insert(schema.visualWorkflows)
    .values({
      organizationId: project.organizationId,
      authorUserId: project.userId,
      name: `Promote E2E ${Date.now()}`,
      definition,
    })
    .returning({ id: schema.visualWorkflows.id });
  return workflow!.id;
}

async function setDefinition(workflowId: string, definition: Definition) {
  await db
    .update(schema.visualWorkflows)
    .set({ definition })
    .where(eq(schema.visualWorkflows.id, workflowId));
}

async function readDefinitionNode(workflowId: string, nodeId: string) {
  const [row] = await db
    .select({ definition: schema.visualWorkflows.definition })
    .from(schema.visualWorkflows)
    .where(eq(schema.visualWorkflows.id, workflowId));
  const nodes = (row?.definition as { nodes?: { id: string; config: Record<string, unknown> }[] })
    .nodes;
  return nodes?.find((node) => node.id === nodeId)?.config;
}

/** Opens the workflow's editor and waits until its page and Test button are there. */
async function openEditor(page: Page, organizationSlug: string, workflowId: string) {
  await openPage(
    page,
    organizationPath(organizationSlug, `/automations/visual-workflows/${workflowId}`),
    "page-visual-workflow-editor",
  );
  await testWorkflowButton(page).waitFor({ state: "visible", timeout: 30_000 });
  // A click before the page hydrates does nothing.
  await waitForSettledPage(page);
}

function testWorkflowButton(page: Page) {
  return page.getByRole("button", {
    name: uiText(arrangingStepsMessages.testWorkflow),
    exact: true,
  });
}

/**
 * A step's card on the canvas. Cards have no accessible name, so this is the canvas library's
 * own node element, by node id.
 */
function nodeCard(page: Page, nodeId: string) {
  return page.locator(`.react-flow__node[data-id="${nodeId}"]`);
}

async function save(page: Page) {
  await page
    .getByRole("button", { name: uiText(editingWorkflowsMessages.save), exact: true })
    .click();
  await waitForDone(page, doneMarkMessages.saved);
}

async function latestRunId(workflowId: string) {
  const [run] = await db
    .select({ id: schema.visualWorkflowRuns.id })
    .from(schema.visualWorkflowRuns)
    .where(eq(schema.visualWorkflowRuns.visualWorkflowId, workflowId))
    .orderBy(desc(schema.visualWorkflowRuns.createdAt))
    .limit(1);
  return run?.id ?? null;
}

/**
 * Starts a test run from the editor, every step for real unless `mocked`, and waits for it to
 * finish. Returns the run with its steps' statuses and outputs, by node id.
 */
async function runTest(page: Page, workflowId: string, { mocked = false } = {}) {
  const before = await latestRunId(workflowId);
  if (!mocked) {
    await page
      .getByRole("button", { name: uiText(workflowEditorMessages.testSettings), exact: true })
      .click();
    const runForReal = page.getByRole("button", {
      name: uiText(workflowEditorMessages.testSettingsRunEverythingForReal),
      exact: true,
    });
    // Disabled when every step already runs for real.
    if (await runForReal.isEnabled()) {
      await runForReal.click();
    }
    await page.keyboard.press("Escape");
  }
  await testWorkflowButton(page).click();
  if (!mocked) {
    const confirm = page.getByRole("alertdialog");
    await confirm
      .getByRole("button", {
        name: uiText(checkingWorkflowsMessages.confirmRealTestRun),
        exact: true,
      })
      .click({ timeout: 15_000 });
  }
  const runId = await vi.waitFor(async () => {
    const id = await latestRunId(workflowId);
    expect(id).not.toBe(before);
    return id!;
  }, RUN_FINISHED);
  const run = await vi.waitFor(async () => {
    const [row] = await db
      .select({ status: schema.visualWorkflowRuns.status, mode: schema.visualWorkflowRuns.mode })
      .from(schema.visualWorkflowRuns)
      .where(eq(schema.visualWorkflowRuns.id, runId));
    expect(TERMINAL_RUN_STATUSES).toContain(row?.status);
    return row!;
  }, RUN_FINISHED);
  const nodeRuns = await db
    .select({
      nodeId: schema.visualWorkflowNodeRuns.nodeId,
      status: schema.visualWorkflowNodeRuns.status,
      output: schema.visualWorkflowNodeRuns.outputSnapshot,
    })
    .from(schema.visualWorkflowNodeRuns)
    .where(eq(schema.visualWorkflowNodeRuns.runId, runId));
  const nodes = Object.fromEntries(
    nodeRuns.map((node) => [
      node.nodeId,
      { status: node.status, output: (node.output ?? {}) as Record<string, unknown> },
    ]),
  );
  return { id: runId, ...run, nodes };
}

/** A project from English to French and German with approved strings in both languages. */
async function seedProject(owner: Awaited<ReturnType<typeof loginAsAdmin>>) {
  const project = await provisionNativeProjectFixture(owner, "Promote workflow E2E", {
    targetLocales: ["fr-FR", "de-DE"],
  });
  await seedSourceFile(project, "locales/promote.json", [
    { key: "pay", sourceText: "Pay now", text: "Payer", status: "approved" },
    { key: "total", sourceText: "Order total", text: "Total", status: "approved" },
    { key: "later", sourceText: "Later string" },
  ]);
  await seedTranslations(project, "de-DE", {
    pay: { text: "Jetzt zahlen", status: "approved" },
    total: { text: "Summe", status: "approved" },
  });
  return project;
}

const ALL_PROMOTED = [
  "en-US>de-DE: Order total → Summe",
  "en-US>de-DE: Pay now → Jetzt zahlen",
  "en-US>fr-FR: Order total → Total",
  "en-US>fr-FR: Pay now → Payer",
];

describe("the Promote to Master TM workflow step", () => {
  useE2eBrowser();

  // @journey flow.master
  it(
    "is added from the node picker, keeps its settings, and promotes every language or one",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await seedProject(owner);
      const stamp = Date.now();
      const master = await seedRoleMemory(project.organizationId, { name: `WF master ${stamp}` });
      const working = await seedRoleMemory(project.organizationId, { name: `WF working ${stamp}` });
      // Promotion by hand only, so the workflow is the only writer.
      await attachMemoryWithRole(project, master.id, "master", { autoPromote: false });
      await attachMemoryWithRole(project, working.id, "working", { priority: 1 });
      const workflowId = await seedWorkflow(project, triggerOnly());

      // Add the step after the trigger. Picking it connects and selects it.
      await openEditor(page, project.organizationSlug, workflowId);
      await nodeCard(page, "trigger")
        .getByRole("button", { name: uiText(arrangingStepsMessages.addNode), exact: true })
        .click();
      await page
        .getByRole("button", { name: uiText(addingStepsMessages.nodePromoteToMasterTm) })
        .click();
      const promoteCard = nodeCard(page, PROMOTE_NODE_ID);
      await promoteCard.waitFor({ state: "visible" });
      await page
        .getByTestId(`visual-workflow-edge-trigger-${PROMOTE_NODE_ID}-success`)
        .waitFor({ state: "attached" });

      // Choose the project and leave the language empty: every language.
      await page
        .getByRole("combobox", {
          name: uiText(settingUpStepsMessages.localizationProjectId),
          exact: true,
        })
        .click();
      await page.getByRole("option", { name: project.projectName, exact: true }).click();
      await promoteCard
        .getByText(uiText(summaryMessages.allLanguages), { exact: true })
        .waitFor({ state: "visible" });
      await save(page);
      await vi.waitFor(async () => {
        expect(await readDefinitionNode(workflowId, PROMOTE_NODE_ID)).toMatchObject({
          kind: "action.promote_to_master_tm",
          projectId: project.projectId,
          targetLocale: "",
        });
      }, SAVED);

      // The settings stay after a reload.
      await openEditor(page, project.organizationSlug, workflowId);
      await nodeCard(page, PROMOTE_NODE_ID)
        .getByText(uiText(summaryMessages.allLanguages), { exact: true })
        .click();
      await page
        .getByRole("combobox", {
          name: uiText(settingUpStepsMessages.localizationProjectId),
          exact: true,
        })
        .getByText(project.projectName, { exact: true })
        .waitFor({ state: "visible" });

      // A run promotes every approved string in both languages, and only into the Master TM.
      let run = await runTest(page, workflowId);
      expect(run.status).toBe("succeeded");
      expect(run.nodes[PROMOTE_NODE_ID]?.output).toMatchObject({
        promoted: true,
        reason: null,
        translations: 4,
        units: 4,
        memoryIds: [master.id],
      });
      expect(await readMemoryUnits(master.id)).toEqual(ALL_PROMOTED);
      expect(await readMemoryUnits(working.id)).toEqual([]);

      // French only: new approved strings in both languages, and only the French one goes.
      await db
        .update(schema.projectTranslations)
        .set({ text: "Payer maintenant", updatedAt: new Date() })
        .where(
          and(
            eq(schema.projectTranslations.projectId, project.projectId),
            eq(schema.projectTranslations.text, "Payer"),
          ),
        );
      await seedTranslations(project, "fr-FR", {
        later: { text: "Plus tard", status: "approved" },
      });
      await seedTranslations(project, "de-DE", { later: { text: "Später", status: "approved" } });
      await page
        .getByRole("textbox", { name: uiText(settingUpStepsMessages.promoteTargetLocale) })
        .fill("fr-FR");
      await nodeCard(page, PROMOTE_NODE_ID)
        .getByText(languageNameText("fr-FR"), { exact: true })
        .waitFor({ state: "visible" });
      await save(page);
      run = await runTest(page, workflowId);
      expect(run.status).toBe("succeeded");
      expect(run.nodes[PROMOTE_NODE_ID]?.output).toMatchObject({
        promoted: true,
        translations: 3,
        memoryIds: [master.id],
      });
      expect(await readMemoryUnits(master.id)).toEqual([
        "en-US>de-DE: Order total → Summe",
        "en-US>de-DE: Pay now → Jetzt zahlen",
        "en-US>fr-FR: Later string → Plus tard",
        "en-US>fr-FR: Order total → Total",
        "en-US>fr-FR: Pay now → Payer maintenant",
      ]);
      expect(await readMemoryUnits(working.id)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.master
  it(
    "says why it promoted nothing, branches on that, repeats safely, and skips archived memories",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const owner = await loginAsAdmin(page);
      const project = await seedProject(owner);
      const stamp = Date.now();
      const working = await seedRoleMemory(project.organizationId, { name: `WF working ${stamp}` });
      await attachMemoryWithRole(project, working.id, "working");
      const workflowId = await seedWorkflow(project, branchingDefinition(project.projectId));

      // No Master TM: the run succeeds, says so, takes the true branch and writes nothing.
      await openEditor(page, project.organizationSlug, workflowId);
      let run = await runTest(page, workflowId);
      expect(run.status).toBe("succeeded");
      expect(run.nodes.promote?.output).toMatchObject({
        promoted: false,
        reason: "no_master_tm",
        units: 0,
      });
      expect(run.nodes.no_master?.status).toBe("succeeded");
      expect(run.nodes.other?.status).toBe("skipped");
      expect(await readMemoryUnits(working.id)).toEqual([]);
      // The run history shows the branch taken.
      await page.getByRole("tab", { name: uiText(editingWorkflowsMessages.executionsTab) }).click();
      // A step's row starts with its ID; other rows hold it in their output ("no_master_tm").
      const step = (id: string) =>
        page
          .getByRole("table")
          .getByRole("row")
          .filter({ has: page.getByRole("cell", { name: new RegExp(`^${id}\\b`) }) });
      await step("no_master")
        .filter({ hasText: "succeeded" })
        .waitFor({ state: "visible", timeout: 30_000 });
      await step("other").filter({ hasText: "skipped" }).waitFor({ state: "visible" });

      // A Master TM but nothing approved: a different reason, so the false branch.
      const emptyProject = await provisionNativeProjectFixture(owner, "Nothing approved");
      const emptyMaster = await seedRoleMemory(project.organizationId, { name: `Empty ${stamp}` });
      await attachMemoryWithRole(emptyProject, emptyMaster.id, "master");
      await setDefinition(workflowId, branchingDefinition(emptyProject.projectId));
      await openEditor(page, project.organizationSlug, workflowId);
      run = await runTest(page, workflowId);
      expect(run.nodes.promote?.output).toMatchObject({
        promoted: false,
        reason: "no_approved_translations",
      });
      expect(run.nodes.no_master?.status).toBe("skipped");
      expect(run.nodes.other?.status).toBe("succeeded");
      expect(await readMemoryUnits(emptyMaster.id)).toEqual([]);

      // Two Master TMs, one archived: only the active one is written, and a second run writes
      // no duplicate units.
      const master = await seedRoleMemory(project.organizationId, { name: `Active ${stamp}` });
      const archived = await seedRoleMemory(project.organizationId, { name: `Archived ${stamp}` });
      await attachMemoryWithRole(project, master.id, "master", { priority: 1 });
      await attachMemoryWithRole(project, archived.id, "master", { priority: 2 });
      await archiveMemory(archived.id);
      await setDefinition(workflowId, branchingDefinition(project.projectId));
      await openEditor(page, project.organizationSlug, workflowId);
      for (let attempt = 0; attempt < 2; attempt += 1) {
        run = await runTest(page, workflowId);
        expect(run.status).toBe("succeeded");
        expect(run.nodes.promote?.output).toMatchObject({
          promoted: true,
          reason: null,
          memoryIds: [master.id],
        });
        expect(run.nodes.other?.status).toBe("succeeded");
        expect(await readMemoryUnits(master.id)).toEqual(ALL_PROMOTED);
      }
      expect(await readMemoryUnits(archived.id)).toEqual([]);
      // The Working TM was never written by the step.
      expect(await readMemoryUnits(working.id)).toEqual([]);

      // A mocked test run returns the step's example output and writes nothing.
      const fresh = await seedRoleMemory(project.organizationId, { name: `Fresh ${stamp}` });
      await attachMemoryWithRole(project, fresh.id, "master", { priority: 3 });
      await openEditor(page, project.organizationSlug, workflowId);
      await nodeCard(page, "promote").click();
      await page.getByRole("tab", { name: uiText(changingStepSettingsMessages.testTab) }).click();
      await page
        .getByRole("button", {
          name: uiText(testingStepsMessages.testDataFillExamples),
          exact: true,
        })
        .click();
      run = await runTest(page, workflowId, { mocked: true });
      expect(run.mode).toBe("mock");
      expect(run.nodes.promote?.output).toMatchObject({
        promoted: true,
        translations: 42,
        units: 42,
        memoryIds: ["tm_mock_master"],
      });
      expect(await readMemoryUnits(fresh.id)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
