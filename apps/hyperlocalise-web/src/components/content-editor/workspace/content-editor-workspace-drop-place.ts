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
import type { IntlShape, MessageDescriptor } from "react-intl";
import type { TabDropTarget, WorkspaceDropEdge } from "react-resizable-panels";

import { contentEditorWorkspaceCompassMessages as messages } from "./content-editor-workspace-compass.messages";
import {
  getContentEditorView,
  type ContentEditorViewId,
} from "./views/content-editor-view-registry";
import type {
  ContentEditorLayoutModel,
  ContentEditorLayoutTabset,
} from "./views/content-editor-workspace-layout-model";
import { selectLayoutSlotOf } from "./views/content-editor-workspace-layout-slots";

/*
 * Where a dragged (or keyboard-moved) panel will land, in the words the editor shows:
 * "Below Grid", "Add as a tab in TM", "Into the left rail", "Along the right of the editor".
 * Sides are sides of the screen, so in a right-to-left layout "left" is after the centre.
 */

export type ContentEditorDropSide = "top" | "bottom" | "left" | "right";

export type ContentEditorDropPlace =
  /** Joins the tabs of the panel area that shows `panel`. */
  | { kind: "tab"; panel: ContentEditorViewId }
  /** Splits the panel area that shows `panel`, on `side`. */
  | { kind: "split"; side: ContentEditorDropSide; panel: ContentEditorViewId }
  /** Joins the strip of icons on that side of the editor. */
  | { kind: "rail"; side: "left" | "right" }
  /** Runs along a whole side of the editor. */
  | { kind: "edge"; edge: WorkspaceDropEdge };

const SPLIT_MESSAGES: Record<ContentEditorDropSide, MessageDescriptor> = {
  top: messages.above,
  bottom: messages.below,
  left: messages.leftOf,
  right: messages.rightOf,
};

const EDGE_MESSAGES: Record<WorkspaceDropEdge, MessageDescriptor> = {
  top: messages.alongTop,
  bottom: messages.alongBottom,
  left: messages.alongLeft,
  right: messages.alongRight,
};

/** The caption for a place, such as "Below Grid". */
export function formatContentEditorDropPlace(intl: IntlShape, place: ContentEditorDropPlace) {
  switch (place.kind) {
    case "tab":
      return intl.formatMessage(messages.addAsTab, { panel: panelName(intl, place.panel) });
    case "split":
      return intl.formatMessage(SPLIT_MESSAGES[place.side], {
        panel: panelName(intl, place.panel),
      });
    case "rail":
      return intl.formatMessage(
        place.side === "left" ? messages.intoLeftRail : messages.intoRightRail,
      );
    case "edge":
      return intl.formatMessage(EDGE_MESSAGES[place.edge]);
  }
}

export function panelName(intl: IntlShape, view: ContentEditorViewId) {
  return intl.formatMessage(getContentEditorView(view).title);
}

function findTabset(
  model: ContentEditorLayoutModel,
  id: string,
): ContentEditorLayoutTabset | undefined {
  const visit = (node: ContentEditorLayoutModel["root"]): ContentEditorLayoutTabset | undefined => {
    if (node.type === "tabset") {
      return node.id === id ? node : undefined;
    }
    for (const child of node.children) {
      const found = visit(child);
      if (found) return found;
    }
    return undefined;
  };
  return visit(model.root) ?? model.floating?.find((tabset) => tabset.id === id);
}

/** The panel a tabset shows: its selected tab, which names the area in captions. */
export function shownPanelOf(tabset: ContentEditorLayoutTabset): ContentEditorViewId | null {
  const tab = tabset.tabs.find((candidate) => candidate.id === tabset.selectedId) ?? tabset.tabs[0];
  return tab ? tab.data.view : null;
}

/** Describes a `TabDropTarget` against the model it was chosen from. */
export function contentEditorDropPlaceFromModel(
  model: ContentEditorLayoutModel,
  target: TabDropTarget,
  { isRtl = false }: { isRtl?: boolean } = {},
): ContentEditorDropPlace | null {
  if ("edge" in target) {
    return { kind: "edge", edge: target.edge };
  }
  const tabset = findTabset(model, target.tabsetId);
  if (!tabset) {
    return null;
  }
  const isTabJoin = "index" in target || target.region === "center";
  const isRail = tabset.tabPlacement === "left" || tabset.tabPlacement === "right";
  if (isTabJoin && isRail && ("index" in target || tabset.collapsed)) {
    // Slots are sides in the model: "left" is before the centre, so on the right in RTL.
    const slot = selectLayoutSlotOf(model, tabset.id);
    if (slot === "left" || slot === "right") {
      const isStart = slot === "left";
      return { kind: "rail", side: isStart !== isRtl ? "left" : "right" };
    }
  }
  const panel = shownPanelOf(tabset);
  if (!panel) {
    return null;
  }
  if ("index" in target || target.region === "center") {
    return { kind: "tab", panel };
  }
  return { kind: "split", side: target.region, panel };
}
