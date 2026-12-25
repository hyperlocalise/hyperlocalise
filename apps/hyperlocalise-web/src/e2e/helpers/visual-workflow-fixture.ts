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
import { asc, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { arrangingStepsMessages } from "@/packages/workflows/arranging-steps/arranging-steps.messages";
import { editingWorkflowsMessages as messages } from "@/packages/workflows/editing-workflows/editing-workflows.messages";
import { db, schema } from "@/lib/database/client";
import { createDefaultConfig } from "@/lib/visual-workflows/catalog/node-catalog";
import type {
  VisualCatalogType,
  WorkflowBinding,
  WorkflowOutputField,
} from "@/lib/visual-workflows/schema/types";

import { e2eUrl, organizationPath } from "../constants";
import { openPage, waitForSettledPage } from "../fixtures/browser";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { BACKGROUND_WORK } from "./public-api";
import { uiText } from "./ui-text";

const COLUMN_WIDTH = 320;
const FINISHED_STATUSES = ["succeeded", "failed", "cancelled", "skipped", "needs_attention"];

export type WorkflowNode = {
  id: string;
  type: VisualCatalogType;
  /** What differs from the settings a new step has in the editor. */
  config?: Record<string, unknown>;
  /** The steps inside a loop. */
  bodyNodeIds?: string[];
  /** Settings that are wired to an earlier step, by the setting's name. */
  inputs?: Record<string, WorkflowBinding>;
  /** The values that a workflow others may call asks for: only its manual trigger has them. */
  outputFields?: WorkflowOutputField[];
  /** What a step with a loop keeps from each pass. */
  collect?: Record<string, WorkflowBinding>;
};
/**
 * From a step to a step, out of the port named here and into the other. Most steps have one port out,
 * `success`, and one port in, `input`.
 */
export type WorkflowEdge = [
  source: string,
  target: string,
  sourcePortId?: string,
  targetPortId?: string,
];
export type WorkflowDefinition = Record<string, unknown> & {
  nodes: Array<Record<string, unknown> & { id: string }>;
};

/** A workflow as the editor saves it. */
export function workflowDefinition(
  name: string,
  nodes: readonly WorkflowNode[],
  edges: readonly WorkflowEdge[],
): WorkflowDefinition {
  return {
    schemaVersion: 3,
    name,
    nodes: nodes.map(({ id, type, config, ...wiring }) => ({
      id,
      type,
      config: { ...createDefaultConfig(type), ...config },
      ...wiring,
    })),
    edges: edges.map(([source, target, sourcePortId = "success", targetPortId = "input"]) => ({
      id: `${source}-${sourcePortId}-${target}`,
      kind: "execution",
      source,
      target,
      sourcePortId,
      targetPortId,
    })),
    editor: {
      positions: Object.fromEntries(
        nodes.map(({ id }, index) => [id, { x: index * COLUMN_WIDTH, y: 0 }]),
      ),
    },
  };
}

/** The value of an earlier step's output, for a setting that is wired to it. */
export function outputOf(nodeId: string, ...path: string[]): WorkflowBinding {
  return { kind: "reference", nodeId, path };
}

/** A step that only records values, so a test can see that it ran and what it was given. */
export function recordStep(id: string, values: Record<string, string>): WorkflowNode {
  return {
    id,
    type: "logic.set",
    config: { assignments: Object.entries(values).map(([key, value]) => ({ key, value })) },
  };
}

/** Adds a workflow to the project's workspace as a draft, which nothing starts. */
export async function seedWorkflow(project: NativeProjectFixture, definition: WorkflowDefinition) {
  const [workflow] = await db
    .insert(schema.visualWorkflows)
    .values({
      organizationId: project.organizationId,
      authorUserId: project.userId,
      name: String(definition.name),
      definition,
    })
    .returning({ id: schema.visualWorkflows.id });
  return workflow!.id;
}

export async function readWorkflow(workflowId: string) {
  const [workflow] = await db
    .select()
    .from(schema.visualWorkflows)
    .where(eq(schema.visualWorkflows.id, workflowId));
  return workflow!;
}

/**
 * Calls the API the editor uses, on one workflow, as the person signed in on this page. Returns
 * the status and JSON answer.
 */
export async function workflowRequest(
  page: Page,
  project: NativeProjectFixture,
  method: "GET" | "PATCH" | "POST",
  path: string,
  data?: Record<string, unknown>,
) {
  const response = await page.request.fetch(
    e2eUrl(`/api/orgs/${project.organizationSlug}/visual-workflows/${path}`),
    { method, data },
  );
  return {
    status: response.status(),
    body: (await response.json()) as Record<string, unknown>,
  };
}

/** Changes a workflow's draft or status, as the editor does. */
export async function patchWorkflow(
  page: Page,
  project: NativeProjectFixture,
  workflowId: string,
  change: { definition: WorkflowDefinition } | { status: "active" | "paused" },
) {
  const { revision } = await readWorkflow(workflowId);
  const response = await workflowRequest(page, project, "PATCH", workflowId, {
    expectedRevision: revision,
    ...change,
  });
  expect(response.status, JSON.stringify(response.body)).toBe(200);
}

/** Asks to publish a workflow's draft, as the editor does. */
export async function requestPublish(
  page: Page,
  project: NativeProjectFixture,
  workflowId: string,
) {
  const { revision } = await readWorkflow(workflowId);
  return workflowRequest(page, project, "POST", `${workflowId}/publish`, {
    expectedRevision: revision,
  });
}

/** Adds a workflow and publishes it as the person signed in on this page, so events start it. */
export async function seedPublishedWorkflow(
  page: Page,
  project: NativeProjectFixture,
  definition: WorkflowDefinition,
) {
  const workflowId = await seedWorkflow(project, definition);
  const response = await requestPublish(page, project, workflowId);
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return workflowId;
}

/** The address that starts a workflow with a webhook trigger, with its token. */
export async function readWebhookUrl(
  page: Page,
  project: NativeProjectFixture,
  workflowId: string,
) {
  const { status, body } = await workflowRequest(
    page,
    project,
    "GET",
    `${workflowId}/webhook-url?tokenVersion=1`,
  );
  expect(status, JSON.stringify(body)).toBe(200);
  return new URL((body.webhookUrl as { url: string }).url);
}

/** Sends a webhook as another system does, without a session. */
export async function sendWebhook(url: URL, body: string, headers: Record<string, string> = {}) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body,
  });
  const answer = (await response.json()) as {
    error?: string;
    runId?: string;
    duplicate?: boolean;
  };
  return { status: response.status, ...answer };
}

/** Every run of a workflow, oldest first. */
export async function readWorkflowRuns(workflowId: string) {
  return db
    .select({
      id: schema.visualWorkflowRuns.id,
      status: schema.visualWorkflowRuns.status,
      mode: schema.visualWorkflowRuns.mode,
      triggerSource: schema.visualWorkflowRuns.triggerSource,
      input: schema.visualWorkflowRuns.inputSnapshot,
      error: schema.visualWorkflowRuns.error,
      cancelRequestedAt: schema.visualWorkflowRuns.cancelRequestedAt,
    })
    .from(schema.visualWorkflowRuns)
    .where(eq(schema.visualWorkflowRuns.visualWorkflowId, workflowId))
    .orderBy(asc(schema.visualWorkflowRuns.createdAt));
}

/** Waits until the workflow has exactly `count` runs, all finished, and returns the last. */
export async function waitForWorkflowRuns(workflowId: string, count: number) {
  return vi.waitFor(async () => {
    const runs = await readWorkflowRuns(workflowId);
    expect(runs).toHaveLength(count);
    for (const run of runs) {
      expect(FINISHED_STATUSES).toContain(run.status);
    }
    return runs.at(-1)!;
  }, BACKGROUND_WORK);
}

export type StepRun = {
  status: string;
  output: Record<string, unknown>;
  error: Record<string, unknown> | null;
};

/**
 * What each step of a run did, by step id: an entry for each try, and in a loop for each pass. A
 * step that fails is tried three times.
 */
export async function readStepRuns(runId: string) {
  const rows = await db
    .select({
      nodeId: schema.visualWorkflowNodeRuns.nodeId,
      status: schema.visualWorkflowNodeRuns.status,
      output: schema.visualWorkflowNodeRuns.outputSnapshot,
      error: schema.visualWorkflowNodeRuns.error,
    })
    .from(schema.visualWorkflowNodeRuns)
    .where(eq(schema.visualWorkflowNodeRuns.runId, runId))
    .orderBy(
      asc(schema.visualWorkflowNodeRuns.iteration),
      asc(schema.visualWorkflowNodeRuns.attempt),
    );
  const steps: Record<string, StepRun[]> = {};
  for (const { nodeId, status, output, error } of rows) {
    (steps[nodeId] ??= []).push({ status, output: output ?? {}, error: error ?? null });
  }
  return steps;
}

/** How each step of a run ended, for a run without loops. */
export async function readStepStatuses(runId: string) {
  const steps = await readStepRuns(runId);
  return Object.fromEntries(Object.entries(steps).map(([id, runs]) => [id, runs.at(-1)!.status]));
}

/** Opens a workflow on the canvas and waits for it to hydrate. */
export async function openWorkflowEditor(page: Page, organizationSlug: string, workflowId: string) {
  await openPage(
    page,
    organizationPath(organizationSlug, `/automations/visual-workflows/${workflowId}`),
    "page-visual-workflow-editor",
  );
  await page
    .getByRole("button", { name: uiText(arrangingStepsMessages.testWorkflow), exact: true })
    .waitFor({ state: "visible", timeout: 30_000 });
  await waitForSettledPage(page);
}

/**
 * A step's card on the canvas. Cards have no accessible name, so this is the canvas library's own
 * node element, by step id.
 */
export function stepCard(page: Page, stepId: string) {
  return page.locator(`.react-flow__node[data-id="${stepId}"]`);
}

/** The switch that publishes a workflow or pauses it. Its name is the status shown beside it. */
export function statusSwitch(page: Page, status: "active" | "paused" | "draft") {
  const label = {
    active: messages.activeLabel,
    paused: messages.pausedLabel,
    draft: messages.inactiveLabel,
  }[status];
  return page.getByRole("switch", { name: uiText(label), exact: true });
}
