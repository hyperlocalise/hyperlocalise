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
import { executeVisualWorkflowNode } from "./execute-node";
import {
  getVisualWorkflowGraphIndex,
  runVisualWorkflowInterpreter as runVisualWorkflowInterpreterCore,
  type VisualWorkflowGraphIndex,
  type VisualWorkflowInterpreterExecuteNode,
  type VisualWorkflowInterpreterNodeUpdate,
  type VisualWorkflowInterpreterResult,
} from "./interpreter";
import type { VisualWorkflowDefinition } from "../schema/types";
import type { RetryResumeState } from "./retry-delay";
import type { WaitResumeState } from "./wait-schedule";
import type { MergeResumeState } from "./merge-timeout";

export type {
  VisualWorkflowGraphIndex,
  VisualWorkflowInterpreterExecuteNode,
  VisualWorkflowInterpreterNodeUpdate,
  VisualWorkflowInterpreterResult,
};

export { getVisualWorkflowGraphIndex };

export async function runVisualWorkflowInterpreter(input: {
  definition: VisualWorkflowDefinition;
  organizationId: string;
  triggerInput?: Record<string, unknown>;
  executeNode?: VisualWorkflowInterpreterExecuteNode;
  onNodeUpdate?: (update: VisualWorkflowInterpreterNodeUpdate) => Promise<void> | void;
  onNodeException?: (error: unknown, node: { nodeId: string; iteration?: number }) => void;
  signal?: AbortSignal;
  shouldCancel?: () => Promise<boolean>;
  mockMode?: boolean;
  retryBackoff?: RetryResumeState | null;
  waitResume?: WaitResumeState | null;
  mergeResume?: MergeResumeState | null;
}): Promise<VisualWorkflowInterpreterResult> {
  return runVisualWorkflowInterpreterCore({
    ...input,
    executeNode:
      input.executeNode ?? ((args) => executeVisualWorkflowNode({ ...args, inputsResolved: true })),
  });
}
