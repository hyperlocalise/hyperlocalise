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
import type { ContentEditorViewId, ContentEditorViewSlot } from "./content-editor-view-registry";
import type {
  ContentEditorLayoutModel,
  ContentEditorLayoutNode,
  ContentEditorLayoutTabset,
} from "./content-editor-workspace-layout-model";

/*
 * Where tabsets sit around the centre. A slot is never stored: it's derived from the
 * first split a tabset shares with the centre, so it follows whatever the user drags.
 */

export const CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID = "center";

/** The slots around the centre; the centre itself is `"center"`. */
export type ContentEditorLayoutEdgeSlot = Exclude<ContentEditorViewSlot, "center">;

export function findLayoutTabset(
  node: ContentEditorLayoutNode,
  id: string,
): ContentEditorLayoutTabset | null {
  if (node.type === "tabset") {
    return node.id === id ? node : null;
  }
  for (const child of node.children) {
    const found = findLayoutTabset(child, id);
    if (found) {
      return found;
    }
  }
  return null;
}

/** Every tabset in the layout (not the floating ones), in order. */
export function listLayoutTabsets(node: ContentEditorLayoutNode): ContentEditorLayoutTabset[] {
  if (node.type === "tabset") {
    return [node];
  }
  return node.children.flatMap(listLayoutTabsets);
}

/** Replaces tabsets by id, in the layout and among the floating tabsets. */
export function replaceLayoutTabsets(
  model: ContentEditorLayoutModel,
  update: (tabset: ContentEditorLayoutTabset) => ContentEditorLayoutTabset,
): ContentEditorLayoutModel {
  const visit = (node: ContentEditorLayoutNode): ContentEditorLayoutNode =>
    node.type === "tabset" ? update(node) : { ...node, children: node.children.map(visit) };
  return {
    ...model,
    root: visit(model.root),
    ...(model.floating
      ? {
          floating: model.floating.map(
            (tabset) => update(tabset as ContentEditorLayoutTabset) as typeof tabset,
          ),
        }
      : {}),
  };
}

/** Child indexes from the root to the tabset, or null when it isn't in the layout. */
function pathToTabset(node: ContentEditorLayoutNode, id: string): number[] | null {
  if (node.type === "tabset") {
    return node.id === id ? [] : null;
  }
  for (const [index, child] of node.children.entries()) {
    const path = pathToTabset(child, id);
    if (path) {
      return [index, ...path];
    }
  }
  return null;
}

/**
 * The slot a tabset is in: the side of the centre it's on in the first split they share.
 * Null for floating tabsets and ids that aren't in the layout.
 */
export function selectLayoutSlotOf(
  model: ContentEditorLayoutModel,
  tabsetId: string,
): ContentEditorViewSlot | null {
  if (tabsetId === CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID) {
    return findLayoutTabset(model.root, tabsetId) ? "center" : null;
  }
  const path = pathToTabset(model.root, tabsetId);
  const centerPath = pathToTabset(model.root, CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID);
  if (!path || !centerPath) {
    return null;
  }
  let split: ContentEditorLayoutNode = model.root;
  for (const [depth, index] of path.entries()) {
    if (split.type !== "split") {
      return null;
    }
    const centerIndex = centerPath[depth];
    if (centerIndex !== index) {
      const before = index < centerIndex;
      if (split.orientation === "horizontal") {
        return before ? "left" : "right";
      }
      return before ? "top" : "bottom";
    }
    split = split.children[index];
  }
  return null;
}

/** The tabsets in a slot, in layout order. */
export function selectLayoutSlotTabsets(
  model: ContentEditorLayoutModel,
  slot: ContentEditorViewSlot,
): ContentEditorLayoutTabset[] {
  return listLayoutTabsets(model.root).filter(
    (tabset) => selectLayoutSlotOf(model, tabset.id) === slot,
  );
}

/** A slot is collapsed when none of its tabsets is open, including when it has none. */
export function isLayoutSlotCollapsed(
  model: ContentEditorLayoutModel,
  slot: ContentEditorLayoutEdgeSlot,
): boolean {
  return selectLayoutSlotTabsets(model, slot).every((tabset) => tabset.collapsed);
}

/** Collapses (or expands) every collapsible tabset in a slot. */
export function setLayoutSlotCollapsed(
  model: ContentEditorLayoutModel,
  slot: ContentEditorLayoutEdgeSlot,
  collapsed: boolean,
): ContentEditorLayoutModel {
  const ids = new Set(
    selectLayoutSlotTabsets(model, slot)
      .filter((tabset) => tabset.collapsible && Boolean(tabset.collapsed) !== collapsed)
      .map((tabset) => tabset.id),
  );
  if (ids.size === 0) {
    return model;
  }
  return replaceLayoutTabsets(model, (tabset) =>
    ids.has(tabset.id) ? { ...tabset, collapsed } : tabset,
  );
}

/** The tabset holding a view, floating ones included. */
export function findLayoutViewTabset(
  model: ContentEditorLayoutModel,
  view: ContentEditorViewId,
): ContentEditorLayoutTabset | null {
  const all = [
    ...listLayoutTabsets(model.root),
    ...((model.floating ?? []) as ContentEditorLayoutTabset[]),
  ];
  return all.find((tabset) => tabset.tabs.some((tab) => tab.id === view)) ?? null;
}

function collectSplitIds(node: ContentEditorLayoutNode, ids: Set<string>) {
  if (node.type === "split") {
    ids.add(node.id);
    for (const child of node.children) collectSplitIds(child, ids);
  }
  return ids;
}

/** A split id the layout doesn't use yet, from `base`. */
export function unusedSplitId(root: ContentEditorLayoutNode, base: string) {
  const used = collectSplitIds(root, new Set());
  let id = base;
  for (let n = 2; used.has(id); n += 1) id = `${base}-${n}`;
  return id;
}

/** Puts a tabset at an edge of the workspace, beside everything else. */
export function insertLayoutTabsetAtEdge(
  model: ContentEditorLayoutModel,
  tabset: ContentEditorLayoutTabset,
  slot: ContentEditorLayoutEdgeSlot,
): ContentEditorLayoutModel {
  const orientation = slot === "left" || slot === "right" ? "horizontal" : "vertical";
  const atStart = slot === "left" || slot === "top";
  const root = model.root;
  if (root.type === "split" && root.orientation === orientation) {
    return {
      ...model,
      root: {
        ...root,
        children: atStart ? [tabset, ...root.children] : [...root.children, tabset],
      },
    };
  }
  // The old root fills what the new tabset leaves, so it drops its own size.
  const wrapped = { ...root };
  delete wrapped.size;
  return {
    ...model,
    root: {
      type: "split",
      id: unusedSplitId(root, `split-${slot}`),
      orientation,
      children: atStart ? [tabset, wrapped] : [wrapped, tabset],
    },
  };
}
