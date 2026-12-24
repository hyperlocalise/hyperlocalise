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
import "dotenv/config";

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  runVisualAiAgentNode: vi.fn(async () => ({ ok: true, output: { text: "Done" } })),
  runVisualDecideNode: vi.fn(async () => ({ ok: true, output: {} })),
}));
vi.mock("./ai-agent-node", () => ({ runVisualAiAgentNode: mocks.runVisualAiAgentNode }));
vi.mock("./decide-node", () => ({ runVisualDecideNode: mocks.runVisualDecideNode }));

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";

import { createVisualWorkflowExecutionContext } from "./context";
import { executeVisualWorkflowNode } from "./execute-node";

const fixture = createAuthTestFixture();
afterEach(() => fixture.cleanup());
beforeEach(() => vi.clearAllMocks());

const agentStep = { id: "ai", type: "ai.agent", config: { kind: "ai.agent", prompt: "Sum up." } };
const decideStep = {
  id: "ai",
  type: "ai.decide",
  config: { kind: "ai.decide", inputs: [], questions: [] },
};

/** A workspace with AI on, where the project Legal has it off and the project Website has it on. */
async function createWorkspace() {
  await fixture.authHeadersFor(fixture.createWorkosIdentityWithRole("admin"));
  const auth = globalThis.__testApiAuthContext;
  if (!auth) throw new Error("expected test auth context");
  const organizationId = auth.organization.localOrganizationId;

  async function addProject(name: string, aiDisabled: boolean) {
    const id = `project_${randomUUID()}`;
    await db.insert(schema.projects).values({
      id,
      organizationId,
      name,
      identifier: `P${id.slice(-9).toUpperCase()}`,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      aiDisabled,
    });
    return id;
  }
  async function addWorkflow(projectId: string | null = null) {
    const [workflow] = await db
      .insert(schema.visualWorkflows)
      .values({ organizationId, projectId, name: "Route files" })
      .returning({ id: schema.visualWorkflows.id });
    return workflow!.id;
  }
  async function addRun(
    visualWorkflowId: string,
    values: Partial<typeof schema.visualWorkflowRuns.$inferInsert> = {},
  ) {
    const [run] = await db
      .insert(schema.visualWorkflowRuns)
      .values({ organizationId, visualWorkflowId, triggerSource: "manual", ...values })
      .returning({ id: schema.visualWorkflowRuns.id, traceId: schema.visualWorkflowRuns.traceId });
    return run!;
  }
  const run = (
    node: typeof agentStep | typeof decideStep,
    input: { trigger?: Record<string, unknown>; workflowId?: string; runId?: string },
  ) =>
    executeVisualWorkflowNode({
      node: node as never,
      context: createVisualWorkflowExecutionContext({ triggerInput: input.trigger }),
      organizationId,
      visualWorkflowId: input.workflowId,
      visualWorkflowRunId: input.runId,
      inputsResolved: true,
    });

  const legal = await addProject("Legal", true);
  const website = await addProject("Website", false);
  return { organizationId, legal, website, addWorkflow, addRun, run };
}

const refused = { ok: false, error: { code: "ai_disabled" } };

describe("AI steps and the switch of a project", () => {
  it.each([agentStep, decideStep])("refuses $type on a project with AI off", async (step) => {
    const { legal, website, run } = await createWorkspace();

    expect(await run(step, { trigger: { projectId: legal } })).toMatchObject(refused);
    expect(mocks.runVisualAiAgentNode).not.toHaveBeenCalled();
    expect(mocks.runVisualDecideNode).not.toHaveBeenCalled();

    expect(await run(step, { trigger: { projectId: website } })).toMatchObject({ ok: true });
    expect(await run(step, { trigger: {} })).toMatchObject({ ok: true });
  });

  it("knows a file and a job of a project with AI off by their ids", async () => {
    const { organizationId, legal, run } = await createWorkspace();
    const fileId = `file_${randomUUID()}`;
    await db.insert(schema.storedFiles).values({
      id: fileId,
      organizationId,
      projectId: legal,
      role: "source",
      sourceKind: "chat_upload",
      storageProvider: "local",
      storageKey: `files/${fileId}`,
      storageUrl: `https://files.example.com/${fileId}`,
      filename: "terms.json",
      contentType: "application/json",
      byteSize: 2,
      sha256: "0".repeat(64),
    });
    const jobId = `job_${randomUUID()}`;
    await db.insert(schema.jobs).values({
      id: jobId,
      organizationId,
      projectId: legal,
      kind: "translation",
      status: "queued",
      inputPayload: {},
    });

    expect(await run(decideStep, { trigger: { attachment: fileId } })).toMatchObject(refused);
    expect(await run(decideStep, { trigger: { jobIds: [jobId] } })).toMatchObject(refused);
  });

  it("refuses a workflow that belongs to a project with AI off", async () => {
    const { legal, addWorkflow, addRun, run } = await createWorkspace();
    const workflowId = await addWorkflow(legal);
    const { id: runId } = await addRun(workflowId);

    expect(await run(agentStep, { workflowId, runId })).toMatchObject(refused);
    expect(await run(agentStep, { workflowId })).toMatchObject(refused);
  });

  it("refuses text that an earlier step read from a project with AI off", async () => {
    const { organizationId, legal, website, addWorkflow, addRun, run } = await createWorkspace();
    const workflowId = await addWorkflow();
    // A step that has not run may still name the project: nothing was read from it.
    const parent = await addRun(workflowId, {
      inputSnapshot: { definitionSnapshot: { nodes: [{ config: { projectId: legal } }] } },
    });
    // A called workflow gets plain values, with no sign of the project they came from.
    const child = await addRun(workflowId, { parentRunId: parent.id, traceId: parent.traceId });
    const readStrings = (projectId: string, nodeId: string) =>
      db.insert(schema.visualWorkflowNodeRuns).values({
        organizationId,
        runId: parent.id,
        nodeId,
        nodeType: "action.check_progress",
        status: "succeeded",
        inputSnapshot: { config: { projectId } },
      });

    await readStrings(website, "website");
    expect(await run(agentStep, { workflowId, runId: parent.id })).toMatchObject({ ok: true });
    await readStrings(legal, "legal");
    expect(await run(agentStep, { workflowId, runId: parent.id })).toMatchObject(refused);
    expect(await run(agentStep, { workflowId, runId: child.id })).toMatchObject(refused);

    await db
      .update(schema.projects)
      .set({ aiDisabled: false })
      .where(eq(schema.projects.id, legal));
    expect(await run(agentStep, { workflowId, runId: child.id })).toMatchObject({ ok: true });
  });
});
