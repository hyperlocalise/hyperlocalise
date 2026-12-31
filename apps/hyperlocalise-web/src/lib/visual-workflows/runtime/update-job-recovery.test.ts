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
import { describe, expect, it, vi } from "vite-plus/test";
import type { VisualWorkflowRunRecord } from "../visual-workflow-run-types";
import type { runVisualWorkflowV3Interpreter } from "./interpreter-v3";

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
  records: [] as Record<string, unknown>[],
}));
vi.mock("@/lib/database/client", async (original) => {
  const actual = await original<typeof import("@/lib/database/client")>();
  return {
    ...actual,
    db: {
      select: () => ({ from: () => ({ where: () => ({ orderBy: async () => mocks.records }) }) }),
    },
  };
});
vi.mock("./execute-node", () => ({ executeVisualWorkflowNode: mocks.execute }));
vi.mock("../workflow-credentials", () => ({
  decryptWorkflowPayload: (value: string) => JSON.parse(value),
  encryptWorkflowPayload: JSON.stringify,
  resolveWorkflowCredential: vi.fn(),
}));
vi.mock("../visual-workflow-runs", () => ({
  upsertVisualWorkflowNodeRun: vi.fn(async () => ({ id: "node_run" })),
}));
vi.mock("./execute-subworkflow-node", () => ({ executeSubworkflowNode: vi.fn() }));
vi.mock("./execute-human-approval-node", () => ({ executeHumanApprovalNode: vi.fn() }));
vi.mock("./interpreter-v3", () => ({
  runVisualWorkflowV3Interpreter: async (
    input: Parameters<typeof runVisualWorkflowV3Interpreter>[0],
  ) => {
    const context = { trigger: {}, nodes: {} };
    const result = await input.executeNode!({
      node: input.definition.nodes[0]!,
      context,
      organizationId: input.organizationId,
      iteration: -1,
    });
    return { ...result, context, nodeResults: {} };
  },
}));

import { createDefaultConfig } from "../catalog/node-catalog";
import type { VisualNodeConfig } from "../schema/types";
import { executeDurableWorkflowSlice } from "./durable-slice";

type UpdateJobConfig = Extract<VisualNodeConfig, { kind: "action.update_job" }>;

const run: VisualWorkflowRunRecord = {
  id: "run",
  traceId: "trace",
  parentRunId: null,
  parentNodeId: null,
  visualWorkflowId: "workflow",
  organizationId: "org",
  triggerSource: "manual",
  mode: "live",
  status: "running",
  idempotencyKey: null,
  definitionVersion: 3,
  inputSnapshot: {},
  outputSummary: {},
  error: null,
  startedAt: null,
  completedAt: null,
  createdAt: "2026-12-23T00:00:00Z",
  updatedAt: "2026-12-23T00:00:00Z",
};
const input = {
  run,
  leaseToken: "lease",
  organizationId: "org",
  payload: {},
  definition: {
    schemaVersion: 3 as const,
    name: "Update Job recovery",
    editor: { positions: {} },
    nodes: [
      {
        id: "update",
        type: "action.update_job" as const,
        config: {
          ...(createDefaultConfig("action.update_job") as UpdateJobConfig),
          expectedVersion: 1,
          transition: "succeeded" as const,
        },
        position: { x: 0, y: 0 },
      },
    ],
    edges: [],
  },
};

describe("Update Job durable recovery", () => {
  it("requires attention after a crash between the job commit and recording its result", async () => {
    mocks.records = [{ nodeId: "update", iteration: -1, status: "running", attempt: 1 }];
    const result = await executeDurableWorkflowSlice(input);
    expect(result).toMatchObject({ ok: false, error: { code: "needs_attention" } });
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it("runs a plain update again after a crash, since it sets the same values", async () => {
    mocks.records = [
      {
        nodeId: "update",
        iteration: -1,
        status: "running",
        attempt: 1,
        createdAt: new Date("2026-12-23T00:00:00Z"),
      },
    ];
    mocks.execute.mockResolvedValueOnce({ ok: true, output: { jobId: "job", version: 3 } });
    const [node] = input.definition.nodes;
    const config = { ...node!.config, expectedVersion: undefined, transition: undefined };
    const result = await executeDurableWorkflowSlice({
      ...input,
      definition: { ...input.definition, nodes: [{ ...node!, config }] },
    });
    expect(result).toMatchObject({ ok: true, output: { version: 3 } });
    expect(mocks.execute).toHaveBeenCalledTimes(1);
    mocks.execute.mockReset();
  });

  it("reuses a recorded successful update instead of writing the same version again", async () => {
    mocks.records = [
      {
        nodeId: "update",
        iteration: -1,
        status: "succeeded",
        attempt: 1,
        encryptedOutput: JSON.stringify({ ok: true, output: { jobId: "job", version: 2 } }),
      },
    ];
    expect(await executeDurableWorkflowSlice(input)).toMatchObject({
      ok: true,
      output: { jobId: "job", version: 2 },
    });
    expect(mocks.execute).not.toHaveBeenCalled();
  });
});
