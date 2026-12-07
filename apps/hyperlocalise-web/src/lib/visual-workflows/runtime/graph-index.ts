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
import { isTriggerType } from "../catalog/node-catalog";
import { VISUAL_DECIDE_UNCERTAIN_HANDLE } from "../schema/decide-config";
import type {
  CanonicalVisualWorkflowEdge,
  CanonicalVisualWorkflowNode,
  VisualCatalogType,
  VisualWorkflowDefinition,
  VisualWorkflowV3Definition,
  VisualWorkflowV3Edge,
} from "../schema/types";

export type VisualWorkflowGraphIndex = {
  nodesById: Map<string, CanonicalVisualWorkflowNode>;
  outgoingByNodeId: Map<string, CanonicalVisualWorkflowEdge[]>;
  incomingCountByNodeId: Map<string, number>;
  triggerNodeId: string;
};

export function buildVisualWorkflowGraphIndex(
  definition: VisualWorkflowDefinition,
): VisualWorkflowGraphIndex | null {
  const nodesById = new Map(definition.nodes.map((node) => [node.id, node]));
  const outgoingByNodeId = new Map<string, CanonicalVisualWorkflowEdge[]>();
  const incomingCountByNodeId = new Map<string, number>();

  for (const node of definition.nodes) {
    outgoingByNodeId.set(node.id, []);
    incomingCountByNodeId.set(node.id, 0);
  }

  for (const edge of definition.edges) {
    if (!nodesById.has(edge.source) || !nodesById.has(edge.target)) {
      continue;
    }
    outgoingByNodeId.get(edge.source)?.push(edge);
    incomingCountByNodeId.set(edge.target, (incomingCountByNodeId.get(edge.target) ?? 0) + 1);
  }

  const triggers = definition.nodes.filter((node) => isTriggerType(node.type));
  if (triggers.length !== 1) {
    return null;
  }

  return {
    nodesById,
    outgoingByNodeId,
    incomingCountByNodeId,
    triggerNodeId: triggers[0]!.id,
  };
}

export function buildVisualWorkflowV3GraphIndex(
  definition: VisualWorkflowV3Definition,
): VisualWorkflowV3GraphIndex | null {
  const nodesById = new Map(definition.nodes.map((node) => [node.id, node]));

  const outgoingByNodeId = new Map<string, VisualWorkflowV3ExecutionEdge[]>();

  const incomingCountByNodeId = new Map<string, number>();

  for (const node of definition.nodes) {
    outgoingByNodeId.set(node.id, []);
    incomingCountByNodeId.set(node.id, 0);
  }

  for (const edge of definition.edges) {
    if (edge.kind !== "execution") {
      continue;
    }

    if (!nodesById.has(edge.source) || !nodesById.has(edge.target)) {
      continue;
    }

    outgoingByNodeId.get(edge.source)?.push(edge);

    incomingCountByNodeId.set(edge.target, (incomingCountByNodeId.get(edge.target) ?? 0) + 1);
  }

  const triggers = definition.nodes.filter((node) => isTriggerType(node.type));

  if (triggers.length !== 1) {
    return null;
  }

  return {
    nodesById,
    outgoingByNodeId,
    incomingCountByNodeId,
    triggerNodeId: triggers[0]!.id,
  };
}

type VisualWorkflowV3ExecutionEdge = Extract<VisualWorkflowV3Edge, { kind: "execution" }>;

export type VisualWorkflowV3GraphIndex = {
  nodesById: Map<string, CanonicalVisualWorkflowNode>;
  outgoingByNodeId: Map<string, VisualWorkflowV3ExecutionEdge[]>;
  incomingCountByNodeId: Map<string, number>;
  triggerNodeId: string;
};

export function selectNextEdges(input: {
  nodeType: VisualCatalogType;
  branchResult: boolean | null;
  switchCase: string | null;
  useErrorBranch: boolean;
  outgoing: readonly CanonicalVisualWorkflowEdge[];
  sequenceOutputIds?: readonly string[];
}): CanonicalVisualWorkflowEdge[] {
  if (input.useErrorBranch) {
    return input.outgoing.filter((edge) => edge.sourceHandle === "error");
  }

  if (input.nodeType === "flow.human_approval") {
    if (!input.switchCase) {
      return [];
    }

    return input.outgoing.filter((edge) => edge.sourceHandle === input.switchCase);
  }

  if (
    [
      "logic.json_parse",
      "logic.json_stringify",
      "logic.schema_validate",
      "action.file_read",
      "action.file_write",
      "action.file_convert",
    ].includes(input.nodeType)
  ) {
    const handle = input.switchCase ?? "success";
    return input.outgoing.filter((edge) => edge.sourceHandle === handle);
  }

  // A branching Decide node names its handle. One that does not branch leaves by success; a
  // branching one with no answer (it failed and continued) takes Uncertain, never every branch.
  if (input.nodeType === "ai.decide") {
    if (input.switchCase) {
      return input.outgoing.filter((edge) => edge.sourceHandle === input.switchCase);
    }
    const success = input.outgoing.filter(
      (edge) => edge.sourceHandle === null || edge.sourceHandle === "success",
    );
    return success.length > 0
      ? success
      : input.outgoing.filter((edge) => edge.sourceHandle === VISUAL_DECIDE_UNCERTAIN_HANDLE);
  }

  if (input.nodeType === "logic.if") {
    const handle = input.branchResult ? "true" : "false";
    return input.outgoing.filter((edge) => edge.sourceHandle === handle);
  }

  if (input.nodeType === "logic.switch") {
    const handle = input.switchCase ?? "default";
    const matched = input.outgoing.filter((edge) => edge.sourceHandle === handle);
    if (matched.length > 0) {
      return matched;
    }
    return input.outgoing.filter((edge) => edge.sourceHandle === "default");
  }

  if (input.nodeType === "logic.sequence") {
    const outputOrder = new Map(
      (input.sequenceOutputIds ?? []).map((outputId, index) => [outputId, index]),
    );

    return input.outgoing
      .filter((edge) => edge.sourceHandle !== null && outputOrder.has(edge.sourceHandle))
      .map((edge, edgeIndex) => ({
        edge,
        edgeIndex,
        outputIndex: outputOrder.get(edge.sourceHandle!)!,
      }))
      .toSorted(
        (left, right) => left.outputIndex - right.outputIndex || left.edgeIndex - right.edgeIndex,
      )
      .map(({ edge }) => edge);
  }

  const successEdges = input.outgoing.filter((edge) => edge.sourceHandle !== "error");
  if (successEdges.length <= 1) {
    return [...successEdges];
  }

  return [...successEdges].toSorted((left, right) => left.target.localeCompare(right.target));
}
