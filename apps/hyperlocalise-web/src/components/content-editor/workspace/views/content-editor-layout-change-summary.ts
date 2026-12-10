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
import type { ContentEditorLayoutPresetId } from "./content-editor-layout-presets";
import type { ContentEditorViewId, ContentEditorViewSlot } from "./content-editor-view-registry";
import type {
  ContentEditorLayoutModel,
  ContentEditorLayoutNode,
  ContentEditorLayoutTabset,
} from "./content-editor-workspace-layout-model";
import { listLayoutTabsets, selectLayoutSlotOf } from "./content-editor-workspace-layout-slots";

/*
 * What a layout change did, in a form the undo toast can put in one sentence
 * ("QA moved next to Grid"). Null means the change doesn't get a toast.
 */

export type ContentEditorLayoutChangeSummary =
  | { kind: "moved"; view: ContentEditorViewId; slot: ContentEditorViewSlot | null }
  | { kind: "beside"; view: ContentEditorViewId; neighbor: ContentEditorViewId }
  | { kind: "joined"; view: ContentEditorViewId; neighbor: ContentEditorViewId }
  | { kind: "floated"; view: ContentEditorViewId }
  | { kind: "popped-out"; view: ContentEditorViewId }
  | { kind: "hidden"; view: ContentEditorViewId }
  | { kind: "shown"; view: ContentEditorViewId }
  | { kind: "preset"; preset: ContentEditorLayoutPresetId }
  | { kind: "reset" }
  | { kind: "changed" };

type Placement = { tabset: ContentEditorLayoutTabset; floating: boolean; index: number };

function placements(model: ContentEditorLayoutModel) {
  const byView = new Map<ContentEditorViewId, Placement>();
  const add = (tabset: ContentEditorLayoutTabset, floating: boolean) => {
    tabset.tabs.forEach((tab, index) => byView.set(tab.data.view, { tabset, floating, index }));
  };
  for (const tabset of listLayoutTabsets(model.root)) add(tabset, false);
  for (const tabset of model.floating ?? []) add(tabset as ContentEditorLayoutTabset, true);
  return byView;
}

function selectedViewOf(tabset: ContentEditorLayoutTabset): ContentEditorViewId | null {
  const tab = tabset.tabs.find((candidate) => candidate.id === tabset.selectedId) ?? tabset.tabs[0];
  return tab ? tab.data.view : null;
}

function firstViewIn(node: ContentEditorLayoutNode): ContentEditorViewId | null {
  if (node.type === "tabset") {
    return selectedViewOf(node);
  }
  for (const child of node.children) {
    const view = firstViewIn(child);
    if (view) return view;
  }
  return null;
}

/** The view shown next to a tabset in the split it sits in, for "moved next to …". */
function neighborOf(root: ContentEditorLayoutNode, tabsetId: string): ContentEditorViewId | null {
  if (root.type === "tabset") {
    return null;
  }
  const index = root.children.findIndex((child) => child.id === tabsetId);
  if (index >= 0) {
    const sibling = root.children[index - 1] ?? root.children[index + 1];
    return sibling ? firstViewIn(sibling) : null;
  }
  for (const child of root.children) {
    const found = neighborOf(child, tabsetId);
    if (found) return found;
  }
  return null;
}

function describeMove(
  next: ContentEditorLayoutModel,
  view: ContentEditorViewId,
  placement: Placement,
): ContentEditorLayoutChangeSummary {
  if (placement.floating) {
    return { kind: "floated", view };
  }
  const others = placement.tabset.tabs.filter((tab) => tab.data.view !== view);
  if (others.length > 0) {
    return { kind: "joined", view, neighbor: others[0].data.view };
  }
  const neighbor = neighborOf(next.root, placement.tabset.id);
  if (neighbor) {
    return { kind: "beside", view, neighbor };
  }
  return { kind: "moved", view, slot: selectLayoutSlotOf(next, placement.tabset.id) };
}

/**
 * Describes a change the person made in the workspace (`reason` is the library's).
 * Collapsing, expanding, maximizing and resizing don't get toasts: they're undone in place.
 */
export function describeContentEditorLayoutChange(
  prev: ContentEditorLayoutModel,
  next: ContentEditorLayoutModel,
  reason: string,
): ContentEditorLayoutChangeSummary | null {
  if (!["move", "close", "float", "transfer", "add", "copy"].includes(reason)) {
    return null;
  }
  const before = placements(prev);
  const after = placements(next);
  for (const view of before.keys()) {
    if (!after.has(view)) {
      return reason === "transfer" ? { kind: "popped-out", view } : { kind: "hidden", view };
    }
  }
  for (const [view, placement] of after) {
    if (!before.has(view)) {
      return describeMove(next, view, placement);
    }
  }
  // A dragged tabset moves all of its tabs; name the one it shows.
  let moved: { view: ContentEditorViewId; placement: Placement } | null = null;
  for (const [view, placement] of after) {
    const old = before.get(view)!;
    const slotChanged =
      selectLayoutSlotOf(prev, old.tabset.id) !== selectLayoutSlotOf(next, placement.tabset.id);
    const changed =
      old.tabset.id !== placement.tabset.id || old.floating !== placement.floating || slotChanged;
    if (changed && (!moved || selectedViewOf(placement.tabset) === view)) {
      moved = { view, placement };
    }
  }
  if (moved) {
    return describeMove(next, moved.view, moved.placement);
  }
  const reordered = [...after].some(
    ([view, placement]) => before.get(view)?.index !== placement.index,
  );
  // Dragging a floating panel around isn't worth a toast.
  return reordered ? { kind: "changed" } : null;
}
