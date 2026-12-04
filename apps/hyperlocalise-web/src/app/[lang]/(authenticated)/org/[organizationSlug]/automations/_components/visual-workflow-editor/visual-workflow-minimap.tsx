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
  MiniMap,
  useNodesStore,
  useReactFlow,
  useViewportStore,
  type InternalNode,
} from "@xyflow/react";
import { useCallback } from "react";
import { useIntl } from "react-intl";

import type { VisualWorkflowRfNode } from "@/lib/visual-workflows/schema/types";

import { useVisualWorkflowCanvasActions } from "./visual-workflow-canvas-actions";
import { visualWorkflowEditorMessages as messages } from "./visual-workflow-editor.messages";

/** Below this zoom, fitting the whole workflow on screen makes the step cards hard to read. */
export const MINIMAP_FIT_ZOOM_THRESHOLD = 0.6;
/** Narrower canvases keep the corner free, since the map would cover too much of the steps. */
export const MINIMAP_MIN_CANVAS_WIDTH = 768;
/** The space the canvas leaves around the workflow when it fits it on screen (its 20% padding). */
const FIT_PADDING_FACTOR = 1.4;

const NODE_FILL = "color-mix(in oklab, var(--muted-foreground) 35%, transparent)";

function selectedStroke(node: VisualWorkflowRfNode): string {
  return node.selected ? "var(--primary)" : "transparent";
}

type Extent = { width: number; height: number };

function nodesExtent(lookup: ReadonlyMap<string, InternalNode<VisualWorkflowRfNode>>): Extent {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of lookup.values()) {
    if (node.hidden) {
      continue;
    }
    const { x, y } = node.internals.positionAbsolute;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + (node.measured.width ?? node.width ?? 0));
    maxY = Math.max(maxY, y + (node.measured.height ?? node.height ?? 0));
  }
  return minX === Infinity ? { width: 0, height: 0 } : { width: maxX - minX, height: maxY - minY };
}

/**
 * Whether the whole workflow fits the canvas only at a zoom too small to read the steps. It
 * depends on the workflow's size, not the current zoom, so zooming in and out never toggles it.
 */
export function workflowNeedsOverview(extent: Extent, canvas: Extent): boolean {
  if (canvas.width < MINIMAP_MIN_CANVAS_WIDTH || extent.width <= 0 || extent.height <= 0) {
    return false;
  }
  const fitZoom = Math.min(
    canvas.width / (extent.width * FIT_PADDING_FACTOR),
    canvas.height / (extent.height * FIT_PADDING_FACTOR),
  );
  return fitZoom < MINIMAP_FIT_ZOOM_THRESHOLD;
}

/** A map of the whole workflow, shown only once the workflow is too large to read at a glance. */
export function VisualWorkflowMiniMap() {
  const intl = useIntl();
  const { setCenter, getZoom, getInternalNode } = useReactFlow<VisualWorkflowRfNode>();
  const { issueNodeIds } = useVisualWorkflowCanvasActions();
  const canvasWidth = useViewportStore((state) => state.width);
  const canvasHeight = useViewportStore((state) => state.height);
  // One pass over the steps per change, and a yes or no, so a drag re-renders the map only when
  // the answer flips.
  const showMap = useNodesStore((state) =>
    workflowNeedsOverview(
      nodesExtent(
        state.nodeLookup as unknown as ReadonlyMap<string, InternalNode<VisualWorkflowRfNode>>,
      ),
      { width: canvasWidth, height: canvasHeight },
    ),
  );
  // Stable, so the map's step shapes repaint only when what they show changes.
  const nodeColor = useCallback(
    (node: VisualWorkflowRfNode) => {
      if (node.data.runStatus === "failed" || issueNodeIds.has(node.id)) {
        return "var(--destructive)";
      }
      if (node.data.runStatus === "running") {
        return "var(--primary)";
      }
      if (node.data.runStatus === "succeeded") {
        return "var(--color-grove-500)";
      }
      return NODE_FILL;
    },
    [issueNodeIds],
  );

  if (!showMap) {
    return null;
  }

  return (
    <MiniMap<VisualWorkflowRfNode>
      position="bottom-right"
      pannable
      zoomable
      ariaLabel={intl.formatMessage(messages.canvasOverview)}
      className="overflow-hidden rounded-md border bg-card"
      bgColor="var(--card)"
      maskColor="color-mix(in oklab, var(--sidebar) 70%, transparent)"
      nodeBorderRadius={6}
      nodeStrokeWidth={3}
      // A step with a problem stands out, so the map also says where to look.
      nodeColor={nodeColor}
      nodeStrokeColor={selectedStroke}
      onNodeClick={(_, node) => {
        const internal = getInternalNode(node.id);
        if (!internal) {
          return;
        }
        const { x, y } = internal.internals.positionAbsolute;
        void setCenter(
          x + (internal.measured.width ?? 0) / 2,
          y + (internal.measured.height ?? 0) / 2,
          {
            zoom: getZoom(),
            duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 300,
          },
        );
      }}
    />
  );
}
