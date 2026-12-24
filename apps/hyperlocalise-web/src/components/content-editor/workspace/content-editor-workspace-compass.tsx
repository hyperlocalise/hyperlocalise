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
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useIntl } from "react-intl";
import type { TabDropRegion, WorkspaceDropEdge } from "react-resizable-panels";

import { cn } from "@/lib/primitives/cn";
import { Text } from "@/components/ui/typography";

import { contentEditorWorkspaceCompassMessages as messages } from "./content-editor-workspace-compass.messages";
import { useContentEditorWorkspace } from "./content-editor-workspace-context";
import {
  formatContentEditorDropPlace,
  type ContentEditorDropPlace,
  type ContentEditorDropSide,
} from "./content-editor-workspace-drop-place";
import { CONTENT_EDITOR_TIPS } from "./store/content-editor-guidance-store";
import { isContentEditorViewId } from "./views/content-editor-workspace-layout-model";

/*
 * The docking compass: while a panel is dragged, five targets over the panel area under the
 * pointer (tab it in, or split it on a side) and four at the edges of the editor, with a
 * caption saying where the panel will land.
 *
 * `Workspace` picks the drop target from where the pointer is: the outer quarter of a panel
 * area splits it on that side, its middle adds a tab, and the outer 16px of the editor runs
 * along that edge. Each compass target is drawn inside the zone that gives its target, so
 * dropping on it gives that `TabDropTarget`, and dropping anywhere else keeps the pointer
 * zones. The overlay ignores the pointer and reads everything from the workspace's
 * `data-*` attributes, so it also works in popout windows (each renders its own compass).
 */

/** The drag type `Workspace` puts on its own drags between windows. */
const WORKSPACE_DRAG_TYPE = "application/x-react-resizable-panels-workspace";
/** `Workspace` splits a panel area when the pointer is within this share of a side. */
const REGION_ZONE = 0.25;
/** `Workspace` docks along an edge when the pointer is within this many px of it. */
const EDGE_ZONE_PX = 16;
const PAD_PX = 32;
const PAD_GAP_PX = 4;
const EDGE_PAD_THICKNESS_PX = 12;
const EDGE_PAD_LENGTH_PX = 56;
/** A drag that sends no `dragover` for this long has left the window or ended. */
const DRAG_STALE_MS = 250;

type Point = { x: number; y: number };
type Box = { left: number; top: number; width: number; height: number };

export type ContentEditorCompassSnapshot = {
  /** Targets over the panel area under the pointer, and where they're drawn. */
  regions: { region: TabDropRegion; box: Box }[];
  /** Targets at the editor's edges. */
  edges: { edge: WorkspaceDropEdge; box: Box }[];
  activeRegion: TabDropRegion | null;
  activeEdge: WorkspaceDropEdge | null;
  place: ContentEditorDropPlace | null;
};

function relativeBox(rect: DOMRect, origin: DOMRect): Box {
  return {
    left: rect.left - origin.left,
    top: rect.top - origin.top,
    width: rect.width,
    height: rect.height,
  };
}

/** The closest element matching `selector` that belongs to `workspace`, not a nested one. */
function closestInWorkspace(element: Element | null, selector: string, workspace: Element) {
  const found = element?.closest(selector) ?? null;
  return found && found.closest("[data-workspace]") === workspace ? found : null;
}

function ownTabs(tabset: Element, workspace: Element) {
  return Array.from(tabset.querySelectorAll<HTMLElement>("[data-tab]")).filter(
    (tab) => closestInWorkspace(tab, "[data-tabset-id]", workspace) === tabset,
  );
}

/** The panel a tabset shows, from its selected tab (tab ids are view ids). */
function shownPanel(tabset: Element, workspace: Element) {
  const tabs = ownTabs(tabset, workspace);
  const id = (tabs.find((tab) => tab.hasAttribute("data-tab-selected")) ?? tabs[0])?.dataset.tabId;
  return isContentEditorViewId(id) ? id : null;
}

function isRailTabset(tabset: Element, workspace: Element) {
  const placement = ownTabs(tabset, workspace)[0]?.dataset.tabPlacement;
  return placement === "left" || placement === "right";
}

/** A rail's side of the screen, from where it sits in the editor. */
function railSide(tabset: Element, workspace: Element): "left" | "right" {
  const rect = tabset.getBoundingClientRect();
  const bounds = workspace.getBoundingClientRect();
  return rect.left + rect.width / 2 < bounds.left + bounds.width / 2 ? "left" : "right";
}

function tabPanelsOf(tabset: Element, workspace: Element) {
  return (
    Array.from(tabset.querySelectorAll("[data-tab-panels]")).find(
      (panels) => closestInWorkspace(panels, "[data-tabset-id]", workspace) === tabset,
    ) ?? null
  );
}

/** Where the five inner targets go: each inside the pointer zone that gives its region. */
function regionBoxes(panels: Box, regions: TabDropRegion[]) {
  const size = Math.max(16, Math.min(PAD_PX, panels.width / 4, panels.height / 4));
  const centerX = panels.left + panels.width / 2;
  const centerY = panels.top + panels.height / 2;
  const insetX = Math.max(size / 2, panels.width * REGION_ZONE - size / 2 - PAD_GAP_PX);
  const insetY = Math.max(size / 2, panels.height * REGION_ZONE - size / 2 - PAD_GAP_PX);
  const at = (x: number, y: number): Box => ({
    left: x - size / 2,
    top: y - size / 2,
    width: size,
    height: size,
  });
  const centers: Record<TabDropRegion, Box> = {
    center: at(centerX, centerY),
    left: at(panels.left + insetX, centerY),
    right: at(panels.left + panels.width - insetX, centerY),
    top: at(centerX, panels.top + insetY),
    bottom: at(centerX, panels.top + panels.height - insetY),
  };
  return regions.map((region) => ({ region, box: centers[region] }));
}

/** Where the four outer targets go: flush with each edge, inside its 16px zone. */
function edgeBoxes(layout: Box): ContentEditorCompassSnapshot["edges"] {
  const thickness = Math.min(EDGE_PAD_THICKNESS_PX, EDGE_ZONE_PX - 2);
  const midX = layout.left + layout.width / 2 - EDGE_PAD_LENGTH_PX / 2;
  const midY = layout.top + layout.height / 2 - EDGE_PAD_LENGTH_PX / 2;
  return [
    {
      edge: "top",
      box: { left: midX, top: layout.top + 1, width: EDGE_PAD_LENGTH_PX, height: thickness },
    },
    {
      edge: "bottom",
      box: {
        left: midX,
        top: layout.top + layout.height - thickness - 1,
        width: EDGE_PAD_LENGTH_PX,
        height: thickness,
      },
    },
    {
      edge: "left",
      box: { left: layout.left + 1, top: midY, width: thickness, height: EDGE_PAD_LENGTH_PX },
    },
    {
      edge: "right",
      box: {
        left: layout.left + layout.width - thickness - 1,
        top: midY,
        width: thickness,
        height: EDGE_PAD_LENGTH_PX,
      },
    },
  ];
}

/** The regions a dragged tab can use on a panel area, as `Workspace` and our rules allow. */
function allowedRegions(tabset: Element, workspace: Element, draggedTabId: string | null) {
  if (tabset.hasAttribute("data-tabset-collapsed")) {
    return [];
  }
  const tabs = ownTabs(tabset, workspace);
  const holdsDragged =
    draggedTabId !== null && tabs.some((tab) => tab.dataset.tabId === draggedTabId);
  // The centre takes surfaces only; tools can split it (see disableContentEditorLayoutDrop).
  const isCenter = (tabset as HTMLElement).dataset.tabsetId === "center";
  const canTab = !holdsDragged && !isCenter;
  // An area that only holds the dragged tab can't be split by it.
  const canSplit =
    !tabset.hasAttribute("data-tabset-floating") && !(holdsDragged && tabs.length <= 1);
  const regions: TabDropRegion[] = [];
  if (canTab) regions.push("center");
  if (canSplit) regions.push("top", "bottom", "left", "right");
  return regions;
}

/**
 * Reads the compass from the workspace: the panel area under `pointer`, the targets it
 * offers, and the target `Workspace` chose (its drop indicator's `data-region` or
 * `data-edge`, or a tab marked `data-drop-before`/`data-drop-after`).
 */
export function readContentEditorCompass(
  workspace: HTMLElement,
  container: HTMLElement,
  pointer: Point | null,
): ContentEditorCompassSnapshot {
  const origin = container.getBoundingClientRect();
  const doc = workspace.ownerDocument;
  const draggedTabId =
    Array.from(workspace.querySelectorAll<HTMLElement>("[data-tab-dragging]")).find(
      (tab) => closestInWorkspace(tab, "[data-tab]", workspace) === tab,
    )?.dataset.tabId ?? null;

  const hit = pointer ? doc.elementFromPoint(pointer.x, pointer.y) : null;
  const hovered = closestInWorkspace(hit, "[data-tabset-id]", workspace);
  const panels = hovered ? tabPanelsOf(hovered, workspace) : null;
  const regions =
    hovered && panels
      ? regionBoxes(
          relativeBox(panels.getBoundingClientRect(), origin),
          allowedRegions(hovered, workspace, draggedTabId),
        )
      : [];

  const layout = workspace.querySelector("[data-workspace-layout]") ?? workspace;
  const tabsetCount = workspace.querySelectorAll("[data-tabset-id]").length;
  // An edge lined by a rail (a tab strip) adds the panel to the rail instead, so it gets
  // no edge target: the rail's own caption says so.
  const edges =
    // The panels library marks the overlay that holds a maximized panel, not the workspace.
    workspace.querySelector("[data-workspace-maximized]") !== null || tabsetCount < 2
      ? []
      : edgeBoxes(relativeBox(layout.getBoundingClientRect(), origin)).filter(({ box }) => {
          const under = doc.elementFromPoint(
            origin.left + box.left + box.width / 2,
            origin.top + box.top + box.height / 2,
          );
          return !closestInWorkspace(under, "[data-tabset-header]", workspace);
        });

  const indicator = Array.from(
    workspace.querySelectorAll<HTMLElement>("[data-drop-indicator]"),
  ).find((element) => element.closest("[data-workspace]") === workspace);
  const activeEdge = (indicator?.dataset.edge as WorkspaceDropEdge | undefined) ?? null;
  const activeRegion = (indicator?.dataset.region as TabDropRegion | undefined) ?? null;

  let place: ContentEditorDropPlace | null = null;
  if (activeEdge) {
    place = { kind: "edge", edge: activeEdge };
  } else if (activeRegion && hovered) {
    const panel = shownPanel(hovered, workspace);
    if (
      activeRegion === "center" &&
      isRailTabset(hovered, workspace) &&
      hovered.hasAttribute("data-tabset-collapsed")
    ) {
      place = { kind: "rail", side: railSide(hovered, workspace) };
    } else if (panel) {
      place =
        activeRegion === "center"
          ? { kind: "tab", panel }
          : { kind: "split", side: activeRegion as ContentEditorDropSide, panel };
    }
  } else {
    const marked = Array.from(
      workspace.querySelectorAll<HTMLElement>("[data-drop-before], [data-drop-after]"),
    ).find((tab) => closestInWorkspace(tab, "[data-tab]", workspace) === tab);
    const tabset = marked ? closestInWorkspace(marked, "[data-tabset-id]", workspace) : null;
    if (tabset && isRailTabset(tabset, workspace)) {
      place = { kind: "rail", side: railSide(tabset, workspace) };
    } else if (tabset) {
      const panel = shownPanel(tabset, workspace);
      place = panel ? { kind: "tab", panel } : null;
    }
  }

  return {
    regions,
    edges,
    activeRegion: hovered ? activeRegion : null,
    activeEdge,
    place,
  };
}

/** True while a tab or tabset of a workspace in this document is dragged by the pointer. */
function isPointerDragInProgress(doc: Document) {
  return !!doc.querySelector(
    "[data-workspace] [data-tab-dragging], [data-workspace] [data-tabset-dragging], [data-drag-preview]",
  );
}

/**
 * Follows drags over one workspace: native drags (mouse drags between windows, as
 * `dragGroup` makes them) by their `dragover` events, and pointer drags (touch and pen)
 * by `pointermove` while a tab is marked as dragging.
 */
function useWorkspaceDrag(containerRef: RefObject<HTMLElement | null>) {
  const [pointer, setPointer] = useState<Point | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const doc = container.ownerDocument;
    let staleTimer: ReturnType<typeof setTimeout> | undefined;
    let endFrame = 0;

    const end = () => {
      clearTimeout(staleTimer);
      setIsDragging(false);
      setPointer(null);
    };
    const onDragOver = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes(WORKSPACE_DRAG_TYPE)) {
        return;
      }
      setIsDragging(true);
      setPointer({ x: event.clientX, y: event.clientY });
      clearTimeout(staleTimer);
      staleTimer = setTimeout(end, DRAG_STALE_MS);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!isPointerDragInProgress(doc)) {
        return;
      }
      cancelAnimationFrame(endFrame);
      setIsDragging(true);
      setPointer({ x: event.clientX, y: event.clientY });
    };
    // The workspace clears its drag state in the same event; check on the next frame.
    const onPointerEnd = () => {
      cancelAnimationFrame(endFrame);
      endFrame = requestAnimationFrame(() => {
        if (!isPointerDragInProgress(doc)) {
          end();
        }
      });
    };

    doc.addEventListener("dragenter", onDragOver, true);
    doc.addEventListener("dragover", onDragOver, true);
    doc.addEventListener("drop", end, true);
    doc.addEventListener("dragend", end, true);
    doc.addEventListener("pointermove", onPointerMove, true);
    doc.addEventListener("pointerup", onPointerEnd, true);
    doc.addEventListener("pointercancel", onPointerEnd, true);
    doc.addEventListener("keydown", onPointerEnd, true);
    return () => {
      clearTimeout(staleTimer);
      cancelAnimationFrame(endFrame);
      doc.removeEventListener("dragenter", onDragOver, true);
      doc.removeEventListener("dragover", onDragOver, true);
      doc.removeEventListener("drop", end, true);
      doc.removeEventListener("dragend", end, true);
      doc.removeEventListener("pointermove", onPointerMove, true);
      doc.removeEventListener("pointerup", onPointerEnd, true);
      doc.removeEventListener("pointercancel", onPointerEnd, true);
      doc.removeEventListener("keydown", onPointerEnd, true);
    };
  }, [containerRef]);

  return { isDragging, pointer };
}

function CompassPad({
  box,
  active,
  marker,
  name,
}: {
  box: Box;
  active: boolean;
  /** Which part of the pad is filled: the whole middle, or one side. */
  marker: TabDropRegion;
  name: string;
}) {
  return (
    <div
      data-compass-target={name}
      data-active={active || undefined}
      className={cn(
        "absolute rounded-md border bg-background/95 p-1 shadow-resting transition-colors",
        active ? "border-primary ring-2 ring-primary/40" : "border-primary-border",
      )}
      style={box}
    >
      <div className="relative size-full rounded-sm border border-dashed border-primary-border">
        <div
          className={cn(
            "absolute rounded-xs",
            active ? "bg-primary-solid" : "bg-primary-solid/35",
            marker === "center" && "inset-1",
            marker === "top" && "inset-x-0 top-0 h-1/2",
            marker === "bottom" && "inset-x-0 bottom-0 h-1/2",
            marker === "left" && "inset-y-0 left-0 w-1/2",
            marker === "right" && "inset-y-0 right-0 w-1/2",
          )}
        />
      </div>
    </div>
  );
}

function EdgePad({ box, active, edge }: { box: Box; active: boolean; edge: WorkspaceDropEdge }) {
  return (
    <div
      data-compass-target={`edge-${edge}`}
      data-active={active || undefined}
      className={cn(
        "absolute rounded-full border shadow-resting transition-colors",
        active ? "border-primary bg-primary-solid" : "border-primary-border bg-primary-muted",
      )}
      style={box}
    />
  );
}

/**
 * Draws the compass and caption over a workspace. `container` wraps the workspace and is
 * the overlay's positioning parent. `keyboardPlace` is where a tab moved with Ctrl+M
 * would go, so keyboard moves get the same caption.
 */
export function ContentEditorWorkspaceCompass({
  containerRef,
  keyboardPlace,
}: {
  containerRef: RefObject<HTMLElement | null>;
  keyboardPlace: ContentEditorDropPlace | null;
}) {
  const intl = useIntl();
  const guidance = useContentEditorWorkspace().guidance;
  const { isDragging, pointer } = useWorkspaceDrag(containerRef);
  const [snapshot, setSnapshot] = useState<ContentEditorCompassSnapshot | null>(null);
  const [showHint, setShowHint] = useState(false);
  const hintShownRef = useRef(false);

  const measure = useCallback(() => {
    const container = containerRef.current;
    const workspace = container?.querySelector<HTMLElement>("[data-workspace]");
    setSnapshot(
      container && workspace ? readContentEditorCompass(workspace, container, pointer) : null,
    );
  }, [containerRef, pointer]);

  // The workspace updates its drop indicator after the same event, so read it a frame later.
  useEffect(() => {
    if (!isDragging) {
      setSnapshot(null);
      return;
    }
    const frame = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(frame);
  }, [isDragging, measure]);

  // The first drag explains itself once; the hint stays until that drag ends.
  useEffect(() => {
    if (isDragging && !hintShownRef.current && !guidance.hasSeen(CONTENT_EDITOR_TIPS.dragHint)) {
      hintShownRef.current = true;
      setShowHint(true);
    }
    if (!isDragging && hintShownRef.current) {
      guidance.markSeen(CONTENT_EDITOR_TIPS.dragHint);
      setShowHint(false);
    }
  }, [guidance, isDragging]);

  const place = isDragging ? (snapshot?.place ?? null) : keyboardPlace;
  if (!isDragging && !keyboardPlace) {
    return null;
  }

  return (
    <div
      aria-hidden
      data-content-editor-compass=""
      className="pointer-events-none absolute inset-0 z-30 overflow-hidden"
    >
      {isDragging && snapshot ? (
        <>
          {snapshot.regions.map(({ region, box }) => (
            <CompassPad
              key={region}
              box={box}
              marker={region}
              name={region}
              active={snapshot.activeRegion === region}
            />
          ))}
          {snapshot.edges.map(({ edge, box }) => (
            <EdgePad key={edge} box={box} edge={edge} active={snapshot.activeEdge === edge} />
          ))}
        </>
      ) : null}
      {showHint || place ? (
        <div className="absolute inset-x-0 top-2 flex justify-center px-4">
          <div
            data-compass-caption=""
            className="max-w-full rounded-md border border-border bg-popover px-3 py-1.5 text-center text-xs text-popover-foreground shadow-floating"
          >
            {place ? (
              <Text tagName="div" weight="medium" size="inherit">
                {formatContentEditorDropPlace(intl, place)}
              </Text>
            ) : null}
            {showHint ? (
              <Box paddingTop={place ? "0.25u" : "0"} textTone="subtle">
                {intl.formatMessage(messages.dragHint)}
              </Box>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
