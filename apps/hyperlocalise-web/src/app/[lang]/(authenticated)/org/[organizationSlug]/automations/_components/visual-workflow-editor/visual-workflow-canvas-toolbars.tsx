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
import { CopyIcon, LinkBreakIcon, TrashIcon, type Icon } from "@phosphor-icons/react";
import { EdgeToolbar, Position, useEdgesStore, useNodesStore, useReactFlow } from "@xyflow/react";
import { useIntl } from "react-intl";

import { Toolbar } from "@/components/ai-elements/toolbar";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIsMac } from "@/hooks/use-is-mac";
import { cn } from "@/lib/primitives/cn";

import { getAutomationShortcutKeys } from "../automation-shortcut-keys";
import { ShortcutKeys } from "../automation-undo-controls";
import { useVisualWorkflowCanvasActions } from "./visual-workflow-canvas-actions";
import { visualWorkflowEditorMessages as messages } from "./visual-workflow-editor.messages";

const TOOLBAR_CLASS =
  "nodrag nopan flex items-center gap-0.5 rounded-lg border bg-background p-0.5 shadow-resting";

function deleteKeys(isMac: boolean): string[] {
  return [isMac ? "⌫" : "Delete"];
}

function CanvasToolbarButton({
  label,
  icon: IconComponent,
  keys,
  destructive = false,
  onClick,
}: {
  label: string;
  icon: Icon;
  keys: string[];
  destructive?: boolean;
  onClick: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            className={cn(destructive ? "text-destructive hover:text-destructive" : null)}
            onClick={(event) => {
              // The canvas would otherwise take the click as a click on the pane or the wire.
              event.stopPropagation();
              onClick();
            }}
          >
            <IconComponent aria-hidden />
          </Button>
        }
      />
      <TooltipContent side="top">
        {label}
        <ShortcutKeys keys={keys} />
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * The actions above a step while it is the only one selected. A canvas without a duplicate
 * handler, such as a read-only one, shows none.
 */
export function VisualWorkflowStepToolbar({ nodeId }: { nodeId: string }) {
  const intl = useIntl();
  const isMac = useIsMac();
  const { deleteElements } = useReactFlow();
  const { onDuplicateNode } = useVisualWorkflowCanvasActions();
  if (!onDuplicateNode) {
    return null;
  }

  return (
    <Toolbar
      nodeId={nodeId}
      position={Position.Top}
      role="toolbar"
      aria-label={intl.formatMessage(messages.stepToolbar)}
      className={TOOLBAR_CLASS}
    >
      <CanvasToolbarButton
        label={intl.formatMessage(messages.duplicateStep)}
        icon={CopyIcon}
        keys={getAutomationShortcutKeys(isMac, "duplicate")}
        onClick={() => onDuplicateNode(nodeId)}
      />
      <CanvasToolbarButton
        label={intl.formatMessage(messages.deleteStep)}
        icon={TrashIcon}
        keys={deleteKeys(isMac)}
        destructive
        // Goes through the canvas's delete, so it is one undo step with the step's wires.
        onClick={() => void deleteElements({ nodes: [{ id: nodeId }] })}
      />
    </Toolbar>
  );
}

/**
 * The action above the middle of a selected wire, clear of the insert button there. Like the
 * step toolbar, it shows only while its wire is the whole selection, so a box selection does not
 * scatter toolbars over the canvas. Mount it only while the wire is selected: it watches the
 * selection.
 */
export function VisualWorkflowWireToolbar({
  edgeId,
  x,
  y,
}: {
  edgeId: string;
  x: number;
  y: number;
}) {
  const intl = useIntl();
  const isMac = useIsMac();
  const { deleteElements } = useReactFlow();
  const anyStepSelected = useNodesStore((state) => state.nodes.some((node) => node.selected));
  const selectedWireCount = useEdgesStore(
    (state) => state.edges.filter((edge) => edge.selected).length,
  );

  return (
    <EdgeToolbar
      edgeId={edgeId}
      isVisible={!anyStepSelected && selectedWireCount === 1}
      x={x}
      y={y}
      alignY="bottom"
      // The padding lifts the toolbar over the insert button and lets the pointer through to it.
      className="pb-4"
      style={{ pointerEvents: "none" }}
    >
      <div
        role="toolbar"
        aria-label={intl.formatMessage(messages.wireToolbar)}
        className={TOOLBAR_CLASS}
        style={{ pointerEvents: "auto" }}
      >
        <CanvasToolbarButton
          label={intl.formatMessage(messages.removeWire)}
          icon={LinkBreakIcon}
          keys={deleteKeys(isMac)}
          destructive
          onClick={() => void deleteElements({ edges: [{ id: edgeId }] })}
        />
      </div>
    </EdgeToolbar>
  );
}
