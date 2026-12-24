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
import { expect } from "vite-plus/test";

import { getE2ePage, loginAsAdmin } from "../fixtures/browser";
import { provisionNativeProjectFixture } from "./issue-sheet-fixture";
import {
  readStepRuns,
  readWebhookUrl,
  seedPublishedWorkflow,
  sendWebhook,
  waitForWorkflowRuns,
  workflowDefinition,
  type WorkflowEdge,
  type WorkflowNode,
} from "./visual-workflow-fixture";

const WEBHOOK: WorkflowNode = { id: "trigger", type: "trigger.webhook" };

/** A signed-in admin whose workflows a webhook starts, so a test chooses what the steps read. */
export async function provisionWorkflowWorkspace(projectName: string) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, projectName);

  /** Publishes a workflow that a webhook starts, and returns what runs it with a body. */
  const publish = async (name: string, nodes: WorkflowNode[], edges: WorkflowEdge[]) => {
    const id = await seedPublishedWorkflow(
      page,
      project,
      workflowDefinition(name, [WEBHOOK, ...nodes], edges),
    );
    const url = await readWebhookUrl(page, project, id);
    let runs = 0;
    /** Starts a run without waiting for its end, for one that waits for something itself. */
    const start = async (body: Record<string, unknown> = {}) => {
      expect(await sendWebhook(url, JSON.stringify(body))).toMatchObject({ status: 202 });
      runs += 1;
    };
    const run = async (body: Record<string, unknown> = {}) => {
      await start(body);
      const { id: runId, status, error } = await waitForWorkflowRuns(id, runs);
      return { runId, status, error, steps: await readStepRuns(runId) };
    };
    return { id, start, run };
  };
  return { page, owner, project, publish };
}
