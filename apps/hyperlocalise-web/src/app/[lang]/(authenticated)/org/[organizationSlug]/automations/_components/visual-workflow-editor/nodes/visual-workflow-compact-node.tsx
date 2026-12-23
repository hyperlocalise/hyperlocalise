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
import { Box } from "@/components/ui/layout/box";
import { readWorkflowPath } from "@/lib/visual-workflows/runtime/bindings";
import { BroadcastIcon, PencilSimpleIcon, WarningCircleIcon } from "@phosphor-icons/react";
import {
  Handle,
  Position,
  useConnection,
  useEdges,
  useReactFlow,
  useUpdateNodeInternals,
  type NodeProps,
} from "@xyflow/react";
import { defineMessages, FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Card } from "@/components/ui/card";
import {
  catalogItemByType,
  getVisualNodeDimensions,
  isTriggerType,
  TRIGGER_BADGE_ICON,
} from "@/lib/visual-workflows/catalog/node-catalog";
import {
  canvasDataHandleId,
  fromCanvasEdgeHandles,
} from "@/lib/visual-workflows/editor/canvas-handle-ids";
import {
  getVisualWorkflowDataEdgeBinding,
  getVisualWorkflowDataPorts,
  type VisualWorkflowDataPort,
} from "@/lib/visual-workflows/editor/visual-workflow-data-ports";
import { isExecutionHandleConnected } from "@/lib/visual-workflows/editor/visual-workflow-execution-ports";
import { getAllowedExecutionSourceHandles } from "@/lib/visual-workflows/validation/execution-handles";
import type {
  VisualWorkflowCanvasEdge,
  VisualWorkflowRfEdge,
  VisualWorkflowRfNode,
} from "@/lib/visual-workflows/schema/types";
import { cn } from "@/lib/primitives/cn";
import { Rows } from "@/components/ui/layout/rows";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import {
  useVisualWorkflowCanvasActions,
  useVisualWorkflowShowWiring,
} from "../visual-workflow-canvas-actions";
import { VisualWorkflowStepToolbar } from "../visual-workflow-canvas-toolbars";
import { visualWorkflowEditorMessages as messages } from "../visual-workflow-editor.messages";
import { visualWorkflowNodeTitleMessage } from "../visual-workflow-node-picker";
import { VisualWorkflowQuickAddButton } from "./visual-workflow-quick-add-button";
import {
  describeVisualWorkflowNode,
  type VisualWorkflowNodeSummaryLookups,
} from "./visual-workflow-node-summary";
import { visualWorkflowNodeSummaryMessages as summaryMessages } from "./visual-workflow-node-summary.messages";
import {
  createElement,
  Fragment,
  useEffect,
  useMemo,
  useRef,
  type ComponentProps,
  type CSSProperties,
} from "react";

const nodeStatusMessages = defineMessages({
  running: { defaultMessage: "Running", id: "ZWQ+8S8rpv", description: "Workflow node status" },
  succeeded: { defaultMessage: "Succeeded", id: "Xrszg9pweO", description: "Workflow node status" },
  failed: { defaultMessage: "Failed", id: "0McReeKvvn", description: "Workflow node status" },
  skipped: { defaultMessage: "Skipped", id: "M4fWpCxmyH", description: "Workflow node status" },
  blocked: { defaultMessage: "Blocked", id: "7l8Z5CE6R2", description: "Workflow node status" },
  cancelled: { defaultMessage: "Cancelled", id: "d+3V9LkYqX", description: "Workflow node status" },
  handled_error: {
    defaultMessage: "Handled error",
    id: "oTsWk//pCE",
    description: "Workflow node status",
  },
  needs_attention: {
    defaultMessage: "Needs attention",
    id: "42qlKZdHsf",
    description: "Workflow node status",
  },
});
// React Flow draws a handle as a dot of its own, and its stylesheet, being in no cascade layer,
// outranks Tailwind's utilities. The `!` classes switch that dot off and leave the handle as the
// thing to grab; its shape is a glyph inside it, drawn in the handle's text colour.
const HANDLE_CLASS = cn(
  "group/handle size-2.5! border-0! bg-transparent!",
  "transition-colors duration-feedback motion-reduce:transition-none",
  // A target larger than the glyph, so it can be grabbed without aiming.
  "after:absolute after:-inset-[7px] after:rounded-full after:content-['']",
  // Where a connection being dragged would land: green once it is one the canvas allows.
  "[&.connectingto.valid]:text-success",
);

const HANDLE_GLYPH_CLASS = cn(
  // The pointer has to reach the handle itself, which is what React Flow looks for under it.
  "pointer-events-none absolute top-1/2 left-1/2 size-(--handle-glyph) -translate-1/2 overflow-visible",
  "transition-colors duration-feedback motion-reduce:transition-none",
  // Where a connection being dragged would land: dimmed until it is one the canvas allows.
  "group-[.connectingto]/handle:opacity-30 group-[.connectingto.valid]/handle:opacity-100",
);

// Under the pointer, and where a connection being dragged starts from, a handle keeps its size and
// takes a stronger colour, as the app's buttons and links do. One that is still hollow also gets a
// light fill of that colour.
const HANDLE_GLYPH_HOLLOW_ACTIVE_CLASS = cn(
  "group-[:not(.connectingto):hover]/handle:fill-[color-mix(in_oklab,currentColor_25%,var(--card))]",
  "group-[.connectingfrom]/handle:fill-[color-mix(in_oklab,currentColor_25%,var(--card))]",
);

// The app's primary, destructive and muted colours are far heavier than the data ports' type
// colours. Mixed with the background they sit at the same strength, and stay opaque, so neither
// the card's border nor a step's band shows through. The stronger colour is the app's own.
const EXECUTION_GLYPH_TONE_CLASS = cn(
  "text-[color:color-mix(in_oklab,currentColor_60%,var(--background))]",
  "group-[:not(.connectingto):hover]/handle:text-current group-[.connectingfrom]/handle:text-current",
);

// A data port is already at its type colour's full strength, so its stronger colour is a step
// towards the text colour.
const DATA_GLYPH_TONE_CLASS = cn(
  "group-[:not(.connectingto):hover]/handle:text-[color:color-mix(in_oklab,currentColor_70%,var(--foreground))]",
  "group-[.connectingfrom]/handle:text-[color:color-mix(in_oklab,currentColor_70%,var(--foreground))]",
);

/**
 * The shape inside a handle: hollow until a wire is attached to the handle, then filled. Its
 * outline and fill are the handle's text colour, so a tone class and the drag feedback reach both.
 */
function HandleGlyph({
  shape,
  connected,
  className,
}: {
  shape: "arrow" | "dot";
  connected: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={cn(
        HANDLE_GLYPH_CLASS,
        connected ? null : HANDLE_GLYPH_HOLLOW_ACTIVE_CLASS,
        className,
      )}
      fill={connected ? "currentColor" : "var(--card)"}
      stroke="currentColor"
      strokeWidth={2}
      strokeLinejoin="round"
      aria-hidden
    >
      {shape === "arrow" ? (
        <path d="M3.5 2.5 13.5 8 3.5 13.5Z" />
      ) : (
        <circle cx="8" cy="8" r="5.5" />
      )}
    </svg>
  );
}

type WorkflowHandleProps = ComponentProps<typeof Handle> & {
  /** Whether a wire is attached. Tests read it from `data-connected`. */
  connected: boolean;
};

/**
 * Where the workflow runs into or out of a step: an arrow pointing the way it runs, so it cannot
 * be taken for a data port. `className` sets its place and, with a text colour, its tone.
 */
function ExecutionHandle({ className, connected, ...props }: WorkflowHandleProps) {
  return (
    <Handle
      role="img"
      {...props}
      data-connected={connected ? "" : undefined}
      className={cn(HANDLE_CLASS, "text-primary", className)}
    >
      <HandleGlyph
        shape="arrow"
        connected={connected}
        className={cn(EXECUTION_GLYPH_TONE_CLASS, "[--handle-glyph:14px]")}
      />
    </Handle>
  );
}

/** Where a value enters or leaves a step: a round dot, in its type's colour through `className`. */
function DataHandle({ className, connected, ...props }: WorkflowHandleProps) {
  return (
    <Handle
      role="img"
      {...props}
      data-connected={connected ? "" : undefined}
      className={cn(HANDLE_CLASS, className)}
    >
      <HandleGlyph
        shape="dot"
        connected={connected}
        className={cn(DATA_GLYPH_TONE_CLASS, "[--handle-glyph:12px]")}
      />
    </Handle>
  );
}

// A step's state is marked with a band along its edge at half the colour's strength: the canvas
// moves by fractions of a pixel, and a thin solid line flickers between two and three pixels wide
// as it does, where a wide soft one keeps its look.
//
// The band is the ring of an element set in from the card's edge by half the band's width, so
// the edge, and with it every handle, runs down the band's middle.
const STEP_BAND_CLASS =
  "pointer-events-none absolute inset-[1.5px] rounded-[calc(var(--radius-xl)-1.5px)]";
const STEP_BAND_TONE_CLASS = {
  issue: "ring-3 ring-destructive/50",
  selected: "ring-3 ring-ring/50",
  // A step that appeared or was changed and has not been selected since; the selection's band
  // takes its place once it is.
  fresh: "ring-3 ring-category-2/50",
  // The step a value under the pointer in the settings panel comes from.
  pointed: "ring-3 ring-foreground/25",
};

export const DATA_TYPE_CLASS: Record<VisualWorkflowDataPort["type"], string> = {
  string: "text-category-1",
  number: "text-category-5",
  boolean: "text-category-2",
  object: "text-category-6",
  array: "text-category-3",
  unknown: "text-muted-foreground",
};

// A step's execution handles and their labels are placed down its top part, above its data ports,
// so the two kinds of handle never land on one spot of the card's edge. Without data ports that
// part is the whole card.
const EXECUTION_ZONE_VARIABLE = "--execution-zone";
// The card's padding, the icon, title and subtitle, and the gap above the data ports.
const EXECUTION_ZONE_MIN_HEIGHT = 104;
const EXECUTION_ZONE_INSET = 24;
const EXECUTION_HANDLE_PITCH = 24;
// The row of the execution input and the main output on a step with data ports: beside the title,
// clear of the data ports below.
const EXECUTION_MAIN_ROW_TOP = 64;
// The rows start below the marks in the card's top corners, so the first label never runs under
// the issue mark.
const EXECUTION_ZONE_TOP_INSET = 12;

function executionTop(fraction: number): CSSProperties {
  return {
    top: `calc(${EXECUTION_ZONE_TOP_INSET}px + (var(${EXECUTION_ZONE_VARIABLE}) - ${EXECUTION_ZONE_TOP_INSET}px) * ${fraction})`,
  };
}

/** Where `count` handles go when spread evenly down the execution zone. */
function spreadTop(index: number, count: number): CSSProperties {
  return executionTop((index + 1) / (count + 1));
}

type ExecutionOutputLook = {
  message: MessageDescriptor;
  ariaLabel: string;
  /** A text colour for the handle and its label. */
  className?: string;
};

// How the card names an execution output, by its id. Switch cases and Sequence outputs are named
// by the step's own settings.
const EXECUTION_OUTPUT_LOOK: Record<string, ExecutionOutputLook> = {
  true: { message: messages.trueHandle, ariaLabel: "true" },
  false: { message: messages.falseHandle, ariaLabel: "false", className: "text-muted-foreground" },
  success: { message: messages.jsonSuccessHandle, ariaLabel: "Success" },
  invalid: { message: messages.invalidHandle, ariaLabel: "Invalid", className: "text-destructive" },
  error: { message: messages.errorHandle, ariaLabel: "Error", className: "text-destructive" },
  each: { message: messages.eachHandle, ariaLabel: "Each item" },
  done: { message: messages.doneHandle, ariaLabel: "Done" },
  attempt: { message: messages.attemptHandle, ariaLabel: "Attempt" },
  succeeded: { message: messages.succeededHandle, ariaLabel: "Succeeded" },
  exhausted: {
    message: messages.exhaustedHandle,
    ariaLabel: "Exhausted",
    className: "text-muted-foreground",
  },
  approved: { message: messages.approvedHandle, ariaLabel: "Approved" },
  rejected: {
    message: messages.rejectedHandle,
    ariaLabel: "Rejected",
    className: "text-destructive",
  },
  changes_requested: { message: messages.changesRequestedHandle, ariaLabel: "Changes requested" },
  timed_out: {
    message: messages.timedOutHandle,
    ariaLabel: "Timed out",
    className: "text-muted-foreground",
  },
  completed: { message: messages.completedHandle, ariaLabel: "Completed" },
  try: { message: messages.tryHandle, ariaLabel: "Try" },
  catch: { message: messages.catchHandle, ariaLabel: "Catch", className: "text-destructive" },
  finally: {
    message: messages.finallyHandle,
    ariaLabel: "Finally",
    className: "text-muted-foreground",
  },
  yes: { message: messages.yesHandle, ariaLabel: "Yes" },
  no: { message: messages.noHandle, ariaLabel: "No", className: "text-muted-foreground" },
  uncertain: {
    message: messages.uncertainHandle,
    ariaLabel: "Uncertain",
    className: "text-muted-foreground",
  },
  default: {
    message: messages.switchDefaultHandle,
    ariaLabel: "default",
    className: "text-muted-foreground",
  },
};

const TRY_CATCH_SUCCESS_LOOK: ExecutionOutputLook = {
  message: messages.successHandle,
  ariaLabel: "Success",
};

/** One way the workflow can leave a step, as drawn on the card's right edge. */
type ExecutionOutput = {
  id: string;
  /** Shown inside the card beside the handle. The main output of an ordinary step has none. */
  label: string | null;
  ariaLabel: string | undefined;
  /** Its row, from the top of the execution zone. React Flow's own middle when absent. */
  top: CSSProperties | undefined;
  /** A text colour for the handle and its label. */
  className?: string;
};

// A port's row starts inside the card's padding. This puts its dot on the card's edge, where the
// execution handles are, and clear of the port's name and type.
const DATA_PORT_EDGE_CLASS = { input: "-left-3!", output: "-right-3!" };

// A label beside an execution handle, inside the card at the handle's row.
const EXECUTION_LABEL_CLASS =
  "pointer-events-none absolute flex -translate-y-1/2 items-center gap-1 text-2xs font-medium text-muted-foreground";

const PORT_VALUE_PREVIEW_LENGTH = 80;

// Where a step's data handles sit while its ports are hidden: together, low on its edges, so a
// wire drawn to a hidden port leaves the card below its execution arrows.
const COLLAPSED_DATA_HANDLE_STYLE: CSSProperties = { top: "calc(100% - 14px)" };

/** A value as the pin's tooltip shows it: JSON, cut short. */
function previewPortValue(value: unknown): string {
  const text = JSON.stringify(value) ?? String(value);
  return text.length > PORT_VALUE_PREVIEW_LENGTH
    ? `${text.slice(0, PORT_VALUE_PREVIEW_LENGTH - 1)}…`
    : text;
}

function DataPortLabel({
  port,
  direction,
  value,
  addLabel,
  onAdd,
}: {
  port: VisualWorkflowDataPort;
  direction: "input" | "output";
  /** What passed through the pin in the last run, if it ran. */
  value?: unknown;
  addLabel?: string;
  onAdd?: (handleId?: string) => void;
}) {
  const intl = useIntl();
  const connected = port.connectionCount > 0;

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <div
            data-testid={`visual-workflow-port-${port.id}`}
            className={cn(
              "relative flex min-h-6 items-center gap-1.5 text-2xs",
              direction === "output" ? "justify-end text-right" : null,
            )}
          />
        }
      >
        {direction === "input" ? (
          <DataHandle
            id={canvasDataHandleId(port.id)}
            type="target"
            position={Position.Left}
            connected={connected}
            className={cn(DATA_PORT_EDGE_CLASS.input, DATA_TYPE_CLASS[port.type])}
            aria-label={intl.formatMessage(
              port.optional ? messages.dataInputOptional : messages.dataInput,
              { name: port.label, type: port.type },
            )}
          />
        ) : null}

        <Text tagName="span" minWidth="0" lineClamp={1} weight="medium" size="inherit">
          {port.label}
        </Text>
        <Text tagName="span" flexSize="fixed" tone="subtle" size="inherit">
          {port.type}
        </Text>

        {direction === "output" ? (
          <>
            {onAdd && addLabel ? (
              <VisualWorkflowQuickAddButton
                className="pointer-events-auto size-4"
                handleId={canvasDataHandleId(port.id)}
                label={addLabel}
                onAdd={onAdd}
              />
            ) : null}
            <DataHandle
              id={canvasDataHandleId(port.id)}
              type="source"
              position={Position.Right}
              connected={connected}
              className={cn(DATA_PORT_EDGE_CLASS.output, DATA_TYPE_CLASS[port.type])}
              aria-label={intl.formatMessage(
                port.optional ? messages.dataOutputOptional : messages.dataOutput,
                { name: port.label, type: port.type },
              )}
            />
          </>
        ) : null}
      </TooltipTrigger>
      <TooltipContent>{`${port.label}: ${
        port.optional ? intl.formatMessage(messages.optionalType, { type: port.type }) : port.type
      }${value === undefined ? "" : ` = ${previewPortValue(value)}`}`}</TooltipContent>
    </Tooltip>
  );
}

export function VisualWorkflowCompactNode({ id, data, selected }: NodeProps<VisualWorkflowRfNode>) {
  const intl = useIntl();
  // The canvas's own list, which holds the drawn reference lines as well as the stored edges.
  const canvasEdges = useEdges<VisualWorkflowCanvasEdge>();
  const edges = useMemo(() => canvasEdges.map(fromCanvasEdgeHandles), [canvasEdges]);
  const {
    onAddFromNode,
    issueNodeIds,
    freshNodeIds,
    pointedNodeId,
    realNodeIds,
    projectNames,
    memberNames,
    languageGroupNames,
  } = useVisualWorkflowCanvasActions();
  const showWiring = useVisualWorkflowShowWiring();
  // While a data wire is being dragged, every step lists its ports so the wire has somewhere to land.
  const draggingDataWire = useConnection(
    (connection) =>
      connection.inProgress && Boolean(connection.fromHandle?.id?.startsWith("data:")),
  );
  const { getNode, getNodes } = useReactFlow<VisualWorkflowRfNode, VisualWorkflowCanvasEdge>();
  const hasIssue = issueNodeIds.has(id);
  const runsForReal = realNodeIds.has(id);
  const isFresh = !selected && freshNodeIds.has(id);
  const isPointed = !selected && pointedNodeId === id;
  const catalog = catalogItemByType(data.catalogType);
  const isTrigger = isTriggerType(data.catalogType);
  const dataPorts = getVisualWorkflowDataPorts({
    node: {
      id,
      type: data.catalogType,
      position: { x: 0, y: 0 },
      data,
    },
    edges,
  });
  const hasDataPorts = dataPorts.inputs.length > 0 || dataPorts.outputs.length > 0;
  // The selected step, or every step with Show wiring on, lists its data ports; the others keep
  // their handles, hidden, so the wires that are drawn still reach them.
  const showPorts = hasDataPorts && (showWiring || Boolean(selected) || draggingDataWire);
  const title = intl.formatMessage(visualWorkflowNodeTitleMessage(data.catalogType));
  const storedEdges = edges.filter(
    (edge): edge is VisualWorkflowRfEdge => edge.data?.kind !== "reference",
  );
  const stepName = (nodeId: string) => {
    const sourceId =
      nodeId === "$trigger"
        ? getNodes().find((node) => isTriggerType(node.data.catalogType))?.id
        : nodeId;
    const source = sourceId ? getNode(sourceId) : undefined;
    return source
      ? intl.formatMessage(visualWorkflowNodeTitleMessage(source.data.catalogType))
      : undefined;
  };
  const lookups: VisualWorkflowNodeSummaryLookups = {
    stepName,
    projectName: (projectId) => projectNames.get(projectId),
    memberName: (workosUserId) => memberNames.get(workosUserId),
    languageGroupName: (groupId) => languageGroupNames.get(groupId),
    wiredFrom: (portId) => {
      const stored = data.inputs?.[portId];
      const reference =
        getVisualWorkflowDataEdgeBinding({ nodeId: id, portId, edges: storedEdges }) ??
        (stored?.kind === "reference" ? stored : undefined);
      if (!reference) return undefined;
      return {
        step: stepName(reference.nodeId) ?? reference.nodeId,
        field: reference.path.join("."),
      };
    },
  };
  const summary = describeVisualWorkflowNode(intl, data.config, lookups);
  const subtitle = data.previewSubtitle ?? summary.subtitle;
  const settingsToSet = summary.rows.filter((row) => row.needsChoice).length;

  const mergeInputs = data.config.kind === "logic.merge" ? data.config.inputs : [];
  // The card draws the outputs the connection check and the compiler accept. An ordinary step's
  // main output (listed with null, its id before outputs had ids) has no label.
  const allowedOutputs = getAllowedExecutionSourceHandles({
    type: data.catalogType,
    config: data.config,
  });
  const outputIds = allowedOutputs.filter((handle): handle is string => handle !== null);
  const describeOutput = (outputId: string): Omit<ExecutionOutput, "top"> => {
    if (outputId === "success" && allowedOutputs.includes(null)) {
      return { id: outputId, label: null, ariaLabel: "Execution success" };
    }
    if (data.config.kind === "logic.switch") {
      const index = data.config.cases.findIndex((caseEntry) => caseEntry.id === outputId);
      if (index >= 0) {
        const label = intl.formatMessage(messages.switchCaseHandle, { index: index + 1 });
        return { id: outputId, label, ariaLabel: label };
      }
    }
    if (data.config.kind === "logic.sequence") {
      const output = data.config.outputs.find((entry) => entry.id === outputId);
      if (output) {
        return { id: outputId, label: output.label, ariaLabel: `Sequence output: ${output.label}` };
      }
    }
    const look =
      data.catalogType === "logic.try_catch" && outputId === "success"
        ? TRY_CATCH_SUCCESS_LOOK
        : EXECUTION_OUTPUT_LOOK[outputId];
    return look
      ? {
          id: outputId,
          label: intl.formatMessage(look.message),
          ariaLabel: look.ariaLabel,
          className: look.className,
        }
      : { id: outputId, label: outputId, ariaLabel: outputId };
  };
  // A lone output stays on the input's row; several are spread evenly down the execution zone.
  const outputs: ExecutionOutput[] = outputIds.map((outputId, index) => ({
    ...describeOutput(outputId),
    top:
      outputIds.length > 1
        ? spreadTop(index, outputIds.length)
        : showPorts
          ? { top: EXECUTION_MAIN_ROW_TOP }
          : undefined,
  }));
  // React Flow measures a step's handles when it is first drawn. A handle added or moved later
  // (the error branch, a declared output) takes no wire until the step is measured again.
  const updateNodeInternals = useUpdateNodeInternals();
  const handleLayout = [
    showPorts ? "ports:shown" : "ports:hidden",
    ...mergeInputs.map((input) => `input:${input.id}`),
    ...outputs.map((output) => `output:${output.id}`),
    ...dataPorts.inputs.map((port) => `data-input:${port.id}`),
    ...dataPorts.outputs.map((port) => `data-output:${port.id}`),
  ].join("\n");
  const measuredHandleLayout = useRef(handleLayout);
  useEffect(() => {
    if (measuredHandleLayout.current !== handleLayout) {
      measuredHandleLayout.current = handleLayout;
      updateNodeInternals(id);
    }
  }, [handleLayout, id, updateNodeInternals]);
  const showAddButtons = !data.hideAddAction && outputs.length > 0;
  const hasOutputLabels = outputs.some((output) => output.label !== null);

  const addFromHandle = (handleId?: string) => {
    onAddFromNode({
      nodeId: id,
      handleId,
    });
  };

  // The most handles that are spread evenly down one side of the step.
  const spreadExecutionHandleCount = Math.max(mergeInputs.length, outputs.length);
  const executionZoneHeight = showPorts
    ? Math.max(EXECUTION_ZONE_MIN_HEIGHT, (spreadExecutionHandleCount + 1) * EXECUTION_HANDLE_PITCH)
    : null;

  return (
    <Card
      aria-busy={data.runStatus === "running"}
      style={
        {
          minHeight: getVisualNodeDimensions(data.catalogType, data.config).height,
          [EXECUTION_ZONE_VARIABLE]: executionZoneHeight ? `${executionZoneHeight}px` : "100%",
        } as CSSProperties
      }
      className={cn(
        // The lift on hover says the card opens; selecting it opens its settings.
        "group/card relative w-[280px] cursor-pointer gap-0 overflow-visible! rounded-xl p-3 shadow-resting transition-shadow hover:shadow-raised motion-reduce:transition-none",
        data.runStatus === "running" ? "ring-2 ring-primary/70" : null,
        data.runStatus === "succeeded" ? "border-success-border bg-success-muted" : null,
        data.runStatus === "failed" ? "border-destructive-border bg-destructive-muted" : null,
      )}
    >
      {/* Mounted only while selected: React Flow's toolbar follows the viewport even when hidden. */}
      {selected ? <VisualWorkflowStepToolbar nodeId={id} /> : null}
      {/* A selected, pointed or fresh step shows that band alone; its issue mark still says it
          has a problem. The band comes before the handles, which are drawn over it. */}
      {selected || isPointed || isFresh || hasIssue ? (
        <span
          aria-hidden
          data-slot="step-band"
          className={cn(
            STEP_BAND_CLASS,
            selected
              ? STEP_BAND_TONE_CLASS.selected
              : isPointed
                ? STEP_BAND_TONE_CLASS.pointed
                : isFresh
                  ? STEP_BAND_TONE_CLASS.fresh
                  : STEP_BAND_TONE_CLASS.issue,
          )}
        />
      ) : null}
      {hasIssue ? (
        <Tooltip>
          <TooltipTrigger render={<span className="absolute top-2 right-2 text-destructive" />}>
            <WarningCircleIcon className="size-3.5" />
            <VisuallyHidden>{intl.formatMessage(messages.stepHasIssue)}</VisuallyHidden>
          </TooltipTrigger>
          <TooltipContent>{intl.formatMessage(messages.stepHasIssue)}</TooltipContent>
        </Tooltip>
      ) : null}
      {runsForReal ? (
        <Tooltip>
          <TooltipTrigger render={<span className="absolute top-2 left-2 text-warning" />}>
            <BroadcastIcon weight="bold" className="size-3.5" />
            <VisuallyHidden>{intl.formatMessage(messages.stepRunsForReal)}</VisuallyHidden>
          </TooltipTrigger>
          <TooltipContent>{intl.formatMessage(messages.stepRunsForReal)}</TooltipContent>
        </Tooltip>
      ) : null}
      {isTrigger ? (
        <Tooltip>
          <TooltipTrigger render={<span className="absolute top-2 left-2 text-primary" />}>
            {createElement(TRIGGER_BADGE_ICON, { className: "size-3.5" })}
            <VisuallyHidden>{intl.formatMessage(messages.triggerBadge)}</VisuallyHidden>
          </TooltipTrigger>
          <TooltipContent>{intl.formatMessage(messages.triggerBadge)}</TooltipContent>
        </Tooltip>
      ) : data.config.kind === "logic.merge" ? (
        mergeInputs.map((input, index) => (
          <Fragment key={input.id}>
            <ExecutionHandle
              id={input.id}
              position={Position.Left}
              type="target"
              aria-label={intl.formatMessage(messages.mergeInput, { name: input.name })}
              style={spreadTop(index, mergeInputs.length)}
              connected={isExecutionHandleConnected(edges, id, "target", input.id)}
            />
            <div
              className={cn(EXECUTION_LABEL_CLASS, "left-3")}
              style={spreadTop(index, mergeInputs.length)}
            >
              <Text tagName="span" maxWidth="3.5rem" lineClamp={1} size="inherit">
                {input.name}
              </Text>
            </div>
          </Fragment>
        ))
      ) : (
        <ExecutionHandle
          id="input"
          style={showPorts ? { top: EXECUTION_MAIN_ROW_TOP } : undefined}
          position={Position.Left}
          type="target"
          aria-label={intl.formatMessage(messages.executionInput)}
          connected={isExecutionHandleConnected(edges, id, "target", "input")}
        />
      )}
      {outputs.map((output) => (
        <Fragment key={output.id}>
          <ExecutionHandle
            id={output.id}
            position={Position.Right}
            type="source"
            aria-label={output.ariaLabel}
            className={output.className}
            style={output.top}
            connected={isExecutionHandleConnected(edges, id, "source", output.id)}
          />
          {output.label !== null || showAddButtons ? (
            <div
              className={cn(EXECUTION_LABEL_CLASS, "right-3", output.className)}
              style={output.top ?? { top: "50%" }}
            >
              {showAddButtons ? (
                <VisualWorkflowQuickAddButton
                  className="pointer-events-auto size-5"
                  handleId={output.id}
                  label={
                    output.label === null
                      ? intl.formatMessage(messages.addNode)
                      : intl.formatMessage(messages.addNodeFromHandle, { handle: output.label })
                  }
                  onAdd={addFromHandle}
                />
              ) : null}
              {output.label !== null ? (
                <Text tagName="span" maxWidth="4rem" lineClamp={1} size="inherit">
                  {output.label}
                </Text>
              ) : null}
            </div>
          ) : null}
        </Fragment>
      ))}

      <div
        className={cn(
          "flex min-w-0 flex-col items-center justify-center gap-1.5 pt-1 text-center",
          // Clear of the handle labels, which sit inside the card's sides.
          mergeInputs.length > 0 ? "pl-14" : null,
          hasOutputLabels ? "pr-20" : showAddButtons ? "pr-7" : null,
        )}
        style={
          executionZoneHeight
            ? { minHeight: executionZoneHeight - EXECUTION_ZONE_INSET }
            : undefined
        }
      >
        {createElement(catalog.icon, { className: "size-7 text-foreground" })}
        <Tooltip whenTruncated>
          <TooltipTrigger
            render={<Text size="small" weight="medium" tone="content" minWidth="0" lineClamp={1} />}
          >
            {title}
          </TooltipTrigger>
          <TooltipContent>{title}</TooltipContent>
        </Tooltip>
        <Tooltip whenTruncated>
          <TooltipTrigger render={<Text size="xsmall" tone="subtle" minWidth="0" lineClamp={1} />}>
            {subtitle}
          </TooltipTrigger>
          <TooltipContent>{subtitle}</TooltipContent>
        </Tooltip>
      </div>

      {summary.rows.length > 0 ? (
        <dl className="mt-2 grid gap-1 border-t border-border pt-2 text-xs">
          {summary.rows.map((row, index) => (
            <Row
              key={index}
              spacing="1.5u"
              alignX="spaceBetween"
              alignY="baseline"
              width="auto"
              minWidth="0"
            >
              <Tooltip whenTruncated>
                <TooltipTrigger render={<dt className="min-w-0 truncate text-muted-foreground" />}>
                  {row.label}
                </TooltipTrigger>
                <TooltipContent>{row.label}</TooltipContent>
              </Tooltip>
              <Tooltip whenTruncated>
                <TooltipTrigger
                  render={
                    <dd
                      className={cn(
                        "max-w-[60%] shrink-0 truncate text-right",
                        row.needsChoice ? "text-destructive" : "text-foreground",
                      )}
                    />
                  }
                >
                  {row.value}
                </TooltipTrigger>
                <TooltipContent>{row.value}</TooltipContent>
              </Tooltip>
            </Row>
          ))}
        </dl>
      ) : null}

      {hasDataPorts && !showPorts
        ? [
            ...dataPorts.inputs.map((port) => (
              <DataHandle
                key={`collapsed-input-${port.id}`}
                id={canvasDataHandleId(port.id)}
                type="target"
                position={Position.Left}
                connected={port.connectionCount > 0}
                isConnectable={false}
                aria-hidden
                aria-label={intl.formatMessage(messages.dataInput, {
                  name: port.label,
                  type: port.type,
                })}
                className="pointer-events-none! opacity-0"
                style={COLLAPSED_DATA_HANDLE_STYLE}
              />
            )),
            ...dataPorts.outputs.map((port) => (
              <DataHandle
                key={`collapsed-output-${port.id}`}
                id={canvasDataHandleId(port.id)}
                type="source"
                position={Position.Right}
                connected={port.connectionCount > 0}
                isConnectable={false}
                aria-hidden
                aria-label={intl.formatMessage(messages.dataOutput, {
                  name: port.label,
                  type: port.type,
                })}
                className="pointer-events-none! opacity-0"
                style={COLLAPSED_DATA_HANDLE_STYLE}
              />
            )),
          ]
        : null}

      {showPorts ? (
        <div className="mt-3 grid grid-cols-2 gap-3 border-t border-border pt-2">
          <Rows spacing="0.5u" minWidth="0">
            <p className="text-left text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
              <FormattedMessage
                defaultMessage="Inputs"
                id="xOduwNEWmK"
                description="Workflow node data input ports heading"
              />
            </p>

            <Rows spacing="0.25u">
              {dataPorts.inputs.map((port) => (
                <DataPortLabel
                  key={`data-input-${port.id}`}
                  port={port}
                  direction="input"
                  value={readWorkflowPath(data.lastInput?.config, port.id.split("."))}
                />
              ))}
            </Rows>
          </Rows>

          <Rows spacing="0.5u" minWidth="0">
            <p className="text-right text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
              <FormattedMessage
                defaultMessage="Outputs"
                id="AfVZqT7lYf"
                description="Workflow node data output ports heading"
              />
            </p>

            <Rows spacing="0.25u">
              {dataPorts.outputs.map((port) => (
                <DataPortLabel
                  key={`data-output-${port.id}`}
                  port={port}
                  direction="output"
                  value={readWorkflowPath(data.lastOutput, port.id.split("."))}
                  addLabel={
                    showAddButtons
                      ? intl.formatMessage(messages.addNodeFromHandle, { handle: port.label })
                      : undefined
                  }
                  onAdd={showAddButtons ? addFromHandle : undefined}
                />
              ))}
            </Rows>
          </Rows>
        </div>
      ) : null}
      {data.runStatus && data.runStatus !== "idle" ? (
        <Box
          tagName="p"
          role="status"
          paddingTop="1u"
          textAlign="center"
          textSize="xsmall"
          textTone="subtle"
        >
          {intl.formatMessage(nodeStatusMessages[data.runStatus])}
        </Box>
      ) : null}

      {summary.rows.length > 0 ? (
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-border pt-2 text-2xs">
          <Text tagName="span" size="inherit" tone={settingsToSet > 0 ? "critical" : "subtle"}>
            {settingsToSet > 0
              ? intl.formatMessage(summaryMessages.thingsToSet, { count: settingsToSet })
              : null}
          </Text>
          <span className="inline-flex items-center gap-1 text-muted-foreground group-hover/card:text-primary">
            <PencilSimpleIcon aria-hidden className="size-3" />
            {intl.formatMessage(summaryMessages.editSettings)}
          </span>
        </div>
      ) : showPorts || data.lastOutput || (data.runStatus && data.runStatus !== "idle") ? null : (
        <span
          aria-hidden
          className="pointer-events-none absolute right-3 bottom-2 inline-flex items-center gap-1 text-2xs text-primary opacity-0 transition-opacity group-hover/card:opacity-100 motion-reduce:transition-none"
        >
          <PencilSimpleIcon className="size-3" />
          {intl.formatMessage(summaryMessages.editSettings)}
        </span>
      )}

      {data.lastOutput && Object.keys(data.lastOutput).length > 0 ? (
        <div className="mt-2 max-h-16 overflow-hidden border-t border-border pt-2 text-left text-2xs text-muted-foreground">
          <Text lineClamp={3} font="mono" breakBehavior="all" size="inherit">
            {JSON.stringify(data.lastOutput)}
          </Text>
        </div>
      ) : null}
    </Card>
  );
}
