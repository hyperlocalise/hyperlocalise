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
  MarkerType,
  NodeToolbar,
  Position,
  type Connection,
  type EdgeChange,
  type NodeChangeset,
  type OnSelectionChangeParams,
  type ReactFlowInstance,
  type XYPosition,
} from "@xyflow/react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Row } from "@/components/ui/layout/row";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Canvas } from "@/components/ai-elements/canvas";
import { Controls } from "@/components/ai-elements/controls";
import { Panel } from "@/components/ai-elements/panel";
import { Button } from "@/components/ui/button";
import { VISUAL_NODE_CATALOG } from "@/lib/visual-workflows/catalog/node-catalog";
import { validateVisualWorkflowConnection } from "@/lib/visual-workflows/validation/validate-connection";
import type {
  VisualCatalogType,
  VisualWorkflowCanvasEdge,
  VisualWorkflowRfEdge,
  VisualWorkflowRfNode,
} from "@/lib/visual-workflows/schema/types";

import {
  ShortcutHintAnchor,
  VisualWorkflowCanvasShortcutHints,
} from "@/packages/automations/editing-automations/automation-shortcut-hint";
import { VisualWorkflowCompactNode } from "./nodes/visual-workflow-compact-node";
import { visualWorkflowNodeSummaryMessages as summaryMessages } from "./nodes/visual-workflow-node-summary.messages";
import { VisualWorkflowWiringContext } from "./visual-workflow-canvas-actions";
import { FlowArrowIcon } from "@phosphor-icons/react";
import { Box } from "@/components/ui/layout/box";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { VisualWorkflowInsertEdge } from "./visual-workflow-insert-edge";
import { VisualWorkflowMiniMap } from "./visual-workflow-minimap";
import { visualWorkflowEditorMessages as messages } from "./visual-workflow-editor.messages";
import { visualWorkflowNodeTypeFromDrag } from "@/lib/visual-workflows/editor/visual-workflow-node-drag";
import type { VisualWorkflowAddIntent } from "@/lib/visual-workflows/editor/visual-workflow-add-from";
import {
  fromCanvasEdgeHandles,
  toCanvasEdgeHandles,
} from "@/lib/visual-workflows/editor/canvas-handle-ids";
import { deriveForEachLoopRegion } from "@/lib/visual-workflows/editor/for-each-body-membership";
import { listVisualWorkflowReferenceLines } from "@/lib/visual-workflows/editor/visual-workflow-reference-lines";
import { getVisualWorkflowDataPorts } from "@/lib/visual-workflows/editor/visual-workflow-data-ports";

export const VISUAL_WORKFLOW_NODE_TYPES = Object.fromEntries(
  VISUAL_NODE_CATALOG.filter((item) => item.enabled).map((item) => [
    item.type,
    VisualWorkflowCompactNode,
  ]),
) as Record<VisualCatalogType, typeof VisualWorkflowCompactNode>;

const VISUAL_WORKFLOW_EDGE_TYPES = {
  insertable: VisualWorkflowInsertEdge,
};

function clientPoint(event: MouseEvent | TouchEvent): { x: number; y: number } | null {
  if ("changedTouches" in event) {
    const touch = event.changedTouches[0];
    return touch ? { x: touch.clientX, y: touch.clientY } : null;
  }
  return { x: event.clientX, y: event.clientY };
}

// A label's letters get an outline in the canvas colour, which hides the line and the dots right
// behind them and nothing else. React Flow's own box behind a label is white, and shows.
const EDGE_LABEL_PROPS = {
  labelShowBg: false,
  labelStyle: {
    fill: "var(--muted-foreground)",
    paintOrder: "stroke",
    stroke: "var(--sidebar)",
    strokeWidth: 4,
    strokeLinejoin: "round",
  },
} satisfies Partial<VisualWorkflowRfEdge>;

/**
 * An execution wire's look: thick and solid, grey, and a Loop's Each item steps in blue. The colour
 * is set through React Flow's own variables, not `stroke`, so a selected wire still darkens: an
 * inline `stroke` would outrank its selected style.
 */
function executionWireStyle(edge: VisualWorkflowRfEdge, colour: string): CSSProperties {
  return {
    ...edge.style,
    "--xy-edge-stroke": colour,
    "--xy-edge-stroke-selected": "var(--foreground)",
    strokeWidth: 2,
  } as CSSProperties;
}

type ForEachPresentedRegion = {
  loopId: string;
  bodyNodeIds: Set<string>;
};

/**
 * The edges as the canvas draws them: execution wires thick and solid, data wires thin and solid,
 * and a thin dashed line, which cannot be selected, moved or deleted, for each field a setting's
 * text reads.
 */
export function presentVisualWorkflowEdges(
  nodes: readonly VisualWorkflowRfNode[],
  edges: readonly VisualWorkflowRfEdge[],
  { showWiring = true }: { showWiring?: boolean } = {},
): VisualWorkflowCanvasEdge[] {
  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  // With wiring hidden, a data wire or reference line shows only while one of its ends is selected.
  const selectedIds = new Set(nodes.filter((node) => node.selected).map((node) => node.id));
  const hideData = (edge: { source: string; target: string }) =>
    !showWiring && !selectedIds.has(edge.source) && !selectedIds.has(edge.target);
  const regions: ForEachPresentedRegion[] = nodes
    .filter((node) => ["logic.for_each", "logic.array_transform"].includes(node.data.catalogType))
    .map((node) => {
      const region = deriveForEachLoopRegion(node.id, edges);

      return {
        loopId: node.id,
        bodyNodeIds: new Set(region.bodyNodeIds),
      };
    });

  const referenceLines = listVisualWorkflowReferenceLines(nodes, edges).map(
    (line): VisualWorkflowCanvasEdge => ({
      ...line,
      data: { kind: "reference" },
      selectable: false,
      deletable: false,
      focusable: false,
      reconnectable: false,
      interactionWidth: 0,
      // React Flow's stylesheet sets pointer events on every edge and outranks Tailwind.
      className: "!pointer-events-none",
      style: { strokeDasharray: "5 4", pointerEvents: "none" },
      markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
      hidden: hideData(line),
    }),
  );

  const presented = edges.map((edge) => {
    if (edge.data?.kind === "data") {
      // A wire drawn in this session carries the dashed style it was made with; wires are solid.
      const { strokeDasharray: _, ...style } = edge.style ?? {};
      const sourceNode = nodesById.get(edge.source);
      const targetNode = nodesById.get(edge.target);
      const sourceLabel = sourceNode
        ? getVisualWorkflowDataPorts({ node: sourceNode, edges }).outputs.find(
            (port) => port.id === edge.sourceHandle,
          )?.label
        : undefined;
      const targetLabel = targetNode
        ? getVisualWorkflowDataPorts({ node: targetNode, edges }).inputs.find(
            (port) => port.id === edge.targetHandle,
          )?.label
        : undefined;
      return {
        ...edge,
        type: "insertable",
        ...EDGE_LABEL_PROPS,
        style,
        label: `${sourceLabel ?? edge.sourceHandle ?? "output"} → ${targetLabel ?? edge.targetHandle ?? "input"}`,
        markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
        hidden: hideData(edge),
      };
    }

    const belongsToEachRegion = regions.some(
      (region) =>
        (edge.source === region.loopId && edge.sourceHandle === "each") ||
        (region.bodyNodeIds.has(edge.source) && region.bodyNodeIds.has(edge.target)),
    );

    // Every execution wire looks like a Loop's Done path did, so only its Each item steps stand out.
    const wire = {
      ...edge,
      type: "insertable",
      style: executionWireStyle(
        edge,
        belongsToEachRegion ? "var(--primary)" : "var(--muted-foreground)",
      ),
    };
    return edge.label === undefined ? wire : { ...wire, ...EDGE_LABEL_PROPS };
  });

  return [...presented, ...referenceLines].map(toCanvasEdgeHandles);
}

/** Exported for stories, which must each start from a known choice. */
export const SHOW_WIRING_STORAGE_KEY = "hyperlocalise.visual-workflow.show-wiring";

/** Whether this browser last left Show wiring on; off when storage cannot be read. */
function readShowWiring(): boolean {
  try {
    return window.localStorage.getItem(SHOW_WIRING_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function writeShowWiring(show: boolean) {
  try {
    window.localStorage.setItem(SHOW_WIRING_STORAGE_KEY, String(show));
  } catch {
    // The choice then lasts until the page is left.
  }
}

/** The edges among those the canvas draws that are stored with the workflow, as stored. */
function storedEdges(edges: readonly VisualWorkflowCanvasEdge[]): VisualWorkflowRfEdge[] {
  return edges
    .filter((edge): edge is VisualWorkflowRfEdge => edge.data?.kind !== "reference")
    .map(fromCanvasEdgeHandles);
}

/** Reads the canvas position at the middle of the view, or null while the canvas is not shown. */
export type VisualWorkflowViewCenterReader = () => XYPosition | null;

/** The canvas position under the middle of the canvas's box on screen. */
export function visualWorkflowViewCenter(
  reactFlow: { screenToFlowPosition: (position: XYPosition) => XYPosition } | null,
  bounds: { left: number; top: number; width: number; height: number } | undefined,
): XYPosition | null {
  if (!reactFlow || !bounds || bounds.width === 0 || bounds.height === 0) {
    return null;
  }
  return reactFlow.screenToFlowPosition({
    x: bounds.left + bounds.width / 2,
    y: bounds.top + bounds.height / 2,
  });
}

export function VisualWorkflowCanvas({
  nodes,
  edges,
  isRunning,
  onNodesChange,
  onEdgesChange,
  onBeforeDelete,
  onConnect,
  onReconnect,
  onSelectionChange,
  focusNode,
  viewCenterRef,
  onAddFirstStep,
  onLoadSample,
  onTestWorkflow,
  testNotice,
  onDropCreate,
  onPaneAdd,
  onDropNodeType,
  testSettings,
  fitViewRef,
}: {
  nodes: VisualWorkflowRfNode[];
  edges: VisualWorkflowRfEdge[];
  isRunning: boolean;
  onNodesChange: (changes: NodeChangeset<VisualWorkflowRfNode>) => void;
  onEdgesChange: (changes: EdgeChangeset<VisualWorkflowRfEdge>) => void;
  /** Runs before a keyboard deletion; returning false leaves the deletion to the editor. */
  onBeforeDelete?: (elements: {
    nodes: VisualWorkflowRfNode[];
    edges: VisualWorkflowRfEdge[];
  }) => Promise<boolean>;
  onConnect: (connection: Connection) => void;
  onReconnect: (oldEdge: VisualWorkflowRfEdge, connection: Connection) => void;
  onSelectionChange: (params: OnSelectionChangeParams) => void;
  /** The step to bring to the middle of the canvas. A new object asks again, for the same step too. */
  focusNode?: { nodeId: string } | null;
  /** Filled with a reader of the middle of the view while the canvas is shown. */
  viewCenterRef?: RefObject<VisualWorkflowViewCenterReader | null>;
  onAddFirstStep: () => void;
  onLoadSample: () => void;
  onTestWorkflow: () => void;
  /** Says that the test run failed or could not start, above the button. */
  testNotice?: ReactNode;
  /** Drag from a pin onto empty canvas: open a picker at the cursor and spawn a connected step. */
  onDropCreate?: (input: {
    intent: VisualWorkflowAddIntent;
    client: { x: number; y: number };
  }) => void;
  /** Right-click or double-click empty canvas: open a picker at the cursor. */
  onPaneAdd?: (input: {
    intent: VisualWorkflowAddIntent;
    client: { x: number; y: number };
  }) => void;
  /** A catalog row dropped onto the canvas. */
  onDropNodeType?: (type: VisualCatalogType, position: XYPosition) => void;
  /** A control shown beside the Test workflow button. */
  testSettings?: ReactNode;
  /** Filled with a function that fits the graph in the view while the canvas is shown. */
  fitViewRef?: RefObject<(() => void) | null>;
}) {
  const reactFlowRef = useRef<ReactFlowInstance<
    VisualWorkflowRfNode,
    VisualWorkflowCanvasEdge
  > | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const reconnectingEdgeIdRef = useRef<string | null>(null);
  const lastConnectionErrorRef = useRef<string | null>(null);
  const intl = useIntl();
  const connectFailure = useFailureNotice();
  // The step the refused line was dropped on, which the notice stands beside.
  const [refusingNodeId, setRefusingNodeId] = useState<string | null>(null);
  const showConnectFailure = (nodeId: string | undefined, reason: string) => {
    setRefusingNodeId(nodeId ?? null);
    connectFailure.show(intl.formatMessage(messages.connectFailed), reason);
  };
  useEffect(() => {
    if (!viewCenterRef) {
      return;
    }
    viewCenterRef.current = () =>
      visualWorkflowViewCenter(reactFlowRef.current, containerRef.current?.getBoundingClientRect());
    return () => {
      viewCenterRef.current = null;
    };
  }, [viewCenterRef]);
  useEffect(() => {
    if (!fitViewRef) {
      return;
    }
    fitViewRef.current = () => {
      void reactFlowRef.current?.fitView({ padding: "20%" });
    };
    return () => {
      fitViewRef.current = null;
    };
  }, [fitViewRef]);
  const [showWiring, setShowWiring] = useState(readShowWiring);
  const toggleWiring = () => {
    const next = !showWiring;
    writeShowWiring(next);
    setShowWiring(next);
  };
  const presentedEdges = useMemo(
    () => presentVisualWorkflowEdges(nodes, edges, { showWiring }),
    [edges, nodes, showWiring],
  );
  const referenceLineIds = useMemo(
    () =>
      new Set(
        presentedEdges.filter((edge) => edge.data?.kind === "reference").map((edge) => edge.id),
      ),
    [presentedEdges],
  );
  const openAtClient = useCallback(
    (
      client: { x: number; y: number },
      intent: VisualWorkflowAddIntent,
      open?: (input: { intent: VisualWorkflowAddIntent; client: { x: number; y: number } }) => void,
    ) => {
      const position = reactFlowRef.current?.screenToFlowPosition(client);
      if (!position || !open) {
        return;
      }
      open({ intent: { ...intent, position }, client });
    },
    [],
  );

  const isValidConnection = useCallback(
    (connection: Connection | VisualWorkflowCanvasEdge) => {
      const result = validateVisualWorkflowConnection({
        nodes,
        edges,
        replacingEdgeId: reconnectingEdgeIdRef.current ?? undefined,
        connection: {
          source: connection.source,
          target: connection.target,
          sourceHandle: connection.sourceHandle ?? null,
          targetHandle: connection.targetHandle ?? null,
        },
      });

      lastConnectionErrorRef.current = result.valid ? null : result.message;

      return result.valid;
    },
    [edges, nodes],
  );

  useEffect(() => {
    const reactFlow = reactFlowRef.current;
    const node = focusNode ? reactFlow?.getNode(focusNode.nodeId) : undefined;
    if (!reactFlow || !node) {
      return;
    }
    void reactFlow.setCenter(
      node.position.x + (node.measured?.width ?? node.width ?? 0) / 2,
      node.position.y + (node.measured?.height ?? node.height ?? 0) / 2,
      {
        zoom: reactFlow.getZoom(),
        duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 300,
      },
    );
  }, [focusNode]);

  return (
    <Box ref={containerRef} flexSize="fill" position="relative">
      <VisualWorkflowWiringContext.Provider value={showWiring}>
        <Canvas<VisualWorkflowRfNode, VisualWorkflowCanvasEdge>
          className="h-full"
          nodes={nodes}
          edges={presentedEdges}
          nodeTypes={VISUAL_WORKFLOW_NODE_TYPES}
          edgeTypes={VISUAL_WORKFLOW_EDGE_TYPES}
          onNodesChange={onNodesChange}
          // Reference lines cannot be selected or deleted; only stored edges reach the editor.
          onEdgesChange={(changes) =>
            onEdgesChange(
              new EdgeChangeset(
                changes
                  .toArray()
                  .filter(
                    (change) => !referenceLineIds.has(change.id),
                  ) as EdgeChange<VisualWorkflowRfEdge>[],
              ),
            )
          }
          onBeforeDelete={
            onBeforeDelete
              ? ({ nodes: deleted, edges: deletedEdges }) =>
                  onBeforeDelete({
                    nodes: deleted,
                    edges: storedEdges(deletedEdges),
                  })
              : undefined
          }
          onConnect={onConnect}
          onConnectStart={() => {
            connectFailure.clear();
            lastConnectionErrorRef.current = null;
          }}
          onConnectEnd={(event, connectionState) => {
            if (connectionState.toNode || connectionState.toHandle) {
              if (
                connectionState.toHandle &&
                connectionState.isValid === false &&
                lastConnectionErrorRef.current
              ) {
                showConnectFailure(connectionState.toNode?.id, lastConnectionErrorRef.current);
              }
              lastConnectionErrorRef.current = null;
              return;
            }
            lastConnectionErrorRef.current = null;
            const fromNode = connectionState.fromNode;
            const fromHandle = connectionState.fromHandle;
            const client = clientPoint(event);
            if (!fromNode || !fromHandle || !client) {
              return;
            }
            openAtClient(
              client,
              {
                from: {
                  nodeId: fromNode.id,
                  handleId: fromHandle.id,
                  handleType: fromHandle.type,
                },
              },
              onDropCreate,
            );
          }}
          onPaneContextMenu={(event) => {
            event.preventDefault();
            openAtClient({ x: event.clientX, y: event.clientY }, {}, onPaneAdd);
          }}
          onPaneClick={(event) => {
            if (event.detail === 2) {
              openAtClient({ x: event.clientX, y: event.clientY }, {}, onPaneAdd);
            }
          }}
          onDragOver={(event) => {
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
          }}
          onDrop={(event) => {
            const type = visualWorkflowNodeTypeFromDrag(event.dataTransfer);
            if (!type || !onDropNodeType) {
              return;
            }
            event.preventDefault();
            const position = reactFlowRef.current?.screenToFlowPosition({
              x: event.clientX,
              y: event.clientY,
            });
            if (position) {
              onDropNodeType(type, position);
            }
          }}
          onReconnect={(oldEdge, connection) => {
            const [stored] = storedEdges([oldEdge]);
            if (stored) onReconnect(stored, connection);
          }}
          onReconnectStart={(_, edge) => {
            connectFailure.clear();
            reconnectingEdgeIdRef.current = edge.id;
            lastConnectionErrorRef.current = null;
          }}
          onReconnectEnd={(_, _edge, _handleType, connectionState) => {
            if (
              connectionState.toHandle &&
              connectionState.isValid === false &&
              lastConnectionErrorRef.current
            ) {
              showConnectFailure(connectionState.toNode?.id, lastConnectionErrorRef.current);
            }

            reconnectingEdgeIdRef.current = null;
            lastConnectionErrorRef.current = null;
          }}
          onSelectionChange={onSelectionChange}
          isValidConnection={isValidConnection}
          panOnDrag
          selectionOnDrag={false}
          fitView
          // A click on a handle would otherwise start a connection that waits for a click on another
          // handle, and the handle stays marked as its start until then.
          connectOnClick={false}
          onInit={(reactFlow) => {
            reactFlowRef.current = reactFlow;
            void reactFlow.fitView({ padding: "20%" });
          }}
          proOptions={{ hideAttribution: true }}
        >
          {connectFailure.notice && refusingNodeId ? (
            <NodeToolbar nodeId={refusingNodeId} isVisible position={Position.Bottom}>
              <Box maxWidth="step" background="canvas" borderRadius="medium">
                {connectFailure.notice}
              </Box>
            </NodeToolbar>
          ) : null}
          <Controls showInteractive={false} position="bottom-left" />
          <VisualWorkflowMiniMap />
          <Panel position="top-right" className="border-0 bg-transparent p-0 shadow-none">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="floating"
                    size="sm"
                    aria-pressed={showWiring}

                    onClick={toggleWiring}
                  >
                    <FlowArrowIcon aria-hidden data-icon="inline-start" />
                    <FormattedMessage
                      {...(showWiring ? summaryMessages.hideWiring : summaryMessages.showWiring)}
                    />
                  </Button>
                }
              />
              <TooltipContent side="bottom">
                <FormattedMessage {...summaryMessages.wiringHint} />
              </TooltipContent>
            </Tooltip>
          </Panel>
          <Panel
            position="bottom-center"
            // On a phone the notice takes the width it needs, and stays above the Add node button.
            className="flex w-max max-w-[calc(100vw-2rem)] flex-col items-center gap-2 border-0 bg-transparent p-0 shadow-none max-sm:gap-16"
          >
            {testNotice ? (
              <Box maxWidth="step" background="canvas" borderRadius="medium">
                {testNotice}
              </Box>
            ) : null}
            <Row spacing="1u" alignY="center" width="auto">
              <ShortcutHintAnchor shortcut="primary">
                <Button
                  type="button"
                  onClick={onTestWorkflow}
                  pending={isRunning}
                  pendingLabel={<FormattedMessage {...messages.testingWorkflow} />}
                  disabled={nodes.length === 0}
                >
                  <FormattedMessage {...messages.testWorkflow} />
                </Button>
              </ShortcutHintAnchor>
              {testSettings}
            </Row>
          </Panel>
        </Canvas>
      </VisualWorkflowWiringContext.Provider>
      <VisualWorkflowCanvasShortcutHints />
      {nodes.length === 0 ? (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center gap-2 *:pointer-events-auto">
          <ShortcutHintAnchor shortcut="addNode">
            <Button type="button" onClick={onAddFirstStep}>
              <FormattedMessage {...messages.addFirstStep} />
            </Button>
          </ShortcutHintAnchor>
          <Button type="button" variant="outline" onClick={onLoadSample}>
            <FormattedMessage {...messages.loadSample} />
          </Button>
        </div>
      ) : null}
    </Box>
  );
}
