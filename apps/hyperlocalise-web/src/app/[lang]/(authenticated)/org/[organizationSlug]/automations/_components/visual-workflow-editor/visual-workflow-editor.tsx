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
import {
  EdgeChangeset,
  NodeChangeset,
  type Connection,
  type OnSelectionChangeParams,
} from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { runPlaygroundWorkflow } from "@/lib/visual-workflows/preview/playground-run";
import {
  createDefaultConfig,
  getVisualNodeDimensions,
  isTriggerType,
} from "@/lib/visual-workflows/catalog/node-catalog";
import {
  applyVisualWorkflowGraphConnection,
  applyNodeConfigUpdate,
  reconcileFlowBodyMembership,
  removeVisualWorkflowNode,
  replaceVisualWorkflowNodeType,
  reconnectVisualWorkflowGraphConnection,
} from "@/lib/visual-workflows/editor/visual-workflow-editor-graph";
import { visualWorkflowDefinitionsEqual } from "@/lib/visual-workflows/editor/visual-workflow-definition-equality";
import { markFreshVisualWorkflowSteps } from "@/lib/visual-workflows/editor/visual-workflow-fresh-steps";
import {
  nextVisualWorkflowNodeId,
  reservedVisualWorkflowNodeIds,
} from "@/lib/visual-workflows/editor/visual-workflow-node-id";
import type { VisualWorkflowAddIntent } from "@/lib/visual-workflows/editor/visual-workflow-add-from";
import {
  connectNewVisualWorkflowNode,
  duplicateVisualWorkflowSelection,
  pasteVisualWorkflowClipboard,
} from "@/lib/visual-workflows/editor/visual-workflow-add-node";
import {
  listCompatibleVisualWorkflowNodeTypes,
  listSpliceCompatibleVisualWorkflowNodeTypes,
} from "@/lib/visual-workflows/editor/visual-workflow-compatible-nodes";
import { placeNewVisualWorkflowNode } from "@/lib/visual-workflows/editor/visual-workflow-node-placement";
import {
  isVisualWorkflowGraphEqual,
  isVisualWorkflowUndoStepOutOfSight,
  visualWorkflowUndoStackOptions,
  type VisualWorkflowGraph,
  type VisualWorkflowGraphChange,
} from "@/lib/visual-workflows/editor/visual-workflow-undo";
import { visualWorkflowDemoDraft } from "@/lib/visual-workflows/fixtures/demo-draft";
import { toVisualWorkflowV3Definition } from "@/lib/visual-workflows/schema/serializers";
import type {
  MockNodeRunStatus,
  VisualCatalogType,
  VisualNodeConfig,
  VisualWorkflowV3Definition,
  VisualWorkflowEditorState,
  VisualWorkflowRfEdge,
  VisualWorkflowRfNode,
} from "@/lib/visual-workflows/schema/types";
import type { VisualWorkflowStatus } from "@/lib/visual-workflows/visual-workflow-types";
import type { UndoOrigin } from "@/lib/undo-stack/undo-stack";
import { useUndoShortcuts } from "@/lib/undo-stack/use-undo-shortcuts";
import { useStableSet } from "@/hooks/use-stable-set";
import { useUndoStack } from "@/lib/undo-stack/use-undo-stack";
import { validateVisualWorkflowV3Definition } from "@/lib/visual-workflows/validation/validate-workflow-v3";
import {
  EMPTY_VISUAL_WORKFLOW_TEST_SETUP,
  buildTestRunData,
  canRunForReal,
  findMissingTestValues,
  findRealStepsFedByTestData,
  pruneTestSetup,
  realTestNodeIds,
  testDataFromRun,
  testFailureOf,
  type VisualWorkflowTestFailure,
  type VisualWorkflowTestSetup,
} from "@/lib/visual-workflows/editor/visual-workflow-test-data";

import {
  VisualWorkflowCanvas,
  type VisualWorkflowViewCenterReader,
} from "./visual-workflow-canvas";
import {
  VisualWorkflowCanvasActionsProvider,
  type VisualWorkflowAddFrom,
  type VisualWorkflowInsertOnEdge,
} from "./visual-workflow-canvas-actions";
import { VisualWorkflowChrome } from "./visual-workflow-chrome";
import {
  redactWorkflowSnapshot,
  collectWorkflowSecrets,
} from "@/lib/visual-workflows/runtime/snapshots";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useCopy } from "@/components/ui/use-copy";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SlidersHorizontalIcon } from "@phosphor-icons/react";
import { VisualWorkflowConfigPanel, type StepSettingsTab } from "./visual-workflow-config-panel";
import { visualWorkflowNodeTitleMessage } from "./visual-workflow-node-picker";
import { VisualWorkflowEditorPanel } from "./visual-workflow-editor-panel";
import { VisualWorkflowExecutionsPanel } from "./visual-workflow-executions-panel";
import { VisualWorkflowSetupChecklist } from "./visual-workflow-issue-list";
import {
  VisualWorkflowRealTestDialog,
  type RealTestStep,
} from "./visual-workflow-real-test-dialog";
import { visualWorkflowEditorMessages as messages } from "./visual-workflow-editor.messages";
import {
  VisualWorkflowContextPicker,
  type VisualWorkflowContextPickerState,
} from "./visual-workflow-context-picker";
import { VisualWorkflowNodePicker } from "./visual-workflow-node-picker";
import { withDefaultWorkScope } from "./work-what";
import {
  useVisualWorkflowUndoNotice,
  VisualWorkflowUndoRedoButtons,
  type VisualWorkflowUndoStep,
} from "./visual-workflow-undo-buttons";
import { VisualWorkflowUnfinishedTestNotice } from "./visual-workflow-unfinished-test-notice";
import type { AutomationAssistantApi } from "../automation-assistant-api";
import { AutomationAssistantSidePanel } from "../automation-assistant-panel";
import { useAssistantUndoSteps } from "@/packages/automations/editing-automations/assistant-undo-steps";
import { AutomationAssistantVisualWorkflowProvider } from "../automation-assistant-visual-workflow-provider";
import { useAutomationPowerShortcuts } from "../use-automation-power-shortcuts";
import type { VisualWorkflowsApi } from "../visual-workflows-api";

const NO_FRESH_STEPS: ReadonlySet<string> = new Set();
/** Below this much room the canvas would be too narrow beside the assistant, so it is a sheet. */
const ASSISTANT_SIDE_BY_SIDE_MIN_WIDTH_PX = 1200;

export function VisualWorkflowEditor({
  initialNodes = [],
  initialEdges = [],
  initialName,
  previewMode = false,
  playgroundMode = false,
  sampleDraft,
  initialTestSetup,
  initialRunId,
  onSave,
  actionsFailure,
  isSaving = false,
  savedLabel,
  statusMark,
  savedDefinition,
  savedTestSetup,
  onUnsavedChangesChange,
  organizationSlug,
  visualWorkflowId,
  visualWorkflowsApi,
  workflowStatus = "draft",
  onStatusChange,
  statusUpdating = false,
  onDelete,
  isDeleting = false,
  assistantEnabled = false,
  assistantApi,
  projectName = null,
  projectNames,
  memberNames,
  languageGroupNames,
}: {
  initialNodes?: VisualWorkflowRfNode[];
  initialEdges?: VisualWorkflowRfEdge[];
  initialName?: string;
  previewMode?: boolean;
  playgroundMode?: boolean;
  sampleDraft?: VisualWorkflowEditorState;
  /** The test data and test run choices saved with the draft. */
  initialTestSetup?: VisualWorkflowTestSetup;
  /** The run to start on, in place of the canvas. */
  initialRunId?: string;
  /** Says that saving, publishing or pausing failed, under the header. */
  actionsFailure?: ReactNode;
  onSave?: (
    definition: VisualWorkflowV3Definition,
    testSetup: VisualWorkflowTestSetup,
  ) => void | Promise<void>;
  isSaving?: boolean;
  /** Said by the Save button just after it saved. */
  savedLabel?: string | null;
  /** Shown in place of the status just after the switch changed it. */
  statusMark?: ReactNode;
  /** The workflow as last saved. With it, the editor reports whether its graph differs from it. */
  savedDefinition?: VisualWorkflowV3Definition;
  /** The test setup as last saved, compared like the graph. */
  savedTestSetup?: VisualWorkflowTestSetup;
  onUnsavedChangesChange?: (hasUnsavedChanges: boolean) => void;
  organizationSlug?: string;
  visualWorkflowId?: string;
  visualWorkflowsApi?: VisualWorkflowsApi;
  onPersistBeforeTest?: (definition: VisualWorkflowV3Definition) => Promise<unknown>;
  workflowStatus?: VisualWorkflowStatus;
  onStatusChange?: (
    active: boolean,
    definition: VisualWorkflowV3Definition,
  ) => void | Promise<void>;
  statusUpdating?: boolean;
  onDelete?: () => void;
  isDeleting?: boolean;
  /** Offers the automation assistant on a saved workflow, beside the canvas. */
  assistantEnabled?: boolean;
  /** Display name of the project the workflow is in, for the assistant. */
  projectName?: string | null;
  /** The assistant's calls, in place of the server's, for stories. Must not change. */
  assistantApi?: AutomationAssistantApi;
  /** Project names by id, so step cards name their project. */
  projectNames?: ReadonlyMap<string, string>;
  /** Member names by WorkOS user id, so step cards name their people. */
  memberNames?: ReadonlyMap<string, string>;
  /** Language group names by id, so step cards name their language group. */
  languageGroupNames?: ReadonlyMap<string, string>;
}) {
  // Each step's test data and test run choices; kept out of the steps, so editing them is no undo
  // step. They are saved with the draft.
  const [testSetup, setTestSetup] = useState<VisualWorkflowTestSetup>(
    initialTestSetup ?? EMPTY_VISUAL_WORKFLOW_TEST_SETUP,
  );
  const testData = testSetup.data;
  // Only a test run on the server can call out, so only there can a step run for real.
  const canTestForReal = Boolean(organizationSlug && visualWorkflowId && visualWorkflowsApi);
  const effectiveTestSetup = useMemo(
    () => (canTestForReal ? testSetup : { ...testSetup, realNodeIds: [] }),
    [canTestForReal, testSetup],
  );
  const [realTestSteps, setRealTestSteps] = useState<RealTestStep[]>([]);
  const [requestedTab, setRequestedTab] = useState<{ tab: StepSettingsTab; key: number }>();
  // The step a value under the pointer in the settings panel comes from, marked on the canvas.
  const [pointedNodeId, setPointedNodeId] = useState<string | null>(null);
  const intl = useIntl();
  const [activeTab, setActiveTab] = useState<"editor" | "executions">(
    initialRunId ? "executions" : "editor",
  );
  const [selectedRunId, setSelectedRunId] = useState<string | null>(initialRunId ?? null);
  // Every change to the graph, by hand or by the assistant, is a step on this one stack.
  const history = useUndoStack<VisualWorkflowGraph, VisualWorkflowGraphChange>(
    {
      name: initialName ?? intl.formatMessage(messages.untitledName),
      nodes: initialNodes,
      edges: initialEdges,
    },
    visualWorkflowUndoStackOptions,
  );
  const { name, nodes, edges } = history.form;
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [focusNode, setFocusNode] = useState<{ nodeId: string } | null>(null);
  const [panelMode, setPanelMode] = useState<"picker" | "config">("picker");
  const [addFrom, setAddFrom] = useState<VisualWorkflowAddFrom | null>(null);
  const [contextPicker, setContextPicker] = useState<VisualWorkflowContextPickerState | null>(null);
  const subgraphClipboardRef = useRef<{
    nodes: VisualWorkflowRfNode[];
    edges: VisualWorkflowRfEdge[];
  } | null>(null);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
  const { copied, copy } = useCopy();
  const [isRunning, setIsRunning] = useState(false);
  const runAbortRef = useRef<AbortController | null>(null);
  useEffect(() => () => runAbortRef.current?.abort(), []);
  const viewCenterRef = useRef<VisualWorkflowViewCenterReader | null>(null);
  const fitViewRef = useRef<(() => void) | null>(null);
  // The graph as of the latest change, so changes made in one event build on each other before
  // the next render.
  const graphRef = useRef(history.form);
  graphRef.current = history.form;
  const historyRef = useRef(history);
  historyRef.current = history;
  const selectedNodeIdRef = useRef(selectedNodeId);
  selectedNodeIdRef.current = selectedNodeId;
  useEffect(() => {
    setPointedNodeId(null);
  }, [selectedNodeId]);
  // The graph as it was when a drag began, so the drop records one step from there.
  const dragStartRef = useRef<VisualWorkflowGraph | null>(null);
  const undoNotice = useVisualWorkflowUndoNotice();
  const undoNoticeRef = useRef(undoNotice);
  undoNoticeRef.current = undoNotice;

  /** Records a step. */
  const commit = useCallback(
    (next: VisualWorkflowGraph, meta?: { origin?: UndoOrigin; group?: string }) => {
      const previous = graphRef.current;
      graphRef.current = next;
      historyRef.current.change(next, meta);
      // A recorded step clears the redo stack, so a notice offering the way back no longer applies.
      if (!isVisualWorkflowGraphEqual(previous, next)) {
        undoNoticeRef.current.dismiss();
      }
    },
    [],
  );
  /** Sets the graph without a step: a drag in progress, a selection, a run marker. */
  const place = useCallback((next: VisualWorkflowGraph) => {
    graphRef.current = next;
    historyRef.current.replace(next);
  }, []);
  // Steps that appeared or were changed, and have not been selected since, which the canvas marks.
  const [freshNodeIds, setFreshNodeIds] = useState<ReadonlySet<string>>(NO_FRESH_STEPS);
  const seenNodesRef = useRef(nodes);
  useEffect(() => {
    const previous = seenNodesRef.current;
    seenNodesRef.current = nodes;
    setFreshNodeIds((marked) =>
      markFreshVisualWorkflowSteps({ marked, previous, next: nodes, selectedNodeId }),
    );
  }, [nodes, selectedNodeId]);
  /** Sets the graph and forgets every step. */
  const load = useCallback((next: VisualWorkflowGraph) => {
    graphRef.current = next;
    // A whole workflow put in place is not new step by step.
    seenNodesRef.current = next.nodes;
    historyRef.current.reset(next);
    undoNoticeRef.current.dismiss();
  }, []);
  const setNodes = useCallback(
    (
      update: (current: VisualWorkflowRfNode[]) => VisualWorkflowRfNode[],
      mode: "step" | "quiet" = "step",
    ) => {
      const current = graphRef.current;
      const next = { ...current, nodes: update(current.nodes) };
      if (mode === "step") {
        commit(next);
      } else {
        place(next);
      }
    },
    [commit, place],
  );
  /**
   * Like `setNodes`, for the edges. A change of selection alone is equal under the stack's
   * comparison, so either setter carries it without recording a step.
   */
  const setEdges = useCallback(
    (
      update: (current: VisualWorkflowRfEdge[]) => VisualWorkflowRfEdge[],
      mode: "step" | "quiet" = "step",
    ) => {
      const current = graphRef.current;
      const next = { ...current, edges: update(current.edges) };
      if (mode === "step") {
        commit(next);
      } else {
        place(next);
      }
    },
    [commit, place],
  );
  const setName = useCallback(
    (next: string) => commit({ ...graphRef.current, name: next }),
    [commit],
  );

  /**
   * Puts a step's graph back with the selection as it is now, not as it was then, so an undo
   * neither selects a node of the past nor closes the panel of the node being edited.
   */
  const restore = useCallback(
    (graph: VisualWorkflowGraph) => {
      const selected = selectedNodeIdRef.current;
      place({
        ...graph,
        nodes: graph.nodes.map((node) =>
          (node.selected ?? false) === (node.id === selected)
            ? node
            : { ...node, selected: node.id === selected },
        ),
        edges: graph.edges.map((edge) => (edge.selected ? { ...edge, selected: false } : edge)),
      });
    },
    [place],
  );
  // The step whose settings panel is open; a change to its settings shows there.
  const openNodeIdRef = useRef<string | null>(null);
  openNodeIdRef.current = panelMode === "config" ? selectedNodeId : null;
  // The notice's action runs after later renders, so it reads the callbacks as they are then.
  const undoActionsRef = useRef({ undo: () => {}, redo: () => {} });
  // What the latest undo or redo did, read out where no notice says it.
  const [undoAnnouncement, setUndoAnnouncement] = useState<{ id: number; text: string } | null>(
    null,
  );
  /** Says what an undo or a redo did: in a notice when the page does not show it, else aloud. */
  const reportUndo = useCallback((step: VisualWorkflowUndoStep, direction: "undo" | "redo") => {
    const notice = undoNoticeRef.current;
    if (isVisualWorkflowUndoStepOutOfSight(step, openNodeIdRef.current)) {
      if (direction === "undo") {
        notice.notifyUndo(step, () => undoActionsRef.current.redo());
      } else {
        notice.notifyRedo(step, () => undoActionsRef.current.undo());
      }
      return;
    }
    notice.dismiss();
    const text = direction === "undo" ? notice.undoTitle(step) : notice.redoTitle(step);
    setUndoAnnouncement((current) => ({ id: (current?.id ?? 0) + 1, text }));
  }, []);
  const undoNow = useCallback(() => {
    const step = historyRef.current.undoStep;
    if (!step) {
      return;
    }
    historyRef.current.undo();
    restore(step.before);
    reportUndo(step, "undo");
  }, [reportUndo, restore]);
  const runRedo = useCallback(() => {
    const step = historyRef.current.redoStep;
    if (!step) {
      return;
    }
    historyRef.current.redo();
    restore(step.after);
    reportUndo(step, "redo");
  }, [reportUndo, restore]);
  // The assistant's changes are steps of their own on the same stack, and undoing one asks first.
  const assistantHistoryRef = useRef({
    undoStep: history.undoStep,
    seal: history.seal,
    change: commit,
  });
  assistantHistoryRef.current = { undoStep: history.undoStep, seal: history.seal, change: commit };
  const { runUndo, applyAssistantChange, undoConfirmDialog } = useAssistantUndoSteps(
    assistantHistoryRef,
    undoNow,
  );
  undoActionsRef.current = { undo: runUndo, redo: runRedo };
  /** Takes the assistant's change and brings the last step it added to the middle of the view. */
  const takeAssistantChange = (next: VisualWorkflowGraph, turn: string) => {
    const before = new Set(graphRef.current.nodes.map((node) => node.id));
    applyAssistantChange(next, turn);
    const added = next.nodes.filter((node) => !before.has(node.id)).at(-1);
    if (added) {
      setFocusNode({ nodeId: added.id });
    }
  };
  const { rootRef } = useUndoShortcuts({
    onUndo: runUndo,
    onRedo: runRedo,
    onSeal: history.seal,
  });

  const selectedNode = nodes.find((node) => node.id === selectedNodeId) ?? null;
  const definition = useMemo(
    () => toVisualWorkflowV3Definition({ name, nodes, edges }),
    [edges, name, nodes],
  );
  const issues = useMemo(() => validateVisualWorkflowV3Definition(definition), [definition]);
  const prunedTestSetup = useMemo(
    () =>
      pruneTestSetup(
        testSetup,
        nodes.map((node) => node.id),
      ),
    [nodes, testSetup],
  );
  const hasUnsavedChanges = useMemo(
    () =>
      savedDefinition !== undefined &&
      (!visualWorkflowDefinitionsEqual(savedDefinition, definition) ||
        JSON.stringify(
          pruneTestSetup(
            savedTestSetup ?? EMPTY_VISUAL_WORKFLOW_TEST_SETUP,
            nodes.map((node) => node.id),
          ),
        ) !== JSON.stringify(prunedTestSetup)),
    [definition, nodes, prunedTestSetup, savedDefinition, savedTestSetup],
  );
  useEffect(() => {
    onUnsavedChangesChange?.(hasUnsavedChanges);
  }, [hasUnsavedChanges, onUnsavedChangesChange]);
  // Kept by members, since the issues are rebuilt on every change to the graph, drags included.
  const issueNodeIds = useStableSet(
    useMemo(
      () => new Set(issues.flatMap((issue) => (issue.nodeId ? [issue.nodeId] : []))),
      [issues],
    ),
  );
  const hasTrigger = nodes.some((node) => isTriggerType(node.data.catalogType));
  const showConfig = panelMode === "config" && selectedNode !== null;
  // What the side panel shows, for the canvas's selection handler, which is told of a change of
  // selection after the render that caused it.
  const showConfigRef = useRef(showConfig);
  showConfigRef.current = showConfig;
  const saveDisabled = issues.length > 0;
  const isActive = workflowStatus === "active";

  const onNodesChange = useCallback(
    (changes: NodeChangeset<VisualWorkflowRfNode>) => {
      const current = graphRef.current;
      // A removed node takes its edges with it, in the same step.
      let graph = current;
      for (const change of changes.getByType("remove")) {
        graph = { ...graph, ...removeVisualWorkflowNode(graph.nodes, graph.edges, change.id) };
      }
      const next = {
        ...graph,
        nodes: new NodeChangeset(
          changes.toArray().filter((change) => change.type !== "remove"),
        ).applyTo(graph.nodes),
      };
      const positions = changes.getByType("position");
      if (positions.some((change) => change.dragging)) {
        dragStartRef.current ??= current;
        place(next);
        return;
      }
      // A node settles where it is dropped or where a key nudged it; the rest is selection
      // and measuring.
      if (positions.length === 0 && graph === current) {
        place(next);
        return;
      }
      if (dragStartRef.current) {
        // Back to where the drag began, keeping the selection and measurements made since.
        const flags = new Map(current.nodes.map((node) => [node.id, node]));
        place({
          ...dragStartRef.current,
          nodes: dragStartRef.current.nodes.map((node) => {
            const latest = flags.get(node.id);
            return latest
              ? { ...node, selected: latest.selected, measured: latest.measured }
              : node;
          }),
        });
        dragStartRef.current = null;
      }
      commit(next);
    },
    [commit, place],
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChangeset<VisualWorkflowRfEdge>) => {
      const current = graphRef.current;
      const nextEdges = changes.applyTo(current.edges);
      if (changes.getByType("remove").length === 0) {
        place({ ...current, edges: nextEdges });
        return;
      }
      commit({
        ...current,
        edges: nextEdges,
        nodes: reconcileFlowBodyMembership(current.nodes, nextEdges),
      });
    },
    [commit, place],
  );

  // Deleting from the keyboard is one step for the nodes and their edges together.
  const onBeforeDelete = useCallback(
    async ({
      nodes: doomedNodes,
      edges: doomedEdges,
    }: {
      nodes: VisualWorkflowRfNode[];
      edges: VisualWorkflowRfEdge[];
    }) => {
      let graph = graphRef.current;
      for (const node of doomedNodes) {
        graph = { ...graph, ...removeVisualWorkflowNode(graph.nodes, graph.edges, node.id) };
      }
      const doomedEdgeIds = new Set(doomedEdges.map((edge) => edge.id));
      const edgesLeft = graph.edges.filter((edge) => !doomedEdgeIds.has(edge.id));
      if (edgesLeft.length !== graph.edges.length) {
        graph = {
          ...graph,
          edges: edgesLeft,
          nodes: reconcileFlowBodyMembership(graph.nodes, edgesLeft),
        };
      }
      commit(graph);
      if (doomedNodes.some((node) => node.id === selectedNodeIdRef.current)) {
        setSelectedNodeId(null);
        setPanelMode("picker");
        setAddFrom(null);
      }
      // The graph is already changed, so React Flow has nothing left to delete.
      return false;
    },
    [commit],
  );

  /** Takes away the data wire that feeds a setting of the open step. */
  const onDisconnectInput = useCallback(
    (portId: string) => {
      const current = graphRef.current;
      const nodeId = selectedNodeIdRef.current;
      const edges = current.edges.filter(
        (edge) =>
          !(edge.data?.kind === "data" && edge.target === nodeId && edge.targetHandle === portId),
      );
      if (edges.length === current.edges.length) {
        return;
      }
      commit({ ...current, edges, nodes: reconcileFlowBodyMembership(current.nodes, edges) });
    },
    [commit],
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      const current = graphRef.current;
      commit({
        ...current,
        ...applyVisualWorkflowGraphConnection(current.nodes, current.edges, connection),
      });
    },
    [commit],
  );

  const onReconnect = useCallback(
    (oldEdge: VisualWorkflowRfEdge, connection: Connection) => {
      const current = graphRef.current;
      commit({
        ...current,
        ...reconnectVisualWorkflowGraphConnection(
          current.nodes,
          current.edges,
          oldEdge.id,
          connection,
        ),
      });
    },
    [commit],
  );

  const onSelectionChange = useCallback((params: OnSelectionChangeParams) => {
    const nextId = params.nodes[0]?.id ?? null;
    setSelectedNodeId(nextId);
    if (nextId) {
      setPanelMode("config");
      setAddFrom(null);
      setMobilePanelOpen(true);
      return;
    }
    // A click on the canvas put the step's settings away. When the panel had already moved on to
    // the picker, it stays open.
    if (showConfigRef.current) {
      setMobilePanelOpen(false);
    }
  }, []);

  /** Takes the selection off the canvas, so a click on the same step selects it again. */
  const deselectNodes = useCallback(() => {
    setNodes((current) =>
      current.some((node) => node.selected)
        ? current.map((node) => (node.selected ? { ...node, selected: false } : node))
        : current,
    );
  }, [setNodes]);

  /** Selects a step from outside the canvas, as a click on it would. */
  const selectNode = useCallback(
    (nodeId: string) => {
      setNodes((current) =>
        current.map((node) =>
          (node.selected ?? false) === (node.id === nodeId)
            ? node
            : { ...node, selected: node.id === nodeId },
        ),
      );
      setEdges((current) =>
        current.map((edge) => (edge.selected ? { ...edge, selected: false } : edge)),
      );
      setSelectedNodeId(nodeId);
      setPanelMode("config");
      setAddFrom(null);
      setMobilePanelOpen(true);
    },
    [setEdges, setNodes],
  );

  /** Selects a step and brings it to the middle of the canvas. */
  const showNode = useCallback(
    (nodeId: string) => {
      selectNode(nodeId);
      setFocusNode({ nodeId });
    },
    [selectNode],
  );

  const closeMobilePanel = useCallback(() => {
    setMobilePanelOpen(false);
    setSelectedNodeId(null);
    setPanelMode("picker");
    setAddFrom(null);
    deselectNodes();
  }, [deselectNodes]);

  const openPicker = useCallback(
    (from: VisualWorkflowAddFrom | null = null) => {
      setAddFrom(from);
      setPanelMode("picker");
      setMobilePanelOpen(true);
      if (from) {
        setSelectedNodeId(null);
        deselectNodes();
      }
    },
    [deselectNodes],
  );

  // Every step id the editor has shown, so a deleted step's id is not given to a new step.
  const seenNodeIdsRef = useRef(new Set<string>());
  for (const node of nodes) seenNodeIdsRef.current.add(node.id);
  const testSetupRef = useRef(testSetup);
  testSetupRef.current = testSetup;
  // The same ids for the assistant's new steps, less those on the canvas.
  const reservedNodeIds = useMemo(() => {
    const onCanvas = new Set(nodes.map((node) => node.id));
    return [
      ...reservedVisualWorkflowNodeIds({
        nodes,
        edges,
        setup: testSetup,
        seenNodeIds: seenNodeIdsRef.current,
      }),
    ]
      .filter((id) => !onCanvas.has(id))
      .sort();
  }, [nodes, edges, testSetup]);

  const addNode = useCallback(
    (type: VisualCatalogType, intent?: VisualWorkflowAddIntent | null) => {
      const current = graphRef.current;
      const { nodes: currentNodes, edges: currentEdges } = current;
      const resolved: VisualWorkflowAddIntent | null =
        intent ?? (addFrom ? { from: addFrom } : null);
      const id = nextVisualWorkflowNodeId(
        type,
        currentNodes,
        reservedVisualWorkflowNodeIds({
          nodes: currentNodes,
          edges: currentEdges,
          setup: testSetupRef.current,
          seenNodeIds: seenNodeIdsRef.current,
        }),
      );
      const source = resolved?.from
        ? currentNodes.find((node) => node.id === resolved.from?.nodeId)
        : undefined;
      // A work step added here starts with a What line; the catalog's default keeps the single
      // file and language boxes that workflows made elsewhere rely on.
      const config = withDefaultWorkScope(createDefaultConfig(type));
      const size = getVisualNodeDimensions(type, config);
      const position = placeNewVisualWorkflowNode({
        nodes: currentNodes,
        source: resolved?.position ? undefined : source,
        handleId: resolved?.from?.handleId,
        position: resolved?.position,
        viewCenter: viewCenterRef.current?.() ?? null,
        size,
      });

      // The new step is selected, as a click on it would leave it.
      const nextNode: VisualWorkflowRfNode = {
        id,
        type,
        position,
        selected: true,
        ...size,
        data: {
          catalogType: type,
          config,
          runStatus: "idle",
        },
      };
      const otherNodes = currentNodes.map((node) =>
        node.selected ? { ...node, selected: false } : node,
      );
      const otherEdges = currentEdges.map((edge) =>
        edge.selected ? { ...edge, selected: false } : edge,
      );
      const nextNodes = [...otherNodes, nextNode];
      const shouldConnect =
        Boolean(resolved?.from || resolved?.spliceEdgeId) && !isTriggerType(type);

      commit({
        ...current,
        ...(shouldConnect && resolved
          ? connectNewVisualWorkflowNode(nextNodes, otherEdges, id, resolved)
          : { nodes: nextNodes, edges: otherEdges }),
      });
      setAddFrom(null);
      setContextPicker(null);
      setSelectedNodeId(id);
      setPanelMode("config");
      setMobilePanelOpen(true);
    },
    [addFrom, commit],
  );

  const openContextPicker = useCallback(
    (input: { intent: VisualWorkflowAddIntent; client: { x: number; y: number } }) => {
      const graph = graphRef.current;
      const allowedTypes = input.intent.spliceEdgeId
        ? listSpliceCompatibleVisualWorkflowNodeTypes()
        : input.intent.from
          ? listCompatibleVisualWorkflowNodeTypes({
              nodes: graph.nodes,
              edges: graph.edges,
              from: input.intent.from,
            })
          : undefined;
      setAddFrom(null);
      setContextPicker({ ...input, allowedTypes });
    },
    [],
  );

  const pasteSubgraph = useCallback(
    (clipboard: { nodes: VisualWorkflowRfNode[]; edges: VisualWorkflowRfEdge[] }) => {
      const current = graphRef.current;
      const result = pasteVisualWorkflowClipboard({
        nodes: current.nodes,
        edges: current.edges,
        clipboard,
        nextId: (type, taken) =>
          nextVisualWorkflowNodeId(
            type,
            taken,
            reservedVisualWorkflowNodeIds({
              nodes: current.nodes,
              edges: current.edges,
              setup: testSetupRef.current,
              seenNodeIds: seenNodeIdsRef.current,
            }),
          ),
      });
      commit({ ...current, nodes: result.nodes, edges: result.edges });
      const lastId = result.pastedIds.at(-1);
      if (lastId) {
        setSelectedNodeId(lastId);
        setPanelMode("config");
      }
    },
    [commit],
  );

  const duplicateNodes = useCallback(
    (selectedIds: ReadonlySet<string>) => {
      if (selectedIds.size === 0) {
        return;
      }
      const current = graphRef.current;
      const result = duplicateVisualWorkflowSelection({
        nodes: current.nodes,
        edges: current.edges,
        selectedIds,
        nextId: (type, taken) =>
          nextVisualWorkflowNodeId(
            type,
            taken,
            reservedVisualWorkflowNodeIds({
              nodes: current.nodes,
              edges: current.edges,
              setup: testSetupRef.current,
              seenNodeIds: seenNodeIdsRef.current,
            }),
          ),
      });
      commit({ ...current, nodes: result.nodes, edges: result.edges });
      const lastId = result.pastedIds.at(-1);
      if (lastId) {
        setSelectedNodeId(lastId);
        setPanelMode("config");
      }
    },
    [commit],
  );

  /** The id a step added by an editor action takes, clear of every id the workflow still knows. */
  const nextEditorNodeId = useCallback(
    (type: VisualCatalogType, taken: readonly Pick<VisualWorkflowRfNode, "id">[]) => {
      const current = graphRef.current;
      return nextVisualWorkflowNodeId(
        type,
        taken,
        reservedVisualWorkflowNodeIds({
          nodes: current.nodes,
          edges: current.edges,
          setup: testSetupRef.current,
          seenNodeIds: seenNodeIdsRef.current,
        }),
      );
    },
    [],
  );

  /** Swaps steps for others in one undo step, as Expand into steps and Save as job template do. */
  const replaceGraph = useCallback(
    (next: { nodes: VisualWorkflowRfNode[]; edges: VisualWorkflowRfEdge[] }, selectId: string) => {
      commit({ ...graphRef.current, nodes: next.nodes, edges: next.edges });
      setSelectedNodeId(selectId);
      setPanelMode("config");
    },
    [commit],
  );

  const duplicateSelection = useCallback(() => {
    const selectedIds = new Set(
      graphRef.current.nodes.filter((node) => node.selected).map((node) => node.id),
    );
    if (selectedIds.size === 0 && selectedNodeId) {
      selectedIds.add(selectedNodeId);
    }
    duplicateNodes(selectedIds);
  }, [duplicateNodes, selectedNodeId]);

  const insertOnEdge = useCallback(
    ({ edgeId, client, position }: VisualWorkflowInsertOnEdge) =>
      openContextPicker({ client, intent: { spliceEdgeId: edgeId, position } }),
    [openContextPicker],
  );

  const duplicateNode = useCallback(
    (nodeId: string) => duplicateNodes(new Set([nodeId])),
    [duplicateNodes],
  );

  const copySelection = useCallback(() => {
    const current = graphRef.current;
    const selectedIds = new Set(
      current.nodes.filter((node) => node.selected).map((node) => node.id),
    );
    if (selectedIds.size === 0 && selectedNodeId) {
      selectedIds.add(selectedNodeId);
    }
    if (selectedIds.size === 0) {
      return;
    }
    subgraphClipboardRef.current = {
      nodes: current.nodes.filter((node) => selectedIds.has(node.id)),
      edges: current.edges.filter(
        (edge) => selectedIds.has(edge.source) && selectedIds.has(edge.target),
      ),
    };
  }, [selectedNodeId]);

  const pasteSelection = useCallback(() => {
    const clipboard = subgraphClipboardRef.current;
    if (!clipboard) {
      return;
    }
    pasteSubgraph(clipboard);
  }, [pasteSubgraph]);

  const onChangeConfig = useCallback(
    (config: VisualNodeConfig) => {
      if (!selectedNodeId) {
        return;
      }
      const current = graphRef.current;
      commit({
        ...current,
        ...applyNodeConfigUpdate(current.nodes, current.edges, selectedNodeId, config),
      });
    },
    [commit, selectedNodeId],
  );

  const onChangeNodeType = useCallback(
    (type: VisualCatalogType) => {
      if (!selectedNodeId) {
        return;
      }
      setNodes((current) =>
        current.map((node) =>
          node.id === selectedNodeId ? replaceVisualWorkflowNodeType(node, type) : node,
        ),
      );
    },
    [selectedNodeId, setNodes],
  );

  const onDeleteNode = useCallback(() => {
    if (!selectedNodeId) {
      return;
    }
    const current = graphRef.current;
    commit({
      ...current,
      ...removeVisualWorkflowNode(current.nodes, current.edges, selectedNodeId),
    });
    setSelectedNodeId(null);
    setPanelMode("picker");
    setAddFrom(null);
  }, [commit, selectedNodeId]);

  const setNodeOutputSnapshot = useCallback(
    (
      nodeId: string,
      output: Record<string, unknown> | null,
      error: Record<string, unknown> | null,
    ) => {
      setNodes(
        (current) =>
          current.map((node) =>
            node.id === nodeId
              ? {
                  ...node,
                  data: {
                    ...node.data,
                    lastOutput: output,
                    lastError: error,
                  },
                }
              : node,
          ),
        "quiet",
      );
    },
    [setNodes],
  );

  const setRunStatus = useCallback(
    (nodeId: string, status: MockNodeRunStatus) => {
      setNodes(
        (current) =>
          current.map((node) =>
            node.id === nodeId ? { ...node, data: { ...node.data, runStatus: status } } : node,
          ),
        "quiet",
      );
    },
    [setNodes],
  );

  const applyNodeRunStatuses = useCallback(
    (
      nodeRuns: Array<{
        nodeId: string;
        status: string;
        inputSnapshot?: Record<string, unknown>;
        outputSnapshot?: Record<string, unknown>;
        error?: Record<string, unknown> | null;
      }>,
    ) => {
      const runByNodeId = new Map(nodeRuns.map((nodeRun) => [nodeRun.nodeId, nodeRun]));
      setNodes(
        (current) =>
          current.map((node) => {
            const nodeRun = runByNodeId.get(node.id);
            if (!nodeRun) {
              return node;
            }
            const mappedStatus: MockNodeRunStatus =
              nodeRun.status === "queued" ? "idle" : (nodeRun.status as MockNodeRunStatus);
            return {
              ...node,
              data: {
                ...node.data,
                runStatus: mappedStatus,
                lastOutput:
                  nodeRun.outputSnapshot && Object.keys(nodeRun.outputSnapshot).length > 0
                    ? nodeRun.outputSnapshot
                    : null,
                lastInput: nodeRun.inputSnapshot ?? null,
                lastError: nodeRun.error ?? null,
              },
            };
          }),
        "quiet",
      );
    },
    [setNodes],
  );

  const missingTestValues = useMemo(
    () => findMissingTestValues({ nodes, edges, setup: effectiveTestSetup }),
    [edges, effectiveTestSetup, nodes],
  );
  const realNodeIds = useStableSet(
    useMemo(() => realTestNodeIds(nodes, effectiveTestSetup), [effectiveTestSetup, nodes]),
  );
  const stepTitle = useCallback(
    (nodeId: string) => {
      const step = nodes.find((node) => node.id === nodeId);
      return step
        ? intl.formatMessage(visualWorkflowNodeTitleMessage(step.data.catalogType))
        : nodeId;
    },
    [intl, nodes],
  );

  const setStepTestData = useCallback((nodeId: string, value: Record<string, unknown>) => {
    setTestSetup((current) => ({ ...current, data: { ...current.data, [nodeId]: value } }));
  }, []);
  const setStepRunsForReal = useCallback((nodeId: string, real: boolean) => {
    setTestSetup((current) => ({
      ...current,
      realNodeIds: real
        ? [...new Set([...current.realNodeIds, nodeId])]
        : current.realNodeIds.filter((id) => id !== nodeId),
    }));
  }, []);
  const setStepFailure = useCallback(
    (nodeId: string, failure: VisualWorkflowTestFailure | undefined) => {
      setTestSetup((current) => {
        const failures = { ...current.failures };
        if (failure) failures[nodeId] = failure;
        else delete failures[nodeId];
        return { ...current, failures };
      });
    },
    [],
  );
  /** Sets every step that can run for real to do so, or every one to use its test data. */
  const setEveryStepRunsForReal = useCallback(
    (real: boolean) => {
      setTestSetup((current) => ({
        ...current,
        realNodeIds: real
          ? nodes.filter((node) => canRunForReal(node.data.catalogType)).map((node) => node.id)
          : [],
      }));
    },
    [nodes],
  );

  // Shown above the Test workflow button.
  const testFailure = useFailureNotice();
  const { show: showTestFailure, clear: clearTestFailure } = testFailure;
  // A test run that ended without failing, but without doing all its steps either.
  const [unfinishedTest, setUnfinishedTest] = useState<"needs_attention" | "cancelled" | null>(
    null,
  );

  /** Starts a test run with the steps' test data and choices as they are. */
  const startTestRun = useCallback(async () => {
    clearTestFailure();
    setUnfinishedTest(null);
    const testRun = buildTestRunData({ nodes, setup: effectiveTestSetup });
    runAbortRef.current?.abort();
    const controller = new AbortController();
    runAbortRef.current = controller;
    setIsRunning(true);
    setNodes(
      (current) =>
        current.map((node) => ({
          ...node,
          data: { ...node.data, runStatus: "idle", lastOutput: null, lastError: null },
        })),
      "quiet",
    );

    try {
      if (organizationSlug && visualWorkflowId && visualWorkflowsApi) {
        const idempotencyKey = `manual-${visualWorkflowId}-${Date.now()}`;
        const { run } = await visualWorkflowsApi.createVisualWorkflowRun(
          organizationSlug,
          visualWorkflowId,
          {
            idempotencyKey,
            definition,
            inputSnapshot: testRun.triggerInput,
            mode: testRun.mode,
            mockOutputs: testRun.mockOutputs,
            realNodeIds: testRun.realNodeIds,
            mockFailures: testRun.mockFailures,
          },
        );

        const terminalStatuses = new Set([
          "succeeded",
          "failed",
          "cancelled",
          "skipped",
          "needs_attention",
        ]);
        setSelectedRunId(run.id);
        let latestRun = run;
        let failedPolls = 0;
        while (!terminalStatuses.has(latestRun.status)) {
          await sleep(TEST_RUN_POLL_MS, controller.signal);
          if (controller.signal.aborted) {
            return;
          }
          try {
            latestRun = await visualWorkflowsApi.getVisualWorkflowRun(
              organizationSlug,
              visualWorkflowId,
              latestRun.id,
            );
            failedPolls = 0;
          } catch (error) {
            failedPolls += 1;
            if (failedPolls > MAX_FAILED_TEST_RUN_POLLS) {
              throw error;
            }
            continue;
          }
          // A newer run or leaving the page may have started while the request was out.
          if (controller.signal.aborted) {
            return;
          }
          applyNodeRunStatuses(latestRun.nodeRuns ?? []);
        }

        applyNodeRunStatuses(latestRun.nodeRuns ?? []);
        if (latestRun.status === "failed") {
          showTestFailure(intl.formatMessage(messages.testRunFailed));
        } else if (latestRun.status === "needs_attention" || latestRun.status === "cancelled") {
          setUnfinishedTest(latestRun.status);
        }
      } else {
        const result = await runPlaygroundWorkflow({
          name,
          nodes,
          edges,
          triggerInput: testRun.triggerInput,
          mockOutputs: testRun.mockOutputs,
          mockFailures: testRun.mockFailures,
          signal: controller.signal,
          onStatus: setRunStatus,
          onOutput: setNodeOutputSnapshot,
        });
        if (result === "failed") {
          showTestFailure(intl.formatMessage(messages.testRunFailed));
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        showTestFailure(intl.formatMessage(messages.testRunCouldNotStart), error);
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsRunning(false);
      }
    }
  }, [
    applyNodeRunStatuses,
    clearTestFailure,
    showTestFailure,
    effectiveTestSetup,
    definition,
    edges,
    intl,
    name,
    nodes,
    organizationSlug,
    setNodeOutputSnapshot,
    setNodes,
    setRunStatus,
    visualWorkflowId,
    visualWorkflowsApi,
  ]);

  const onTestWorkflowClick = useCallback(() => {
    if (isRunning || nodes.length === 0) {
      return;
    }
    // A test run invents no values, so one that lacks any is not started.
    const firstMissing = missingTestValues[0];
    if (firstMissing) {
      const step = nodes.find((node) => node.id === firstMissing.nodeId);
      showTestFailure(
        intl.formatMessage(messages.testRunMissingData, { count: missingTestValues.length }),
        step
          ? intl.formatMessage(messages.testRunMissingDataFirst, {
              path: firstMissing.path,
              step: intl.formatMessage(visualWorkflowNodeTitleMessage(step.data.catalogType)),
            })
          : undefined,
        {
          label: intl.formatMessage(messages.testRunMissingDataShow),
          onClick: () => {
            showNode(firstMissing.nodeId);
            setRequestedTab({ tab: "test", key: Date.now() });
          },
        },
      );
      return;
    }
    // A step that calls out for real is only run once the person has seen it named.
    if (realNodeIds.size > 0) {
      const fedBy = new Map(
        findRealStepsFedByTestData({ nodes, edges, setup: effectiveTestSetup }).map((entry) => [
          entry.nodeId,
          entry.mockedNodeIds,
        ]),
      );
      setRealTestSteps(
        nodes
          .filter((node) => realNodeIds.has(node.id))
          .map((node) => ({
            nodeId: node.id,
            title: stepTitle(node.id),
            fedBy: (fedBy.get(node.id) ?? []).map(stepTitle),
          })),
      );
      return;
    }
    void startTestRun();
  }, [
    edges,
    effectiveTestSetup,
    intl,
    isRunning,
    missingTestValues,
    nodes,
    realNodeIds,
    showNode,
    showTestFailure,
    startTestRun,
    stepTitle,
  ]);

  const draftJson = useCallback(
    () =>
      `${JSON.stringify(redactWorkflowSnapshot(definition, collectWorkflowSecrets(definition)), null, 2)}\n`,
    [definition],
  );

  const onExport = useCallback(() => {
    const blob = new Blob([draftJson()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "visual-workflow.json";
    link.click();
    URL.revokeObjectURL(url);
  }, [draftJson]);

  const onCopy = () => void copy(draftJson());

  const handleSave = useCallback(() => {
    if (!onSave) {
      return;
    }
    void onSave(definition, prunedTestSetup);
    setFreshNodeIds(NO_FRESH_STEPS);
  }, [definition, onSave, prunedTestSetup]);
  useAutomationPowerShortcuts({
    surface: "visual_workflow",
    assistant: Boolean(assistantEnabled && organizationSlug && visualWorkflowId),
    enabled: !previewMode && !isSaving && !isDeleting,
    onSave: onSave ? handleSave : undefined,
    onPrimary:
      activeTab === "editor" && !isRunning && nodes.length > 0 ? onTestWorkflowClick : undefined,
    onAddNode: activeTab === "editor" ? () => openPicker(null) : undefined,
    onFitView: activeTab === "editor" ? () => fitViewRef.current?.() : undefined,
    onDuplicate: activeTab === "editor" ? duplicateSelection : undefined,
    onCopySelection: activeTab === "editor" ? copySelection : undefined,
    onPasteSelection: activeTab === "editor" ? pasteSelection : undefined,
  });

  const handleStatusChange = useCallback(
    async (active: boolean) => {
      if (!onStatusChange || (active && saveDisabled)) {
        return;
      }
      await onStatusChange(active, definition);
    },
    [definition, onStatusChange, saveDisabled],
  );

  const testNotice =
    testFailure.notice ??
    (unfinishedTest ? (
      <VisualWorkflowUnfinishedTestNotice
        status={unfinishedTest}
        onShowRun={activeTab === "executions" ? undefined : () => setActiveTab("executions")}
        onDismiss={() => setUnfinishedTest(null)}
      />
    ) : null);

  const editor = (
    <Box
      ref={rootRef}
      display="flex"
      minHeight="0"
      flexSize="grow"
      flexDirection="column"
      overflow="hidden"
      background="canvas"
      data-undo-root="visual-workflow"
    >
      <VisuallyHidden tagName="div" role="status">
        {undoAnnouncement ? (
          <Text tagName="span" size="inherit" key={undoAnnouncement.id}>
            {undoAnnouncement.text}
          </Text>
        ) : null}
      </VisuallyHidden>
      <VisualWorkflowChrome
        name={name}
        onNameChange={setName}
        undoRedo={
          <VisualWorkflowUndoRedoButtons
            canUndo={history.canUndo}
            canRedo={history.canRedo}
            undoStep={history.undoStep}
            redoStep={history.redoStep}
            onUndo={runUndo}
            onRedo={runRedo}
          />
        }
        copied={copied}
        onExport={onExport}
        onCopy={onCopy}
        onSave={onSave ? handleSave : undefined}
        isSaving={isSaving}
        savedLabel={savedLabel}
        statusMark={statusMark}
        saveDisabled={false}
        previewMode={previewMode}
        playgroundMode={playgroundMode}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        workflowStatus={workflowStatus}
        onStatusChange={onStatusChange ? handleStatusChange : undefined}
        statusDisabled={statusUpdating || (!isActive && saveDisabled)}
        onDelete={onDelete}
        isDeleting={isDeleting}
      />
      {actionsFailure ? (
        <Box flexSize="fixed" paddingX="2u" paddingY="1u">
          {actionsFailure}
        </Box>
      ) : null}
      {/* The Test workflow button is on the other tab, so the notice is shown here instead. */}
      {activeTab === "executions" && testNotice ? (
        <Box flexSize="fixed" paddingX="2u" paddingY="1u">
          {testNotice}
        </Box>
      ) : null}
      <VisualWorkflowRealTestDialog
        steps={realTestSteps}
        onOpenChange={(open) => {
          if (!open) setRealTestSteps([]);
        }}
        onConfirm={() => {
          setRealTestSteps([]);
          void startTestRun();
        }}
      />
      {activeTab === "executions" && organizationSlug && visualWorkflowId && visualWorkflowsApi ? (
        <VisualWorkflowExecutionsPanel
          organizationSlug={organizationSlug}
          visualWorkflowId={visualWorkflowId}
          visualWorkflowsApi={visualWorkflowsApi}
          selectedRunId={selectedRunId}
          onSelectRun={setSelectedRunId}
          onUseRunAsTestData={(nodeRuns) => {
            const fromRun = testDataFromRun(nodes, nodeRuns);
            setTestSetup((current) => ({ ...current, data: { ...current.data, ...fromRun } }));
            return Object.keys(fromRun).length;
          }}
        />
      ) : (
        <Box flexSize="fill" position="relative" display="flex">
          <VisualWorkflowCanvasActionsProvider
            onAddFromNode={openPicker}
            onInsertOnEdge={insertOnEdge}
            onDuplicateNode={duplicateNode}
            issueNodeIds={issueNodeIds}
            freshNodeIds={freshNodeIds}
            pointedNodeId={pointedNodeId}
            realNodeIds={realNodeIds}
            projectNames={projectNames}
            memberNames={memberNames}
            languageGroupNames={languageGroupNames}
          >
            <VisualWorkflowCanvas
              nodes={nodes}
              edges={edges}
              isRunning={isRunning}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onBeforeDelete={onBeforeDelete}
              onConnect={onConnect}
              onReconnect={onReconnect}
              onSelectionChange={onSelectionChange}
              focusNode={focusNode}
              viewCenterRef={viewCenterRef}
              fitViewRef={fitViewRef}
              onAddFirstStep={() => openPicker(null)}
              onDropCreate={openContextPicker}
              onPaneAdd={openContextPicker}
              onDropNodeType={(type, position) => addNode(type, { position })}
              onLoadSample={() => {
                const draft = sampleDraft ?? visualWorkflowDemoDraft;
                load({ name: draft.name, nodes: draft.nodes, edges: draft.edges });
                setSelectedNodeId(null);
                setPanelMode("picker");
                setAddFrom(null);
                setMobilePanelOpen(false);
              }}
              onTestWorkflow={onTestWorkflowClick}
              testNotice={testNotice}
              testSettings={
                organizationSlug ? (
                  <Popover>
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <PopoverTrigger
                            render={
                              <Button
                                type="button"
                                variant="floating"
                                size="icon"

                                aria-label={intl.formatMessage(messages.testSettings)}
                              />
                            }
                          />
                        }
                      >
                        <SlidersHorizontalIcon />
                      </TooltipTrigger>
                      <TooltipContent>{intl.formatMessage(messages.testSettings)}</TooltipContent>
                    </Tooltip>
                    <PopoverContent align="center" side="top" width="lg">
                      <PopoverHeader>
                        <PopoverTitle>{intl.formatMessage(messages.testSettings)}</PopoverTitle>
                        <PopoverDescription>
                          {intl.formatMessage(messages.testSettingsHint)}
                        </PopoverDescription>
                      </PopoverHeader>
                      <Box display="grid" spacing="1u" paddingTop="1.5u">
                        <Text size="small">
                          {intl.formatMessage(messages.testSettingsRealCount, {
                            count: realNodeIds.size,
                          })}
                        </Text>
                        <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={realNodeIds.size === 0}
                            onClick={() => setEveryStepRunsForReal(false)}
                          >
                            {intl.formatMessage(messages.testSettingsUseTestDataEverywhere)}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={
                              realNodeIds.size ===
                              nodes.filter((node) => canRunForReal(node.data.catalogType)).length
                            }
                            onClick={() => setEveryStepRunsForReal(true)}
                          >
                            {intl.formatMessage(messages.testSettingsRunEverythingForReal)}
                          </Button>
                        </Row>
                        <Text size="small" tone="subtle">
                          {intl.formatMessage(messages.testSettingsAllRealNote)}
                        </Text>
                      </Box>
                    </PopoverContent>
                  </Popover>
                ) : null
              }
            />
            <Box data-testid="visual-workflow-graph-edges" hidden>
              {edges.map((edge) => (
                <Text
                  tagName="span"
                  size="inherit"
                  key={edge.id}
                  data-testid={`visual-workflow-edge-${edge.source}-${edge.target}-${edge.sourceHandle ?? "out"}`}
                />
              ))}
            </Box>
          </VisualWorkflowCanvasActionsProvider>
          <VisualWorkflowEditorPanel
            open={mobilePanelOpen}
            onClose={closeMobilePanel}
            onOpenPicker={() => openPicker(null)}
          >
            {showConfig && selectedNode ? (
              <VisualWorkflowConfigPanel
                node={selectedNode}
                organizationSlug={organizationSlug}
                visualWorkflowId={visualWorkflowId}
                nodes={nodes}
                edges={edges}
                onChangeContract={(patch) =>
                  setNodes((current) =>
                    current.map((node) =>
                      node.id === selectedNode.id
                        ? { ...node, data: { ...node.data, ...patch } }
                        : node,
                    ),
                  )
                }
                issues={issues}
                onSelectNode={selectNode}
                onShowNode={showNode}
                onBack={() => {
                  setPanelMode("picker");
                  setSelectedNodeId(null);
                  deselectNodes();
                }}
                onChangeConfig={onChangeConfig}
                onChangeNodeType={onChangeNodeType}
                onDeleteNode={onDeleteNode}
                testData={testData[selectedNode.id]}
                allTestData={testData}
                missingTestValues={missingTestValues.filter(
                  (entry) => entry.nodeId === selectedNode.id,
                )}
                onChangeTestData={(value) => setStepTestData(selectedNode.id, value)}
                testRunsForReal={realNodeIds.has(selectedNode.id)}
                onChangeTestRunsForReal={
                  canTestForReal ? (real) => setStepRunsForReal(selectedNode.id, real) : undefined
                }
                testFailure={testFailureOf(selectedNode, effectiveTestSetup)}
                onChangeTestFailure={(failure) => setStepFailure(selectedNode.id, failure)}
                requestedTab={requestedTab}
                onDisconnectInput={onDisconnectInput}
                onPointStep={setPointedNodeId}
                onReplaceGraph={replaceGraph}
                nextNodeId={nextEditorNodeId}
              />
            ) : (
              <>
                <VisualWorkflowSetupChecklist
                  issues={issues}
                  nodes={nodes}
                  onSelectNode={selectNode}
                />
                <VisualWorkflowNodePicker
                  disableTriggers={hasTrigger || addFrom !== null}
                  onPick={addNode}
                />
              </>
            )}
          </VisualWorkflowEditorPanel>
          <AutomationAssistantSidePanel minRowWidth={ASSISTANT_SIDE_BY_SIDE_MIN_WIDTH_PX} />
        </Box>
      )}
      {contextPicker ? (
        <VisualWorkflowContextPicker
          state={contextPicker}
          hasTrigger={hasTrigger}
          onPick={addNode}
          onClose={() => setContextPicker(null)}
        />
      ) : null}
    </Box>
  );

  // The assistant needs a saved workflow to keep its session for.
  if (!assistantEnabled || !organizationSlug || !visualWorkflowId) {
    return (
      <>
        {editor}
        {undoConfirmDialog}
      </>
    );
  }
  return (
    <AutomationAssistantVisualWorkflowProvider
      api={assistantApi}
      organizationSlug={organizationSlug}
      visualWorkflowId={visualWorkflowId}
      graph={history.form}
      hasUnsavedChanges={hasUnsavedChanges}
      onChange={takeAssistantChange}
      projectName={projectName}
      reservedNodeIds={reservedNodeIds}
    >
      {editor}
      {undoConfirmDialog}
    </AutomationAssistantVisualWorkflowProvider>
  );
}

const TEST_RUN_POLL_MS = 750;
/** Polls in a row that may fail, such as on a brief network drop, before a test run is given up. */
const MAX_FAILED_TEST_RUN_POLLS = 3;

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timeout = window.setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        window.clearTimeout(timeout);
        resolve();
      },
      { once: true },
    );
  });
}
