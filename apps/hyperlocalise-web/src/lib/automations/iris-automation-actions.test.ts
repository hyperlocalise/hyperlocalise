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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  enqueueAutomation: vi.fn(),
  enqueueVisual: vi.fn(),
  enqueueAutomationOnce: vi.fn(),
  enqueueVisualOnce: vi.fn(),
  getAutomation: vi.fn(),
  getAutomationRun: vi.fn(),
  getVisualRun: vi.fn(),
  track: vi.fn(),
}));

vi.mock("@/lib/analytics/server", () => ({ serverAnalytics: { track: mocks.track } }));
vi.mock("@/lib/activity-log/visual-workflow-events", () => ({
  enqueueVisualWorkflowPublishedActivity: vi.fn(),
}));
vi.mock("@/lib/agents/workspace-automations", () => ({
  enqueueWorkspaceAutomationRunOnce: mocks.enqueueAutomationOnce,
  getWorkspaceAutomationById: mocks.getAutomation,
  getWorkspaceAutomationRunById: mocks.getAutomationRun,
  listWorkspaceAutomationRuns: vi.fn(),
}));
vi.mock("@/lib/agents/workspace-automation-push-summaries", () => ({
  buildWorkspaceAutomationPushSummaries: vi.fn(),
}));
vi.mock("@/lib/visual-workflows/visual-workflow-runs", () => ({
  buildVisualWorkflowRunInput: vi.fn(),
  enqueueVisualWorkflowRunOnce: mocks.enqueueVisualOnce,
  getVisualWorkflowRunById: mocks.getVisualRun,
}));
vi.mock("@/lib/visual-workflows/visual-workflows", () => ({
  getVisualWorkflowById: vi.fn(),
  publishVisualWorkflow: vi.fn(),
}));
vi.mock("@/workflows/adapters", () => ({
  createVisualWorkflowExecutionQueue: () => ({ enqueue: mocks.enqueueVisual }),
  createWorkspaceAutomationExecutionQueue: () => ({ enqueue: mocks.enqueueAutomation }),
}));
vi.mock("@/lib/agents/workspace-automation-dispatcher", () => ({
  prepareManualWorkspaceAutomationRun: vi.fn(),
}));

import { runIrisAutomationAction } from "./iris-automation-actions";

const runId = "3f0f1f5e-6f0b-4a52-9a7f-0d5f3f3f9a11";
const visualWorkflowId = "3f0f1f5e-6f0b-4a52-9a7f-0d5f3f3f9a12";
const identity = { organizationId: "org_1", userId: "user_1", runId };

type OnceInput = { enqueue: () => Promise<void> };

beforeEach(() => {
  vi.resetAllMocks();
});

describe("workspace_automation_run_start", () => {
  const start = () => runIrisAutomationAction("workspace_automation_run_start", identity);

  beforeEach(() => {
    mocks.getAutomationRun.mockResolvedValue({
      id: runId,
      status: "queued",
      triggerSource: "manual",
    });
    mocks.enqueueAutomationOnce.mockImplementation(async (input: OnceInput) => {
      await input.enqueue();
      return true;
    });
  });

  it("starts a run go-svc saved", async () => {
    expect(await start()).toEqual({ status: 200, body: { result: { started: true } } });
    expect(mocks.enqueueAutomation).toHaveBeenCalledWith({
      workspaceAutomationRunId: runId,
      organizationId: "org_1",
    });
    expect(mocks.track).toHaveBeenCalledOnce();
  });

  it("leaves a run that started before alone", async () => {
    mocks.enqueueAutomationOnce.mockResolvedValue(false);
    expect((await start()).body).toEqual({ result: { started: false } });
    mocks.getAutomationRun.mockResolvedValue({ id: runId, status: "running" });
    expect((await start()).body).toEqual({ result: { started: false } });
    expect(mocks.track).not.toHaveBeenCalled();
  });

  it("says when the workflow did not start", async () => {
    mocks.enqueueAutomation.mockRejectedValue(new Error("queue down"));
    expect(await start()).toMatchObject({
      status: 503,
      body: { error: "workflow_queue_unavailable" },
    });
  });

  it("does not call a started workflow unstarted when saving that fails", async () => {
    mocks.enqueueAutomationOnce.mockImplementation(async (input: OnceInput) => {
      await input.enqueue();
      throw new Error("database down");
    });
    await expect(start()).rejects.toThrow("database down");
  });
});

describe("visual_workflow_run_start", () => {
  const start = () =>
    runIrisAutomationAction("visual_workflow_run_start", { ...identity, visualWorkflowId });

  beforeEach(() => {
    mocks.getVisualRun.mockResolvedValue({ id: runId, status: "queued" });
    mocks.enqueueVisualOnce.mockImplementation(async (input: OnceInput) => {
      await input.enqueue();
      return { enqueuedNow: true, scheduleSlotCommitted: true };
    });
  });

  it("starts a run go-svc saved", async () => {
    expect(await start()).toEqual({ status: 200, body: { result: { started: true } } });
    expect(mocks.enqueueVisual).toHaveBeenCalledWith({
      visualWorkflowRunId: runId,
      visualWorkflowId,
      organizationId: "org_1",
    });
  });

  it("leaves a run that is not queued alone", async () => {
    mocks.getVisualRun.mockResolvedValue({ id: runId, status: "succeeded" });
    expect((await start()).body).toEqual({ result: { started: false } });
    expect(mocks.enqueueVisualOnce).not.toHaveBeenCalled();
  });

  it("says when the workflow did not start", async () => {
    mocks.enqueueVisual.mockRejectedValue(new Error("queue down"));
    expect(await start()).toMatchObject({
      status: 503,
      body: { error: "workflow_queue_unavailable" },
    });
  });
});
