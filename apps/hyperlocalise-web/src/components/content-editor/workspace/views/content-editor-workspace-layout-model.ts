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
  normalizeWorkspaceModel,
  type TabNode,
  type TabsetNode,
  type WorkspaceModel,
  type WorkspaceNode,
} from "react-resizable-panels";

import type { ContentEditorFileViewFamily } from "../content-editor-file-view-capabilities";
import {
  CONTENT_EDITOR_VIEWS,
  getContentEditorView,
  type ContentEditorViewId,
} from "./content-editor-view-registry";

/*
 * The dockable workspace's layout: a `WorkspaceModel` whose tabs are registered views.
 * Plain functions over the model, shared by the layout store and the workspace host.
 */

/** Layouts are saved per family, so string files and visual files keep separate layouts. */
export type ContentEditorLayoutFamily = "strings" | "visual";

export type ContentEditorLayoutTabData = { view: ContentEditorViewId };

/** Marks the centre tabset, which holds the surfaces and can't be closed or moved. */
export type ContentEditorLayoutTabsetData = { role: "center" };

export type ContentEditorLayoutModel = WorkspaceModel<
  ContentEditorLayoutTabData,
  ContentEditorLayoutTabsetData
>;
export type ContentEditorLayoutTab = TabNode<ContentEditorLayoutTabData>;
export type ContentEditorLayoutTabset = TabsetNode<
  ContentEditorLayoutTabData,
  ContentEditorLayoutTabsetData
>;
type ContentEditorLayoutNode = WorkspaceNode<
  ContentEditorLayoutTabData,
  ContentEditorLayoutTabsetData
>;

export const CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID = "center";
export const CONTENT_EDITOR_LAYOUT_RIGHT_TABSET_ID = "right";

const LAYOUT_STORAGE_KEY_PREFIX = "content-editor-layout:v1:";

const VISUAL_FILE_FAMILIES: ReadonlySet<ContentEditorFileViewFamily> = new Set([
  "image",
  "video",
  "office",
  "document",
]);

const KNOWN_VIEW_IDS: ReadonlySet<string> = new Set(CONTENT_EDITOR_VIEWS.map((view) => view.id));

/**
 * The right sidebar's tabs: every tool, the ones translators and reviewers use most first.
 * Kept here rather than imported from the Details sections, whose module pulls in the
 * workspace and would form a cycle.
 */
export const CONTENT_EDITOR_LAYOUT_RIGHT_SIDEBAR_VIEWS = [
  "tm",
  "context",
  "key",
  "qa",
  "comments",
  "visual",
  "source",
  "agent",
  "limit",
] as const satisfies readonly ContentEditorViewId[];

/** The surfaces each family's centre starts with, the first one selected. */
const CENTER_SURFACES: Record<ContentEditorLayoutFamily, readonly ContentEditorViewId[]> = {
  strings: ["grid"],
  visual: ["file-preview", "grid"],
};

export function contentEditorLayoutFamilyForFileFamily(
  fileFamily: ContentEditorFileViewFamily,
): ContentEditorLayoutFamily {
  return VISUAL_FILE_FAMILIES.has(fileFamily) ? "visual" : "strings";
}

export function contentEditorLayoutStorageKey(family: ContentEditorLayoutFamily) {
  return `${LAYOUT_STORAGE_KEY_PREFIX}${family}`;
}

export function isContentEditorViewId(value: unknown): value is ContentEditorViewId {
  return typeof value === "string" && KNOWN_VIEW_IDS.has(value);
}

function createViewTab(view: ContentEditorViewId): ContentEditorLayoutTab {
  const isSurface = getContentEditorView(view).kind === "surface";
  return {
    id: view,
    title: view,
    data: { view },
    // Until there's a menu to bring a panel back, no panel can be closed.
    disableClose: true,
    // Surfaces stay in the centre, so a layout never loses the place where you type.
    ...(isSurface ? { disableDrag: true } : {}),
  };
}

function createRightSidebar(): ContentEditorLayoutTabset {
  return {
    type: "tabset",
    id: CONTENT_EDITOR_LAYOUT_RIGHT_TABSET_ID,
    size: "22rem",
    minWidth: "18rem",
    maxWidth: "40rem",
    collapsible: true,
    // A rail of icons on the outer edge, as the Details panel has today.
    tabPlacement: "right",
    selectedId: CONTENT_EDITOR_LAYOUT_RIGHT_SIDEBAR_VIEWS[0],
    tabs: CONTENT_EDITOR_LAYOUT_RIGHT_SIDEBAR_VIEWS.map(createViewTab),
  };
}

function createCenterTabset(views: readonly ContentEditorViewId[]): ContentEditorLayoutTabset {
  return {
    type: "tabset",
    id: CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID,
    data: { role: "center" },
    minWidth: "24rem",
    disableDrag: true,
    selectedId: views[0],
    tabs: views.map(createViewTab),
  };
}

/**
 * Today's side-by-side arrangement: the family's surfaces in the centre, and the Details
 * tools as tabs in a right sidebar that collapses to its header.
 */
export function createDefaultContentEditorLayout(
  family: ContentEditorLayoutFamily,
): ContentEditorLayoutModel {
  return {
    version: 1,
    root: {
      type: "split",
      id: "root",
      orientation: "horizontal",
      children: [createCenterTabset(CENTER_SURFACES[family]), createRightSidebar()],
    },
  };
}

/** Refreshes a saved tab from the registry, or drops it when its view no longer exists. */
function mapSavedTab(tab: TabNode<unknown>): ContentEditorLayoutTab | null {
  const data = tab.data as Partial<ContentEditorLayoutTabData> | null | undefined;
  const view = data?.view ?? tab.id;
  if (!isContentEditorViewId(view) || tab.id !== view) {
    return null;
  }
  return createViewTab(view);
}

function findTabset(node: ContentEditorLayoutNode, id: string): ContentEditorLayoutTabset | null {
  if (node.type === "tabset") {
    return node.id === id ? node : null;
  }
  for (const child of node.children) {
    const found = findTabset(child, id);
    if (found) {
      return found;
    }
  }
  return null;
}

function replaceTabset(
  node: ContentEditorLayoutNode,
  tabset: ContentEditorLayoutTabset,
): ContentEditorLayoutNode {
  if (node.type === "tabset") {
    return node.id === tabset.id ? tabset : node;
  }
  return { ...node, children: node.children.map((child) => replaceTabset(child, tabset)) };
}

function collectTabIds(model: ContentEditorLayoutModel): Set<string> {
  const ids = new Set<string>();
  const visit = (node: ContentEditorLayoutNode) => {
    if (node.type === "tabset") {
      for (const tab of node.tabs) ids.add(tab.id);
      return;
    }
    node.children.forEach(visit);
  };
  visit(model.root);
  for (const tabset of model.floating ?? []) {
    for (const tab of tabset.tabs) ids.add(tab.id);
  }
  return ids;
}

/**
 * Reads a saved layout. Unknown views are dropped and an emptied centre gets its surfaces
 * back. Anything that isn't a usable layout (corrupt JSON, another version, no centre)
 * falls back to the family's default.
 */
export function normalizeContentEditorLayout(
  value: unknown,
  family: ContentEditorLayoutFamily,
): ContentEditorLayoutModel {
  let normalized: ContentEditorLayoutModel | null = null;
  try {
    normalized = normalizeWorkspaceModel<ContentEditorLayoutTabData, ContentEditorLayoutTabsetData>(
      value,
      { mapTab: mapSavedTab },
    );
  } catch {
    normalized = null;
  }
  if (!normalized) {
    return createDefaultContentEditorLayout(family);
  }

  const center = findTabset(normalized.root, CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID);
  if (!center) {
    return createDefaultContentEditorLayout(family);
  }

  const restoredCenter: ContentEditorLayoutTabset = {
    ...center,
    data: { role: "center" },
    collapsible: false,
    collapsed: false,
    disableDrag: true,
  };
  if (center.tabs.length === 0) {
    const present = collectTabIds(normalized);
    const surfaces = CENTER_SURFACES[family].filter((view) => !present.has(view));
    if (surfaces.length === 0) {
      return createDefaultContentEditorLayout(family);
    }
    restoredCenter.tabs = surfaces.map(createViewTab);
    restoredCenter.selectedId = surfaces[0];
  }

  const restored = { ...normalized, root: replaceTabset(normalized.root, restoredCenter) };
  return restoreMissingTools(restored, family);
}

function findFirstToolTabset(node: ContentEditorLayoutNode): ContentEditorLayoutTabset | null {
  if (node.type === "tabset") {
    return node.id === CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID ? null : node;
  }
  for (const child of node.children) {
    const found = findFirstToolTabset(child);
    if (found) {
      return found;
    }
  }
  return null;
}

/**
 * Puts back tools a saved layout doesn't have, such as panels added since it was saved, so
 * no tool is ever out of reach. They join the right sidebar, or else the first tool tabset.
 */
function restoreMissingTools(
  model: ContentEditorLayoutModel,
  family: ContentEditorLayoutFamily,
): ContentEditorLayoutModel {
  const present = collectTabIds(model);
  const missing = CONTENT_EDITOR_LAYOUT_RIGHT_SIDEBAR_VIEWS.filter((view) => !present.has(view));
  if (missing.length === 0) {
    return model;
  }
  const target =
    findTabset(model.root, CONTENT_EDITOR_LAYOUT_RIGHT_TABSET_ID) ??
    findFirstToolTabset(model.root);
  if (!target) {
    return createDefaultContentEditorLayout(family);
  }
  return {
    ...model,
    root: replaceTabset(model.root, {
      ...target,
      tabs: [...target.tabs, ...missing.map(createViewTab)],
      selectedId: target.selectedId ?? missing[0],
    }),
  };
}

function selectedView(tabset: ContentEditorLayoutTabset): ContentEditorViewId | null {
  if (tabset.collapsed) {
    return null;
  }
  const tab = tabset.tabs.find((candidate) => candidate.id === tabset.selectedId) ?? tabset.tabs[0];
  return tab ? tab.data.view : null;
}

/**
 * The views on screen: the selected tab of every tabset that isn't collapsed. While a
 * tabset is maximized it covers the others; floating tabsets stay on top of it.
 */
export function selectVisibleLayoutViews(model: ContentEditorLayoutModel): ContentEditorViewId[] {
  const views: ContentEditorViewId[] = [];
  const add = (tabset: ContentEditorLayoutTabset) => {
    const view = selectedView(tabset);
    if (view && !views.includes(view)) {
      views.push(view);
    }
  };
  const maximized = model.maximizedTabsetId
    ? findTabset(model.root, model.maximizedTabsetId)
    : null;
  if (maximized) {
    add(maximized);
  } else {
    const visit = (node: ContentEditorLayoutNode) => {
      if (node.type === "tabset") {
        add(node);
        return;
      }
      node.children.forEach(visit);
    };
    visit(model.root);
  }
  for (const tabset of model.floating ?? []) {
    add(tabset);
  }
  return views;
}

/**
 * Where a tabset sits around the centre, as the person sees it. The first split it shares
 * with the centre decides: a horizontal split makes it a left or right area, a vertical one
 * a top or bottom area. In a right-to-left layout, "left" is after the centre.
 */
export type ContentEditorLayoutSlot = "left" | "right" | "top" | "bottom";

type LayoutPathStep = { node: ContentEditorLayoutNode; index: number };

function pathTo(node: ContentEditorLayoutNode, id: string): LayoutPathStep[] | null {
  if (node.type === "tabset") {
    return node.id === id ? [] : null;
  }
  for (const [index, child] of node.children.entries()) {
    const rest = pathTo(child, id);
    if (rest) {
      return [{ node, index }, ...rest];
    }
  }
  return null;
}

/** The slot a docked tabset is in, or null for the centre and tabsets outside the layout. */
export function contentEditorLayoutSlotOf(
  model: ContentEditorLayoutModel,
  tabsetId: string,
  { isRtl = false }: { isRtl?: boolean } = {},
): ContentEditorLayoutSlot | null {
  if (tabsetId === CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID) {
    return null;
  }
  const toCenter = pathTo(model.root, CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID);
  const toTabset = pathTo(model.root, tabsetId);
  if (!toCenter || !toTabset) {
    return null;
  }
  for (const [depth, step] of toTabset.entries()) {
    const centerStep = toCenter[depth];
    if (!centerStep || centerStep.node !== step.node || step.node.type !== "split") {
      return null;
    }
    if (centerStep.index === step.index) {
      continue;
    }
    const isBefore = step.index < centerStep.index;
    if (step.node.orientation === "vertical") {
      return isBefore ? "top" : "bottom";
    }
    return isBefore !== isRtl ? "left" : "right";
  }
  return null;
}

function collectTabsets(node: ContentEditorLayoutNode, found: ContentEditorLayoutTabset[] = []) {
  if (node.type === "tabset") {
    found.push(node);
  } else {
    for (const child of node.children) collectTabsets(child, found);
  }
  return found;
}

function updateTabsets(
  node: ContentEditorLayoutNode,
  update: (tabset: ContentEditorLayoutTabset) => ContentEditorLayoutTabset,
): ContentEditorLayoutNode {
  if (node.type === "tabset") {
    return update(node);
  }
  return { ...node, children: node.children.map((child) => updateTabsets(child, update)) };
}

/**
 * Collapses every panel in a slot, or opens them all when they're all collapsed already.
 * Returns null when the slot has no panel that can collapse, so there's nothing to toggle.
 */
export function toggleContentEditorLayoutSlot(
  model: ContentEditorLayoutModel,
  slot: ContentEditorLayoutSlot,
  options: { isRtl?: boolean } = {},
): ContentEditorLayoutModel | null {
  const ids = new Set(
    collectTabsets(model.root)
      .filter((tabset) => tabset.collapsible)
      .filter((tabset) => contentEditorLayoutSlotOf(model, tabset.id, options) === slot)
      .map((tabset) => tabset.id),
  );
  if (ids.size === 0) {
    return null;
  }
  const anyOpen = collectTabsets(model.root).some(
    (tabset) => ids.has(tabset.id) && !tabset.collapsed,
  );
  return {
    ...model,
    root: updateTabsets(model.root, (tabset) =>
      ids.has(tabset.id) ? { ...tabset, collapsed: anyOpen } : tabset,
    ),
  };
}

/** Maximizes the centre over the other panels, or restores them. */
export function toggleContentEditorLayoutCenterMaximized(
  model: ContentEditorLayoutModel,
): ContentEditorLayoutModel {
  const { maximizedTabsetId, ...rest } = model;
  if (maximizedTabsetId === CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID) {
    return rest;
  }
  return { ...rest, maximizedTabsetId: CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID };
}
