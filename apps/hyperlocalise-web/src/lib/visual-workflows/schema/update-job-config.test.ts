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
import { describe, expect, it } from "vite-plus/test";

import { createDefaultConfig } from "../catalog/node-catalog";
import { NODE_CONTRACTS } from "../catalog/node-contracts";
import { visualNodeConfigSchema, visualWorkflowV3DefinitionSchema } from "./definition-schema";
import { fromVisualWorkflowV3Definition, toVisualWorkflowV3Definition } from "./serializers";

const legacyConfig = {
  kind: "action.update_job" as const,
  jobId: "job_123",
  assigneeWorkosUserId: "",
  title: "",
  dueAt: "",
  onError: "stop" as const,
};

const transitionConfig = {
  ...legacyConfig,
  expectedVersion: 4,
  expectedStatus: "queued" as const,
  transition: "running" as const,
  assigneeWorkosUserId: "user_123",
  outputs: { segments: 12 },
  errors: [{ code: "warning", message: "Needs review" }],
  auditNote: "Started after the source files were verified.",
};

describe("Update job configuration", () => {
  it("keeps existing workflow defaults backwards compatible", () => {
    expect(createDefaultConfig("action.update_job")).toEqual({
      kind: "action.update_job",
      jobId: "",
      assigneeWorkosUserId: "",
      title: "",
      dueAt: "",
      onError: "stop",
    });
    expect(visualNodeConfigSchema.safeParse(legacyConfig).success).toBe(true);
  });

  it("declares stable typed transition inputs and versioned outputs", () => {
    expect(NODE_CONTRACTS["action.update_job"]).toEqual({
      inputs: [
        { name: "jobId", type: "string", required: true },
        { name: "expectedVersion", type: "number", required: false },
        { name: "expectedStatus", type: "string", required: false },
        { name: "transition", type: "string", required: false },
        { name: "assigneeWorkosUserId", type: "string", required: false },
        { name: "title", type: "string", required: false },
        { name: "dueAt", type: "string", required: false },
        { name: "outputs", type: "unknown", required: false },
        { name: "errors", type: "unknown", required: false },
        { name: "auditNote", type: "string", required: false },
      ],
      outputs: [
        { path: "jobId", type: "string", optional: false },
        { path: "status", type: "string", optional: false },
        { path: "version", type: "number", optional: false },
        { path: "changedFields", type: "array", optional: false },
        { path: "updatedAt", type: "string", optional: false },
        { path: "assigned", type: "boolean", optional: false },
        { path: "renamed", type: "boolean", optional: false },
        { path: "dueAt", type: "string", optional: true },
      ],
      mock: {
        jobId: "job_mock",
        status: "running",
        version: 2,
        changedFields: ["status", "ownerUserId"],
        updatedAt: "2026-01-01T00:00:00.000Z",
        assigned: true,
        renamed: false,
        dueAt: null,
      },
    });
  });

  it("accepts bounded transition metadata and rejects stale contract shapes", () => {
    expect(visualNodeConfigSchema.safeParse(transitionConfig).success).toBe(true);
    expect(
      visualNodeConfigSchema.safeParse({ ...transitionConfig, expectedVersion: 0 }).success,
    ).toBe(false);
    expect(
      visualNodeConfigSchema.safeParse({ ...transitionConfig, transition: "unknown" }).success,
    ).toBe(false);
    expect(
      visualNodeConfigSchema.safeParse({ ...transitionConfig, auditNote: "x".repeat(2_001) })
        .success,
    ).toBe(false);
  });

  it("round-trips the optimistic concurrency contract", () => {
    const original = {
      schemaVersion: 3 as const,
      name: "Update a job",
      nodes: [
        {
          id: "update-job",
          type: "action.update_job" as const,
          config: transitionConfig,
        },
      ],
      edges: [],
      editor: { positions: { "update-job": { x: 0, y: 0 } } },
    };

    const parsed = visualWorkflowV3DefinitionSchema.parse(original);
    expect(toVisualWorkflowV3Definition(fromVisualWorkflowV3Definition(parsed))).toEqual(original);
  });
});
