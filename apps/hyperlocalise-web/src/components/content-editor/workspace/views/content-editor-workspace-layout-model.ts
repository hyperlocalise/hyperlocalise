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
import {
  CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID,
  findLayoutTabset,
  findLayoutViewTabset,
  insertLayoutTabsetAtEdge,
  replaceLayoutTabsets,
  selectLayoutSlotTabsets,
  type ContentEditorLayoutEdgeSlot,
} from "./content-editor-workspace-layout-slots";

export { CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID };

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
export type ContentEditorLayoutNode = WorkspaceNode<
  ContentEditorLayoutTabData,
  ContentEditorLayoutTabsetData
>;

export const CONTENT_EDITOR_LAYOUT_LEFT_TABSET_ID = "left";
export const CONTENT_EDITOR_LAYOUT_RIGHT_TABSET_ID = "right";

/** Which sidebars start tucked into their rails. */
export type ContentEditorLayoutCollapsedSidebars = { left?: boolean; right?: boolean };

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

/** The left sidebar's tabs: the file tree, as today's files panel. */
export const CONTENT_EDITOR_LAYOUT_LEFT_SIDEBAR_VIEWS = [
  "files",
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

export function createContentEditorLayoutViewTab(
  view: ContentEditorViewId,
): ContentEditorLayoutTab {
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

/**
 * Flags a sidebar always has, even in a saved layout: it collapses into a rail of icons on
 * its outer edge, and the left one stays as a drop target when its last panel moves away.
 */
const SIDEBAR_FLAGS = {
  [CONTENT_EDITOR_LAYOUT_LEFT_TABSET_ID]: {
    collapsible: true,
    tabPlacement: "left",
    keepWhenEmpty: true,
  },
  [CONTENT_EDITOR_LAYOUT_RIGHT_TABSET_ID]: { collapsible: true, tabPlacement: "right" },
} as const satisfies Record<string, Partial<ContentEditorLayoutTabset>>;

function isSidebarId(id: string): id is keyof typeof SIDEBAR_FLAGS {
  return Object.hasOwn(SIDEBAR_FLAGS, id);
}

function createLeftSidebar(collapsed = false): ContentEditorLayoutTabset {
  return {
    type: "tabset",
    id: CONTENT_EDITOR_LAYOUT_LEFT_TABSET_ID,
    size: "16rem",
    minWidth: "12rem",
    maxWidth: "32rem",
    ...SIDEBAR_FLAGS.left,
    collapsed,
    selectedId: CONTENT_EDITOR_LAYOUT_LEFT_SIDEBAR_VIEWS[0],
    tabs: CONTENT_EDITOR_LAYOUT_LEFT_SIDEBAR_VIEWS.map(createContentEditorLayoutViewTab),
  };
}

function createRightSidebar(collapsed = false): ContentEditorLayoutTabset {
  return {
    type: "tabset",
    id: CONTENT_EDITOR_LAYOUT_RIGHT_TABSET_ID,
    size: "22rem",
    minWidth: "18rem",
    maxWidth: "40rem",
    // A rail of icons on the outer edge, as the Details panel has today.
    ...SIDEBAR_FLAGS.right,
    collapsed,
    selectedId: CONTENT_EDITOR_LAYOUT_RIGHT_SIDEBAR_VIEWS[0],
    tabs: CONTENT_EDITOR_LAYOUT_RIGHT_SIDEBAR_VIEWS.map(createContentEditorLayoutViewTab),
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
    tabs: views.map(createContentEditorLayoutViewTab),
  };
}

/**
 * Today's side-by-side arrangement: the files panel in a left sidebar, the family's
 * surfaces in the centre, and the Details tools in a right sidebar. Both sidebars tuck
 * into a rail of icons.
 */
export function createDefaultContentEditorLayout(
  family: ContentEditorLayoutFamily,
  collapsed: ContentEditorLayoutCollapsedSidebars = {},
): ContentEditorLayoutModel {
  return {
    version: 1,
    root: {
      type: "split",
      id: "root",
      orientation: "horizontal",
      children: [
        createLeftSidebar(collapsed.left),
        createCenterTabset(CENTER_SURFACES[family]),
        createRightSidebar(collapsed.right),
      ],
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
  return createContentEditorLayoutViewTab(view);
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

  const center = findLayoutTabset(normalized.root, CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID);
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
    restoredCenter.tabs = surfaces.map(createContentEditorLayoutViewTab);
    restoredCenter.selectedId = surfaces[0];
  }

  const restored = replaceLayoutTabsets(normalized, (tabset) => {
    if (tabset.id === CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID) {
      return restoredCenter;
    }
    return isSidebarId(tabset.id) ? { ...tabset, ...SIDEBAR_FLAGS[tabset.id] } : tabset;
  });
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
  saved: ContentEditorLayoutModel,
  family: ContentEditorLayoutFamily,
): ContentEditorLayoutModel {
  const present = collectTabIds(saved);
  let model = saved;
  // Layouts saved before the files panel joined the workspace get a left sidebar for it.
  const missingLeft = CONTENT_EDITOR_LAYOUT_LEFT_SIDEBAR_VIEWS.filter((view) => !present.has(view));
  if (missingLeft.length > 0) {
    model = findLayoutTabset(model.root, CONTENT_EDITOR_LAYOUT_LEFT_TABSET_ID)
      ? missingLeft.reduce((next, view) => placeLayoutView(next, view, { open: false }), model)
      : insertLayoutTabsetAtEdge(model, createLeftSidebar(), "left");
  }
  const missing = CONTENT_EDITOR_LAYOUT_RIGHT_SIDEBAR_VIEWS.filter((view) => !present.has(view));
  if (missing.length === 0) {
    return model;
  }
  const target =
    findLayoutTabset(model.root, CONTENT_EDITOR_LAYOUT_RIGHT_TABSET_ID) ??
    findFirstToolTabset(model.root);
  if (!target) {
    return createDefaultContentEditorLayout(family);
  }
  return replaceLayoutTabsets(model, (tabset) =>
    tabset.id === target.id
      ? {
          ...tabset,
          tabs: [...tabset.tabs, ...missing.map(createContentEditorLayoutViewTab)],
          selectedId: tabset.selectedId ?? missing[0],
        }
      : tabset,
  );
}

/** Selects a tab in a tabset and, when `open`, expands the tabset. */
function showTabIn(
  model: ContentEditorLayoutModel,
  tabsetId: string,
  view: ContentEditorViewId,
  open: boolean,
): ContentEditorLayoutModel {
  return replaceLayoutTabsets(model, (tabset) =>
    tabset.id === tabsetId && open ? { ...tabset, selectedId: view, collapsed: false } : tabset,
  );
}

/**
 * Adds a view that isn't in the layout to its registry `defaultSlot`: into that slot's
 * sidebar (joining the rail when it's collapsed), or else a new sidebar at that edge.
 */
function placeLayoutView(
  model: ContentEditorLayoutModel,
  view: ContentEditorViewId,
  { open }: { open: boolean },
): ContentEditorLayoutModel {
  const slot = getContentEditorView(view).defaultSlot;
  const tab = createContentEditorLayoutViewTab(view);
  const candidates = selectLayoutSlotTabsets(model, slot);
  const target = candidates.find((tabset) => tabset.collapsible) ?? candidates[0];
  if (target) {
    return replaceLayoutTabsets(model, (tabset) =>
      tabset.id === target.id
        ? {
            ...tabset,
            tabs: [...tabset.tabs, tab],
            selectedId: open || !tabset.selectedId ? view : tabset.selectedId,
            collapsed: open ? false : tabset.collapsed,
          }
        : tabset,
    );
  }
  if (slot === "center") {
    // The centre always exists after normalizing; nothing to place into otherwise.
    return model;
  }
  return insertLayoutTabsetAtEdge(model, createEdgeTabset(model, slot, tab, open), slot);
}

function createEdgeTabset(
  model: ContentEditorLayoutModel,
  slot: ContentEditorLayoutEdgeSlot,
  tab: ContentEditorLayoutTab,
  open: boolean,
): ContentEditorLayoutTabset {
  const isSide = slot === "left" || slot === "right";
  const id = findLayoutTabset(model.root, slot) ? `${slot}-${tab.id}` : slot;
  return {
    type: "tabset",
    id,
    size: isSide ? "20rem" : "14rem",
    collapsible: true,
    collapsed: !open,
    tabPlacement: isSide ? slot : "top",
    ...(slot === "left" ? { keepWhenEmpty: true } : {}),
    selectedId: tab.id,
    tabs: [tab],
  };
}

/**
 * Shows a view: selects its tab and expands its tabset, or, when the layout doesn't have
 * it, puts it in its default slot.
 */
export function openContentEditorLayoutView(
  model: ContentEditorLayoutModel,
  view: ContentEditorViewId,
): ContentEditorLayoutModel {
  const tabset = findLayoutViewTabset(model, view);
  if (tabset) {
    return showTabIn(model, tabset.id, view, true);
  }
  return placeLayoutView(model, view, { open: true });
}

/** Tucks the tabset showing a view into its rail, when it can collapse. */
export function collapseContentEditorLayoutView(
  model: ContentEditorLayoutModel,
  view: ContentEditorViewId,
): ContentEditorLayoutModel {
  const tabset = findLayoutViewTabset(model, view);
  if (!tabset?.collapsible || tabset.collapsed) {
    return model;
  }
  return replaceLayoutTabsets(model, (candidate) =>
    candidate.id === tabset.id ? { ...candidate, collapsed: true } : candidate,
  );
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
    ? findLayoutTabset(model.root, model.maximizedTabsetId)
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
