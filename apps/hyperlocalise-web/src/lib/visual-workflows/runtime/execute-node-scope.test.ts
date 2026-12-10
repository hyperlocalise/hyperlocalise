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

import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => {
  const action = () => vi.fn(async (_input: Record<string, unknown>) => ({ ok: true, output: {} }));
  return {
    scoped: {
      runScopedMachineTranslateAction: action(),
      runScopedCreateTaskAction: action(),
      runScopedCheckProgressAction: action(),
      runScopedQaChecksAction: action(),
    },
    plain: {
      runMachineTranslateAction: action(),
      runTranslateAction: action(),
      runCreateTaskAction: action(),
      runCheckProgressAction: action(),
      runQaChecksAction: action(),
    },
  };
});

vi.mock("./scoped-localization-actions", () => mocks.scoped);
vi.mock("./localization-actions", () => ({
  ...mocks.plain,
  runCreateTranslationJobAction: vi.fn(),
  runListSourceFilesAction: vi.fn(),
  runUpdateJobAction: vi.fn(),
  parseWorkflowList: vi.fn(),
}));

import { createDefaultConfig } from "../catalog/node-catalog";
import { getWorkflowInputFields, getWorkflowOutputFields } from "../catalog/node-contracts";
import type {
  CanonicalVisualWorkflowNode,
  VisualCatalogType,
  VisualWorkScope,
} from "../schema/types";
import { resolveWorkflowNodeInputs } from "./bindings";
import { createVisualWorkflowExecutionContext, setNodeOutput } from "./context";
import { executeVisualWorkflowNode } from "./execute-node";

const organizationId = "00000000-0000-4000-8000-000000000001";
const scope: VisualWorkScope = {
  files: { mode: "trigger" },
  languages: { mode: "project" },
  strings: { state: "untranslated" },
};

function node(type: VisualCatalogType, overrides: Record<string, unknown>) {
  return {
    id: "step",
    type,
    config: { ...createDefaultConfig(type), projectId: "project_1", ...overrides },
  } as CanonicalVisualWorkflowNode;
}

function runContext() {
  const context = createVisualWorkflowExecutionContext({
    triggerInput: { projectId: "project_1", files: [{ sourceFileId: "file_1" }] },
  });
  setNodeOutput(context, "translate", { jobId: "job_1" });
  return context;
}

const run = (target: CanonicalVisualWorkflowNode) =>
  executeVisualWorkflowNode({
    node: target,
    context: runContext(),
    organizationId,
    visualWorkflowId: "workflow_1",
    visualWorkflowRunId: "run_1",
    idempotencyKey: "run_1/step/0",
    inputsResolved: true,
  });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("localisation steps with a scope", () => {
  it("hands the scope, the trigger and earlier outputs to the scoped actions", async () => {
    await run(node("action.machine_translate", { scope, useTranslationMemory: false }));
    expect(mocks.scoped.runScopedMachineTranslateAction).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId,
        idempotencyKey: "run_1/step/0",
        projectId: "project_1",
        scope,
        trigger: expect.objectContaining({ files: [{ sourceFileId: "file_1" }] }),
        nodes: { translate: { jobId: "job_1" } },
        useTranslationMemory: false,
      }),
    );
    expect(mocks.plain.runMachineTranslateAction).not.toHaveBeenCalled();

    const rules = [{ id: "r", name: "", locales: "fr", jobTypes: [], assigneeIds: ["user_1"] }];
    await run(
      node("action.create_task", {
        scope,
        split: "file",
        step: "edit",
        assignmentMode: "rules",
        rules,
        fallbackAssigneeIds: ["user_2"],
        rulesStrategy: "round_robin",
        afterJobId: "job_1",
      }),
    );
    expect(mocks.scoped.runScopedCreateTaskAction).toHaveBeenCalledWith(
      expect.objectContaining({
        scope,
        split: "file",
        step: "edit",
        assignmentMode: "rules",
        rules,
        fallbackAssigneeIds: ["user_2"],
        rulesStrategy: "round_robin",
        afterJobId: "job_1",
        nodeId: "step",
        visualWorkflowId: "workflow_1",
        idempotencyKey: "run_1/step/0",
      }),
    );

    await run(node("action.check_progress", { scope, jobId: "job_1" }));
    expect(mocks.scoped.runScopedCheckProgressAction).toHaveBeenCalledWith(
      expect.objectContaining({ scope, jobId: "job_1" }),
    );

    await run(node("action.run_qa", { scope }));
    expect(mocks.scoped.runScopedQaChecksAction).toHaveBeenCalledWith(
      expect.objectContaining({ scope, visualWorkflowRunId: "run_1" }),
    );
  });

  it("runs a step without a scope exactly as before", async () => {
    await run(node("action.machine_translate", { sourceFileId: "file_1", targetLocales: "fr-FR" }));
    expect(mocks.plain.runMachineTranslateAction).toHaveBeenCalledWith({
      organizationId,
      idempotencyKey: "run_1/step/0",
      projectId: "project_1",
      sourceFileId: "file_1",
      targetLocales: "fr-FR",
      useTranslationMemory: true,
      model: undefined,
    });

    await run(
      node("action.translate", {
        sourceKind: "string",
        sourceText: "Hello",
        sourceLocale: "en",
        targetLocales: ["fr-FR"],
        contextOverrides: { campaign: "launch" },
        outputFormat: "structured",
      }),
    );
    expect(mocks.plain.runTranslateAction).toHaveBeenCalledWith({
      organizationId,
      idempotencyKey: "run_1/step/0",
      sourceKind: "string",
      projectId: "project_1",
      sourceText: "Hello",
      sourceFileId: "",
      sourceLocale: "en",
      targetLocales: ["fr-FR"],
      instructions: "",
      contextOverrides: { campaign: "launch" },
      outputFormat: "structured",
      signal: undefined,
    });

    // Rules pick a person for the tasks of a scope; on one file the step keeps one assignee.
    await run(
      node("action.create_task", { sourceFileId: "file_1", assignmentMode: "rules", rules: [] }),
    );
    expect(mocks.plain.runCreateTaskAction).toHaveBeenCalledWith(
      expect.objectContaining({ sourceFileId: "file_1", assignmentMode: "direct" }),
    );
    const plainInput = mocks.plain.runCreateTaskAction.mock.calls[0]![0];
    expect(plainInput).not.toHaveProperty("scope");
    expect(plainInput).not.toHaveProperty("rules");

    await run(node("action.check_progress", { sourceFileId: "file_1" }));
    expect(mocks.plain.runCheckProgressAction).toHaveBeenCalled();
    // An inline check compares two texts and has no scope to resolve.
    await run(node("action.run_qa", { scope, mode: "inline" }));
    expect(mocks.plain.runQaChecksAction).toHaveBeenCalled();
    for (const action of Object.values(mocks.scoped)) expect(action).not.toHaveBeenCalled();
  });

  it("covers every trigger file when a batch run still names one file", async () => {
    const batchTrigger = {
      projectId: "project_1",
      sourceFileId: "file_1",
      files: [{ sourceFileId: "file_1" }, { sourceFileId: "file_2" }],
    };
    const batchScope = {
      files: { mode: "trigger" as const },
      languages: { mode: "only" as const, locales: ["fr-FR"] },
      strings: { state: "all" as const },
    };
    const runBatch = (target: CanonicalVisualWorkflowNode) =>
      executeVisualWorkflowNode({
        node: target,
        context: createVisualWorkflowExecutionContext({ triggerInput: batchTrigger }),
        organizationId,
        visualWorkflowId: "workflow_1",
        visualWorkflowRunId: "run_1",
        idempotencyKey: "run_1/step/0",
        inputsResolved: true,
      });

    await runBatch(
      node("action.machine_translate", { sourceFileId: "file_1", targetLocales: "fr-FR" }),
    );
    expect(mocks.scoped.runScopedMachineTranslateAction).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: batchScope,
        trigger: expect.objectContaining({ files: batchTrigger.files }),
      }),
    );
    expect(mocks.plain.runMachineTranslateAction).not.toHaveBeenCalled();

    await runBatch(
      node("action.create_task", {
        sourceFileId: "file_1",
        assignmentMode: "rules",
        rules: [],
      }),
    );
    expect(mocks.scoped.runScopedCreateTaskAction).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: {
          files: { mode: "trigger" },
          languages: { mode: "project" },
          strings: { state: "all" },
        },
        split: "file",
        assignmentMode: "direct",
      }),
    );
    expect(mocks.plain.runCreateTaskAction).not.toHaveBeenCalled();

    await runBatch(node("action.check_progress", { sourceFileId: "file_1" }));
    expect(mocks.scoped.runScopedCheckProgressAction).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: {
          files: { mode: "trigger" },
          languages: { mode: "project" },
          strings: { state: "all" },
        },
      }),
    );

    await runBatch(node("action.run_qa", { sourceFileId: "file_1" }));
    expect(mocks.scoped.runScopedQaChecksAction).toHaveBeenCalled();
    await runBatch(node("action.run_qa", { sourceFileId: "file_1", mode: "inline" }));
    expect(mocks.plain.runQaChecksAction).toHaveBeenCalled();
  });

  it("keeps a batch run's step on its own file when that is not the trigger's", async () => {
    const batchTrigger = {
      projectId: "project_1",
      sourceFileId: "file_1",
      files: [{ sourceFileId: "file_1" }, { sourceFileId: "file_2" }],
    };
    const context = createVisualWorkflowExecutionContext({ triggerInput: batchTrigger });
    setNodeOutput(context, "list", { sourceFileIds: ["file_7", "file_8"] });
    const runBatch = (target: CanonicalVisualWorkflowNode, inputsResolved = true) =>
      executeVisualWorkflowNode({
        node: target,
        context,
        organizationId,
        visualWorkflowId: "workflow_1",
        visualWorkflowRunId: "run_1",
        idempotencyKey: "run_1/step/0",
        inputsResolved,
      });

    // A step pinned to a fixed file.
    await runBatch(
      node("action.machine_translate", { sourceFileId: "file_x", targetLocales: "fr-FR" }),
    );
    expect(mocks.plain.runMachineTranslateAction).toHaveBeenCalledWith(
      expect.objectContaining({ sourceFileId: "file_x" }),
    );
    await runBatch(node("action.create_task", { sourceFileId: "file_x" }));
    expect(mocks.plain.runCreateTaskAction).toHaveBeenCalledWith(
      expect.objectContaining({ sourceFileId: "file_x" }),
    );

    // A step wired to another step's output, unresolved here and resolved as production does.
    await runBatch(
      node("action.machine_translate", {
        sourceFileId: "{{ nodes.list.sourceFileIds.0 }}",
        targetLocales: "fr-FR",
      }),
      false,
    );
    expect(mocks.plain.runMachineTranslateAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ sourceFileId: "file_7" }),
    );

    // Counting with no file counts the whole project.
    await runBatch(node("action.check_progress", { sourceFileId: "" }));
    expect(mocks.plain.runCheckProgressAction).toHaveBeenCalled();

    // A check set to a job keeps checking the job.
    await runBatch(node("action.run_qa", { sourceFileId: "", jobId: "job_1" }));
    expect(mocks.plain.runQaChecksAction).toHaveBeenCalled();

    for (const action of Object.values(mocks.scoped)) expect(action).not.toHaveBeenCalled();

    // The trigger's own template still widens to every trigger file.
    await runBatch(
      node("action.machine_translate", {
        sourceFileId: "{{ trigger.sourceFileId }}",
        targetLocales: "fr-FR",
      }),
      false,
    );
    expect(mocks.scoped.runScopedMachineTranslateAction).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: expect.objectContaining({ files: { mode: "trigger" } }),
      }),
    );
  });

  it("lets the single file stay empty, and a job id be missing, only with a scope", () => {
    const context = runContext();
    const scoped = node("action.machine_translate", { scope, sourceFileId: "" });
    const plain = node("action.machine_translate", { sourceFileId: "" });

    expect(() => resolveWorkflowNodeInputs(scoped, context)).not.toThrow();
    expect(() => resolveWorkflowNodeInputs(plain, context)).toThrow("missing_workflow_input");
    expect(
      getWorkflowInputFields(plain).find((field) => field.name === "sourceFileId"),
    ).toMatchObject({ required: true });

    const output = (target: CanonicalVisualWorkflowNode, path: string) =>
      getWorkflowOutputFields(target).find((field) => field.path === path);
    expect(output(scoped, "jobId")).toMatchObject({ optional: true });
    expect(output(scoped, "work")).toMatchObject({ type: "object", optional: false });
    expect(output(plain, "jobId")).toMatchObject({ optional: false });
    expect(output(plain, "work")).toMatchObject({ optional: true });
    expect(output(node("action.create_task", { scope }), "tasks")).toMatchObject({ type: "array" });
  });
});
