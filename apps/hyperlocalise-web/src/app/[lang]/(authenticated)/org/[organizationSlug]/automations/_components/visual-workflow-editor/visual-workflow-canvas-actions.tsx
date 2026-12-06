"use client";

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
import { createContext, useContext, useMemo, type ReactNode } from "react";

export type VisualWorkflowAddFrom = {
  nodeId: string;
  handleId?: string;
  handleType?: "source" | "target";
};

export type VisualWorkflowInsertOnEdge = {
  edgeId: string;
  client: { x: number; y: number };
  position: { x: number; y: number };
};

const NO_NODE_IDS: ReadonlySet<string> = new Set();
const NO_NAMES: ReadonlyMap<string, string> = new Map();

const VisualWorkflowCanvasActionsContext = createContext<{
  onAddFromNode: (from: VisualWorkflowAddFrom) => void;
  onInsertOnEdge?: (insert: VisualWorkflowInsertOnEdge) => void;
  onDuplicateNode?: (nodeId: string) => void;
  issueNodeIds: ReadonlySet<string>;
  freshNodeIds: ReadonlySet<string>;
  pointedNodeId: string | null;
  realNodeIds: ReadonlySet<string>;
  projectNames: ReadonlyMap<string, string>;
  memberNames: ReadonlyMap<string, string>;
  languageGroupNames: ReadonlyMap<string, string>;
} | null>(null);

export function VisualWorkflowCanvasActionsProvider({
  onAddFromNode,
  onInsertOnEdge,
  onDuplicateNode,
  issueNodeIds = NO_NODE_IDS,
  freshNodeIds = NO_NODE_IDS,
  pointedNodeId = null,
  realNodeIds = NO_NODE_IDS,
  projectNames = NO_NAMES,
  memberNames = NO_NAMES,
  languageGroupNames = NO_NAMES,
  children,
}: {
  onAddFromNode: (from: VisualWorkflowAddFrom) => void;
  onInsertOnEdge?: (insert: VisualWorkflowInsertOnEdge) => void;
  /** Copies one step beside itself. Without it, a selected step shows no toolbar. */
  onDuplicateNode?: (nodeId: string) => void;
  /** The steps a validation issue is about, which the canvas marks. */
  issueNodeIds?: ReadonlySet<string>;
  /** The steps that appeared or were changed and have not been selected since, which the canvas marks. */
  freshNodeIds?: ReadonlySet<string>;
  /** The step a value under the pointer in the settings panel comes from, which the canvas marks. */
  pointedNodeId?: string | null;
  /** The steps a test run runs for real instead of using their test data, which the canvas marks. */
  realNodeIds?: ReadonlySet<string>;
  /** Project names by id, so a step's card names its project. */
  projectNames?: ReadonlyMap<string, string>;
  /** Member names by WorkOS user id, so a step's card names its people. */
  memberNames?: ReadonlyMap<string, string>;
  /** Language group names by id, so a step's card names its language group. */
  languageGroupNames?: ReadonlyMap<string, string>;
  children: ReactNode;
}) {
  // Every step card reads this context, so a new object on each render would re-render them all.
  // Callers keep the props stable for this to hold.
  const value = useMemo(
    () => ({
      onAddFromNode,
      onInsertOnEdge,
      onDuplicateNode,
      issueNodeIds,
      freshNodeIds,
      pointedNodeId,
      realNodeIds,
      projectNames,
      memberNames,
      languageGroupNames,
    }),
    [
      onAddFromNode,
      onInsertOnEdge,
      onDuplicateNode,
      issueNodeIds,
      freshNodeIds,
      pointedNodeId,
      realNodeIds,
      projectNames,
      memberNames,
      languageGroupNames,
    ],
  );
  return (
    <VisualWorkflowCanvasActionsContext.Provider value={value}>
      {children}
    </VisualWorkflowCanvasActionsContext.Provider>
  );
}

export function useVisualWorkflowCanvasActions() {
  const value = useContext(VisualWorkflowCanvasActionsContext);
  if (!value) {
    throw new Error("Visual workflow canvas actions are unavailable");
  }
  return value;
}

/**
 * Whether every step shows its data ports and every data wire is drawn. Off, only the selected
 * step's ports and the wires that touch it show.
 */
export const VisualWorkflowWiringContext = createContext(false);

export function useVisualWorkflowShowWiring() {
  return useContext(VisualWorkflowWiringContext);
}
