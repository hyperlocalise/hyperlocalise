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
import {
  buildVisualWorkflowNodeIdempotencyKey,
  isExternalVisualWorkflowNode,
  isRepeatableJobUpdate,
  isRepeatableVisualWorkflowAction,
  retryBodyRequiresDuplicateAcknowledgement,
  shouldReuseCompletedNodeRun,
} from "./retry-idempotency";

describe("buildVisualWorkflowNodeIdempotencyKey", () => {
  it("reuses the same key across retry attempts when an idempotency header is set", () => {
    const node = {
      id: "http",
      type: "action.http" as const,
      config: {
        kind: "action.http" as const,
        method: "POST" as const,
        url: "https://example.test",
        idempotencyHeader: "Idempotency-Key",
        onError: "stop" as const,
      },
    };

    const attempt1 = buildVisualWorkflowNodeIdempotencyKey({
      runId: "run-1",
      nodeId: "http",
      iteration: 1,
      inRetryBody: true,
      node,
    });
    const attempt2 = buildVisualWorkflowNodeIdempotencyKey({
      runId: "run-1",
      nodeId: "http",
      iteration: 2,
      inRetryBody: true,
      node,
    });

    expect(attempt1).toBe("run-1/http");
    expect(attempt2).toBe(attempt1);
  });

  it("includes iteration outside retry bodies", () => {
    const node = {
      id: "http",
      type: "action.http" as const,
      config: createDefaultConfig("action.http"),
    };

    expect(
      buildVisualWorkflowNodeIdempotencyKey({
        runId: "run-1",
        nodeId: "http",
        iteration: 3,
        inRetryBody: false,
        node,
      }),
    ).toBe("run-1/http/3");
  });
});

describe("isRepeatableVisualWorkflowAction", () => {
  it("requires review for an uncertain Update Job write rather than replaying a stale version", () => {
    expect(isExternalVisualWorkflowNode("action.update_job")).toBe(true);
    expect(isRepeatableVisualWorkflowAction("action.update_job")).toBe(false);
    const node = {
      id: "update",
      type: "action.update_job" as const,
      config: createDefaultConfig("action.update_job"),
    };
    expect(retryBodyRequiresDuplicateAcknowledgement([node], [node.id])).toBe(true);
  });

  it("repeats an Update Job step only when it has no transition, check or note", () => {
    const config = {
      kind: "action.update_job" as const,
      jobId: "job_1",
      assigneeWorkosUserId: "",
      title: "New title",
    };
    expect(isRepeatableJobUpdate(config)).toBe(true);
    expect(isRepeatableJobUpdate({ ...config, transition: "succeeded" })).toBe(false);
    expect(isRepeatableJobUpdate({ ...config, expectedVersion: 1 })).toBe(false);
    expect(isRepeatableJobUpdate({ ...config, expectedStatus: "running" })).toBe(false);
    expect(isRepeatableJobUpdate({ ...config, auditNote: "Why" })).toBe(false);
  });

  it("treats job-creating and read-only localization steps as repeatable", () => {
    expect(isRepeatableVisualWorkflowAction("action.machine_translate")).toBe(true);
    expect(isRepeatableVisualWorkflowAction("action.create_translation_job")).toBe(true);
    expect(isRepeatableVisualWorkflowAction("action.create_task")).toBe(true);
    expect(isRepeatableVisualWorkflowAction("action.check_progress")).toBe(true);
    expect(isRepeatableVisualWorkflowAction("action.crowdin_check_progress")).toBe(true);
  });

  it("does not treat QA as repeatable because each run claims a new scan", () => {
    expect(isRepeatableVisualWorkflowAction("action.run_qa")).toBe(false);
    expect(isExternalVisualWorkflowNode("action.run_qa")).toBe(true);
  });

  it("requires acknowledgement before retrying a QA step", () => {
    const qaNode = {
      id: "qa",
      type: "action.run_qa" as const,
      config: createDefaultConfig("action.run_qa"),
    };
    expect(retryBodyRequiresDuplicateAcknowledgement([qaNode], ["qa"])).toBe(true);
  });
});

describe("shouldReuseCompletedNodeRun", () => {
  const resumedRetryBodyNodeIds = new Set(["create", "process"]);

  it("reuses completed body runs within the same retry attempt after a mid-body yield", () => {
    expect(
      shouldReuseCompletedNodeRun({
        nodeId: "create",
        retryRegionAttempt: 1,
        resumedRetryBodyNodeIds,
        resumeAttempt: 1,
      }),
    ).toBe(true);
  });

  it("reuses a first-time body node run during the resumed retry attempt even when node-run attempt is 1", () => {
    expect(
      shouldReuseCompletedNodeRun({
        nodeId: "process",
        retryRegionAttempt: 2,
        resumedRetryBodyNodeIds,
        resumeAttempt: 2,
      }),
    ).toBe(true);
  });

  it("does not reuse earlier attempt body runs after a retry_backoff wake", () => {
    expect(
      shouldReuseCompletedNodeRun({
        nodeId: "create",
        retryRegionAttempt: 1,
        resumedRetryBodyNodeIds,
        resumeAttempt: 2,
      }),
    ).toBe(false);
  });

  it("still reuses completed nodes outside the resumed retry body", () => {
    expect(
      shouldReuseCompletedNodeRun({
        nodeId: "setup",
        retryRegionAttempt: 1,
        resumedRetryBodyNodeIds,
        resumeAttempt: 2,
      }),
    ).toBe(true);
  });

  it("still reuses an earlier retry region body after a later retry wakes", () => {
    const secondRetryBodyOnly = new Set(["process"]);
    expect(
      shouldReuseCompletedNodeRun({
        nodeId: "legacy",
        retryRegionAttempt: 1,
        resumedRetryBodyNodeIds: secondRetryBodyOnly,
        resumeAttempt: 2,
      }),
    ).toBe(true);
  });

  it("reuses completed runs when there is no retry resume state", () => {
    expect(
      shouldReuseCompletedNodeRun({
        nodeId: "create",
        retryRegionAttempt: 1,
        resumedRetryBodyNodeIds,
        resumeAttempt: null,
      }),
    ).toBe(true);
  });
});
