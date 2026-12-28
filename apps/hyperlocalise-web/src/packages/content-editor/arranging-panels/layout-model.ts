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

import type { ContentEditorFileViewFamily } from "@/packages/content-editor/showing-files/file-family";
import {
  CONTENT_EDITOR_VIEWS,
  getContentEditorView,
  type ContentEditorViewId,
  type ContentEditorViewSlot,
} from "./panels";
import {
  CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID,
  findLayoutTabset,
  findLayoutViewTabset,
  insertLayoutTabsetAtEdge,
  selectLayoutSlotOf,
  replaceLayoutTabsets,
  selectLayoutSlotTabsets,
  unusedSplitId,
  type ContentEditorLayoutEdgeSlot,
} from "./layout-slots";

export { CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID };

/*
 * The dockable workspace's layout: a `WorkspaceModel` whose tabs are registered views.
 * Plain functions over the model, shared by the layout store and the workspace host.
 */

/** Layouts are saved per family, so string files and visual files keep separate layouts. */
export type ContentEditorLayoutFamily = "strings" | "visual";

export type ContentEditorLayoutTabData = { view: ContentEditorViewId };

/** Marks the centre tabset, which holds the surfaces and can't be closed or moved. */
export type ContentEditorLayoutTabsetData = {
  role?: "center";
  /**
   * Tucked away because none of its panels apply to the open file. It opens again once one
   * does, and is never saved: the saved layout keeps the area as it was.
   */
  autoTucked?: true;
  /**
   * The open panel only applies on some pages and not on this one, so `shown` is open in its place.
   * Never saved either.
   */
  standIn?: { shown: ContentEditorViewId; for: ContentEditorViewId };
};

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
const HIDDEN_STORAGE_KEY_PREFIX = "content-editor-layout-hidden:v1:";
const UPDATED_AT_STORAGE_KEY_PREFIX = "content-editor-layout-updated-at:v1:";
const STARTING_PRESET_STORAGE_KEY_PREFIX = "content-editor-layout-starting:v1:";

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
  "how-translated",
  "key",
  "qa",
  "comments",
  "queries",
  "visual",
  "source",
  "glossary",
  "guideline",
  "style-guide",
  "unicode",
  "activity",
] as const satisfies readonly ContentEditorViewId[];

/** The left sidebar's tabs: the file tree, as today's files panel, and the job's files to read. */
export const CONTENT_EDITOR_LAYOUT_LEFT_SIDEBAR_VIEWS = [
  "files",
  "reference-files",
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

/** The panels hidden when a family's layout was saved, so loading it doesn't bring them back. */
export function contentEditorLayoutHiddenStorageKey(family: ContentEditorLayoutFamily) {
  return `${HIDDEN_STORAGE_KEY_PREFIX}${family}`;
}

/**
 * When someone last changed a family's layout in this browser, as an ISO time; the server's
 * time once that change is saved. The newer of this and the account's copy wins on load.
 */
export function contentEditorLayoutUpdatedAtStorageKey(family: ContentEditorLayoutFamily) {
  return `${UPDATED_AT_STORAGE_KEY_PREFIX}${family}`;
}

/** The starting layout someone last picked for a family, which Reset returns to. */
export function contentEditorLayoutStartingPresetStorageKey(family: ContentEditorLayoutFamily) {
  return `${STARTING_PRESET_STORAGE_KEY_PREFIX}${family}`;
}

/** Lock layout applies to every family. */
export const CONTENT_EDITOR_LAYOUT_LOCKED_STORAGE_KEY = "content-editor-layout-locked:v1";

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
    // Closing a tool only hides it: the Layout menu lists it to bring it back. Surfaces
    // stay in the centre, so a layout never loses the place where you type.
    ...(isSurface ? { disableClose: true, disableDrag: true } : {}),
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
    maxWidth: "40rem",
  },
  [CONTENT_EDITOR_LAYOUT_RIGHT_TABSET_ID]: { collapsible: true, tabPlacement: "right" },
} as const satisfies Record<string, Partial<ContentEditorLayoutTabset>>;

function isSidebarId(id: string): id is keyof typeof SIDEBAR_FLAGS {
  return Object.hasOwn(SIDEBAR_FLAGS, id);
}

function createLeftSidebar(
  collapsed = false,
  views: readonly ContentEditorViewId[] = CONTENT_EDITOR_LAYOUT_LEFT_SIDEBAR_VIEWS,
): ContentEditorLayoutTabset {
  return {
    type: "tabset",
    id: CONTENT_EDITOR_LAYOUT_LEFT_TABSET_ID,
    size: "16rem",
    minWidth: "12rem",
    ...SIDEBAR_FLAGS.left,
    collapsed,
    selectedId: views[0],
    tabs: views.map(createContentEditorLayoutViewTab),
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

/** The ids of every tab in the layout, floating ones included. */
export function collectLayoutViewIds(model: ContentEditorLayoutModel): Set<string> {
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
  { hiddenViews = [] }: { hiddenViews?: readonly ContentEditorViewId[] } = {},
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
    const present = collectLayoutViewIds(normalized);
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
  return restoreMissingTools(restored, family, new Set(hiddenViews));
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
  hidden: ReadonlySet<ContentEditorViewId>,
): ContentEditorLayoutModel {
  // Panels the person hid stay hidden; they're listed in the Layout menu.
  const present = new Set([...collectLayoutViewIds(saved), ...hidden]);
  let model = saved;
  // Layouts saved before these panels joined the workspace get a left sidebar for them.
  const missingLeft = CONTENT_EDITOR_LAYOUT_LEFT_SIDEBAR_VIEWS.filter((view) => !present.has(view));
  if (missingLeft.length > 0) {
    model = findLayoutTabset(model.root, CONTENT_EDITOR_LAYOUT_LEFT_TABSET_ID)
      ? missingLeft.reduce((next, view) => placeLayoutView(next, view, { open: false }), model)
      : insertLayoutTabsetAtEdge(model, createLeftSidebar(false, missingLeft), "left");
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
  {
    open,
    slot = getContentEditorView(view).defaultSlot,
  }: { open: boolean; slot?: ContentEditorViewSlot },
): ContentEditorLayoutModel {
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

/**
 * Takes a view out of the layout. A tabset it empties goes too (unless it stays as a drop
 * target), and a split left with one child is replaced by that child.
 */
function removeLayoutView(
  model: ContentEditorLayoutModel,
  view: ContentEditorViewId,
): ContentEditorLayoutModel {
  const removedTabsets = new Set<string>();
  const prune = (tabset: ContentEditorLayoutTabset): ContentEditorLayoutTabset | null => {
    if (!tabset.tabs.some((tab) => tab.id === view)) {
      return tabset;
    }
    const tabs = tabset.tabs.filter((tab) => tab.id !== view);
    if (
      tabs.length === 0 &&
      !tabset.keepWhenEmpty &&
      tabset.id !== CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID
    ) {
      removedTabsets.add(tabset.id);
      return null;
    }
    const selectedId = tabset.selectedId === view ? tabs[0]?.id : tabset.selectedId;
    return { ...tabset, tabs, selectedId };
  };
  const visit = (node: ContentEditorLayoutNode): ContentEditorLayoutNode | null => {
    if (node.type === "tabset") {
      return prune(node);
    }
    const children = node.children
      .map(visit)
      .filter((child): child is ContentEditorLayoutNode => child !== null);
    if (children.length === 0) {
      return null;
    }
    if (children.length === 1) {
      // The only child takes the split's place, and its share of the parent.
      const [only] = children;
      const replacement = { ...only };
      if (node.size === undefined) {
        delete replacement.size;
      } else {
        replacement.size = node.size;
      }
      return replacement;
    }
    return { ...node, children };
  };
  const root = visit(model.root);
  if (!root) {
    return model;
  }
  const next: ContentEditorLayoutModel = { ...model, root };
  if (model.floating) {
    next.floating = model.floating.flatMap((tabset) => {
      const pruned = prune(tabset as ContentEditorLayoutTabset);
      return pruned ? [pruned as typeof tabset] : [];
    });
  }
  if (model.maximizedTabsetId && removedTabsets.has(model.maximizedTabsetId)) {
    delete next.maximizedTabsetId;
  }
  return next;
}

/**
 * Hides a view: takes it out of the layout, where the Layout menu lists it. The centre
 * keeps at least one surface, so its last one can't be hidden.
 */
export function hideContentEditorLayoutView(
  model: ContentEditorLayoutModel,
  view: ContentEditorViewId,
): ContentEditorLayoutModel {
  const tabset = findLayoutViewTabset(model, view);
  if (!tabset) {
    return model;
  }
  if (tabset.id === CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID && tabset.tabs.length <= 1) {
    return model;
  }
  return removeLayoutView(model, view);
}

/**
 * Moves a tool to a slot around the centre and shows it there: into the slot's sidebar or
 * panel, or a new one at that edge. Surfaces stay in the centre.
 */
export function moveContentEditorLayoutViewToSlot(
  model: ContentEditorLayoutModel,
  view: ContentEditorViewId,
  slot: ContentEditorLayoutEdgeSlot,
): ContentEditorLayoutModel {
  if (getContentEditorView(view).kind === "surface") {
    return model;
  }
  const tabset = findLayoutViewTabset(model, view);
  if (tabset && selectLayoutSlotOf(model, tabset.id) === slot) {
    return model;
  }
  const without = tabset ? removeLayoutView(model, view) : model;
  return placeLayoutView(without, view, { open: true, slot });
}

/**
 * Shows two tools at once: takes `view` out of its tabset and puts it in a new panel
 * beside `neighbor`'s, which shows `neighbor`. Sidebars stack the two (sidebars are
 * narrow); the top, bottom and centre put them next to each other. Floating panels and
 * surfaces are left alone.
 */
export function placeContentEditorLayoutViewBeside(
  model: ContentEditorLayoutModel,
  view: ContentEditorViewId,
  neighbor: ContentEditorViewId,
): ContentEditorLayoutModel {
  if (view === neighbor || getContentEditorView(view).kind === "surface") {
    return model;
  }
  const without = removeLayoutView(model, view);
  const target = findLayoutViewTabset(without, neighbor);
  if (!target || !findLayoutTabset(without.root, target.id)) {
    return model;
  }
  const slot = selectLayoutSlotOf(without, target.id);
  const isSide = slot === "left" || slot === "right";
  let id = `${target.id}-${view}`;
  for (let n = 2; findLayoutTabset(without.root, id); n += 1) id = `${target.id}-${view}-${n}`;
  const placed: ContentEditorLayoutTabset = {
    type: "tabset",
    id,
    size: 50,
    collapsible: true,
    tabPlacement: "top",
    selectedId: view,
    tabs: [createContentEditorLayoutViewTab(view)],
  };
  const shown: ContentEditorLayoutTabset = {
    ...target,
    selectedId: neighbor,
    collapsed: false,
    size: 50,
  };
  const pair: ContentEditorLayoutNode = {
    type: "split",
    id: unusedSplitId(without.root, `${target.id}-beside`),
    orientation: isSide ? "vertical" : "horizontal",
    children: [shown, placed],
    // The pair takes the panel's place, and its share of the parent.
    ...(target.size === undefined ? {} : { size: target.size }),
  };
  const visit = (node: ContentEditorLayoutNode): ContentEditorLayoutNode =>
    node.type === "tabset"
      ? node.id === target.id
        ? pair
        : node
      : { ...node, children: node.children.map(visit) };
  const next: ContentEditorLayoutModel = { ...without, root: visit(without.root) };
  if (next.maximizedTabsetId === target.id) {
    delete next.maximizedTabsetId;
  }
  return next;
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

/**
 * The string editor (Focus) beside the file preview is for working from the preview: it
 * opens while the preview is the centre's tab and tucks away while the grid is, where the
 * grid already edits strings in place. Only a Focus panel of its own, beside a centre
 * that holds the preview, follows the centre; anything else is left as it is.
 */
export function syncContentEditorEditorWithPreview(
  model: ContentEditorLayoutModel,
): ContentEditorLayoutModel {
  const editor = findLayoutViewTabset(model, "segment");
  const preview = findLayoutViewTabset(model, "file-preview");
  if (
    !editor ||
    !preview ||
    editor.id === preview.id ||
    !editor.collapsible ||
    editor.tabs.length !== 1
  ) {
    return model;
  }
  const collapsed =
    preview.collapsed === true || (preview.selectedId ?? preview.tabs[0]?.id) !== "file-preview";
  if (Boolean(editor.collapsed) === collapsed) {
    return model;
  }
  return replaceLayoutTabsets(model, (candidate) =>
    candidate.id === editor.id ? { ...candidate, collapsed } : candidate,
  );
}

/**
 * Panels that depend on the page the editor was opened from. People leave one open and come back
 * another way, so a neighbor takes its place instead of a note that says it isn't available.
 */
const PAGE_VIEWS: ReadonlySet<ContentEditorViewId> = new Set(["reference-files"]);

function tabsetViews(tabset: ContentEditorLayoutTabset): ContentEditorViewId[] {
  return tabset.tabs.flatMap((tab) => (tab.data?.view ? [tab.data.view] : []));
}

type LayoutSize = ContentEditorLayoutNode["size"];

/** The sizes of the side area a view is docked in, and of the part with the centre beside it. */
export type ContentEditorLayoutSideSizes = { side: LayoutSize; center: LayoutSize };

/** Where the way to a view and the way to the centre part, when they part sideways. */
function findSideSplit(model: ContentEditorLayoutModel, view: ContentEditorViewId) {
  const tabset = findLayoutViewTabset(model, view);
  const slot = tabset ? selectLayoutSlotOf(model, tabset.id) : null;
  if (!tabset || (slot !== "left" && slot !== "right")) return null;
  let node = model.root;
  while (node.type === "split") {
    const side = node.children.find((child) => findLayoutTabset(child, tabset.id));
    const center = node.children.find((child) =>
      findLayoutTabset(child, CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID),
    );
    if (!side || !center) return null;
    if (side !== center) return { side, center };
    node = side;
  }
  return null;
}

/** Null for a view that isn't docked beside the centre. */
export function readContentEditorLayoutSideSizes(
  model: ContentEditorLayoutModel,
  view: ContentEditorViewId,
): ContentEditorLayoutSideSizes | null {
  const split = findSideSplit(model, view);
  return split ? { side: split.side.size, center: split.center.size } : null;
}

/**
 * Resizes the side area a view is docked in and the centre beside it. The other side keeps its
 * size. A part without a size takes what is left.
 */
export function resizeContentEditorLayoutSide(
  model: ContentEditorLayoutModel,
  view: ContentEditorViewId,
  sizes: ContentEditorLayoutSideSizes,
): ContentEditorLayoutModel {
  const split = findSideSplit(model, view);
  if (!split) return model;
  const withSize = (node: ContentEditorLayoutNode, size: LayoutSize): ContentEditorLayoutNode => {
    const { size: _size, ...rest } = node;
    return size === undefined ? rest : { ...rest, size };
  };
  const visit = (node: ContentEditorLayoutNode): ContentEditorLayoutNode => {
    if (node === split.side) return withSize(node, sizes.side);
    if (node === split.center) return withSize(node, sizes.center);
    return node.type === "split" ? { ...node, children: node.children.map(visit) } : node;
  };
  return { ...model, root: visit(model.root) };
}

/**
 * Tucks away every area whose panels all don't apply to the open file, so none sits on
 * screen with no tab to pick, and opens again an area it tucked once a panel applies. The
 * centre always shows. Returns the same model when nothing changes.
 */
export function tuckUnavailableContentEditorLayoutAreas(
  model: ContentEditorLayoutModel,
  unavailable: ReadonlySet<ContentEditorViewId>,
): ContentEditorLayoutModel {
  const appliesNow = (tabset: ContentEditorLayoutTabset) =>
    tabsetViews(tabset).some((view) => !unavailable.has(view));
  const update = (current: ContentEditorLayoutTabset): ContentEditorLayoutTabset => {
    const tabset = standInForPageView(current, unavailable);
    if (tabset.data?.autoTucked) {
      return appliesNow(tabset) ? untuck(tabset) : tabset;
    }
    if (
      tabset.data?.role === "center" ||
      !tabset.collapsible ||
      tabset.collapsed ||
      tabset.tabs.length === 0 ||
      appliesNow(tabset)
    ) {
      return tabset;
    }
    return { ...tabset, collapsed: true, data: { ...tabset.data, autoTucked: true } };
  };
  let changed = false;
  const next = replaceLayoutTabsets(model, (tabset) => {
    const updated = update(tabset);
    changed ||= updated !== tabset;
    return updated;
  });
  return changed ? next : model;
}

function untuck(tabset: ContentEditorLayoutTabset): ContentEditorLayoutTabset {
  return { ...withoutData(tabset, "autoTucked"), collapsed: false };
}

function withoutData(
  tabset: ContentEditorLayoutTabset,
  key: keyof ContentEditorLayoutTabsetData,
): ContentEditorLayoutTabset {
  const { data: tabsetData, ...rest } = tabset;
  const { [key]: _removed, ...data } = tabsetData ?? {};
  return { ...rest, ...(Object.keys(data).length > 0 ? { data } : {}) };
}

/** Opens a neighbor in place of a page's panel while the page has none, and then goes back. */
function standInForPageView(
  tabset: ContentEditorLayoutTabset,
  unavailable: ReadonlySet<ContentEditorViewId>,
): ContentEditorLayoutTabset {
  const standIn = tabset.data?.standIn;
  if (standIn && (tabset.selectedId !== standIn.shown || !unavailable.has(standIn.for))) {
    return endStandIn(tabset);
  }
  const selected = tabsetViews(tabset).find((view) => view === tabset.selectedId);
  if (!selected || !PAGE_VIEWS.has(selected) || !unavailable.has(selected)) return tabset;
  const shown = tabsetViews(tabset).find((view) => !unavailable.has(view));
  if (!shown) return tabset;
  return {
    ...tabset,
    selectedId: shown,
    data: { ...tabset.data, standIn: { shown, for: selected } },
  };
}

/** Back to the panel its owner left open, unless they picked another one since. */
function endStandIn(tabset: ContentEditorLayoutTabset): ContentEditorLayoutTabset {
  const standIn = tabset.data?.standIn;
  if (!standIn) return tabset;
  const ended = withoutData(tabset, "standIn");
  const goesBack = tabset.selectedId === standIn.shown && tabsetViews(tabset).includes(standIn.for);
  return goesBack ? { ...ended, selectedId: standIn.for } : ended;
}

/** The layout to save: areas tucked away for the open file are as their owner left them. */
export function untuckContentEditorLayoutAreas(
  model: ContentEditorLayoutModel,
): ContentEditorLayoutModel {
  let changed = false;
  const next = replaceLayoutTabsets(model, (tabset) => {
    if (!tabset.data?.autoTucked && !tabset.data?.standIn) {
      return tabset;
    }
    changed = true;
    const own = endStandIn(tabset);
    return own.data?.autoTucked ? untuck(own) : own;
  });
  return changed ? next : model;
}
