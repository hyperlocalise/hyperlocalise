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
import type { ContentEditorFileViewFamily } from "../content-editor-file-view-capabilities";
import type { ContentEditorWorkspacePersona } from "../content-editor-workspace-persona";
import type { ContentEditorWorkspaceViewMode } from "../content-editor-workspace-view-mode";
import type { ContentEditorViewId } from "./content-editor-view-registry";
import {
  CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID,
  CONTENT_EDITOR_LAYOUT_LEFT_TABSET_ID,
  CONTENT_EDITOR_LAYOUT_RIGHT_SIDEBAR_VIEWS,
  CONTENT_EDITOR_LAYOUT_RIGHT_TABSET_ID,
  createContentEditorLayoutViewTab,
  createDefaultContentEditorLayout,
  type ContentEditorLayoutCollapsedSidebars,
  type ContentEditorLayoutFamily,
  type ContentEditorLayoutModel,
  type ContentEditorLayoutNode,
  type ContentEditorLayoutTabset,
} from "./content-editor-workspace-layout-model";

/*
 * Starting layouts. Each is a plain `WorkspaceModel` factory; picking one replaces the
 * layout (with an undo toast). Every preset places every tool somewhere, so picking one
 * never hides a panel.
 */

export const CONTENT_EDITOR_LAYOUT_PRESET_IDS = [
  "sidebars",
  "focus",
  "grid",
  "grid-context",
  "review",
  "visual",
  "all-languages",
] as const;

/** The Visual preset's panel for the segment editor, beside the centre. */
export const CONTENT_EDITOR_LAYOUT_SEGMENT_TABSET_ID = "segment-editor";

export type ContentEditorLayoutPresetId = (typeof CONTENT_EDITOR_LAYOUT_PRESET_IDS)[number];

export function isContentEditorLayoutPresetId(
  value: unknown,
): value is ContentEditorLayoutPresetId {
  return (
    typeof value === "string" &&
    (CONTENT_EDITOR_LAYOUT_PRESET_IDS as readonly string[]).includes(value)
  );
}

/** The grid presets are about seeing many strings at once, so they start with Compact rows. */
export const CONTENT_EDITOR_COMPACT_ROW_PRESETS: ReadonlySet<ContentEditorLayoutPresetId> = new Set(
  ["grid", "grid-context"],
);

/** Each family's starting layout for someone with no saved layout and nothing to map from. */
const FAMILY_DEFAULT_PRESETS: Record<ContentEditorLayoutFamily, ContentEditorLayoutPresetId> = {
  strings: "sidebars",
  visual: "visual",
};

export function contentEditorLayoutDefaultPreset(family: ContentEditorLayoutFamily) {
  return FAMILY_DEFAULT_PRESETS[family];
}

type TabsetOptions = Partial<Omit<ContentEditorLayoutTabset, "type" | "id" | "tabs">>;

function tabset(
  id: string,
  views: readonly ContentEditorViewId[],
  options: TabsetOptions = {},
): ContentEditorLayoutTabset {
  return {
    type: "tabset",
    id,
    selectedId: views[0],
    tabs: views.map(createContentEditorLayoutViewTab),
    ...options,
  };
}

function split(
  id: string,
  orientation: "horizontal" | "vertical",
  children: ContentEditorLayoutNode[],
): ContentEditorLayoutNode {
  return { type: "split", id, orientation, children };
}

/** The tools of the right sidebar that a preset hasn't placed elsewhere, in their usual order. */
function remainingTools(placed: readonly ContentEditorViewId[]): ContentEditorViewId[] {
  return CONTENT_EDITOR_LAYOUT_RIGHT_SIDEBAR_VIEWS.filter((view) => !placed.includes(view));
}

function center(views: readonly ContentEditorViewId[]): ContentEditorLayoutTabset {
  return tabset(CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID, views, {
    data: { role: "center" },
    minWidth: "24rem",
    disableDrag: true,
  });
}

/** The grid presets show the grid; visual files keep their preview as a second tab. */
function gridSurfaces(family: ContentEditorLayoutFamily): ContentEditorViewId[] {
  return family === "visual" ? ["grid", "file-preview"] : ["grid"];
}

function leftSidebar(
  views: readonly ContentEditorViewId[],
  { collapsed, selectedId }: { collapsed: boolean; selectedId?: ContentEditorViewId },
) {
  return tabset(CONTENT_EDITOR_LAYOUT_LEFT_TABSET_ID, views, {
    size: "16rem",
    minWidth: "12rem",
    maxWidth: "32rem",
    collapsible: true,
    tabPlacement: "left",
    keepWhenEmpty: true,
    collapsed,
    ...(selectedId ? { selectedId } : {}),
  });
}

function rightSidebar(
  views: readonly ContentEditorViewId[],
  { collapsed, selectedId }: { collapsed: boolean; selectedId?: ContentEditorViewId },
) {
  return tabset(CONTENT_EDITOR_LAYOUT_RIGHT_TABSET_ID, views, {
    size: "22rem",
    minWidth: "18rem",
    maxWidth: "40rem",
    collapsible: true,
    tabPlacement: "right",
    collapsed,
    ...(selectedId ? { selectedId } : {}),
  });
}

/** A panel with its tabs on top, for the top and bottom slots and stacked side panels. */
function panel(id: string, views: readonly ContentEditorViewId[], size: number | string = "16rem") {
  return tabset(id, views, { size, collapsible: true, tabPlacement: "top" });
}

function model(root: ContentEditorLayoutNode): ContentEditorLayoutModel {
  return { version: 1, root };
}

/** Focus: one string at a time, with your tools on the right. */
function createFocusLayout(): ContentEditorLayoutModel {
  const right: ContentEditorViewId[] = ["tm", "comments", "key"];
  return model(
    split("root", "horizontal", [
      leftSidebar(["files", "strings"], { collapsed: true, selectedId: "strings" }),
      center(["segment"]),
      rightSidebar([...right, ...remainingTools(right)], { collapsed: false }),
    ]),
  );
}

/** Grid: strings above, your tools in a panel below. */
function createGridLayout(family: ContentEditorLayoutFamily): ContentEditorLayoutModel {
  const bottom: ContentEditorViewId[] = ["tm", "qa", "comments"];
  return model(
    split("root", "horizontal", [
      leftSidebar(["files"], { collapsed: true }),
      split("main", "vertical", [
        center(gridSurfaces(family)),
        panel("bottom", [...bottom, ...remainingTools(bottom)], "18rem"),
      ]),
    ]),
  );
}

/** Grid + context: context above the grid, resources and checks stacked on the right. */
function createGridContextLayout(family: ContentEditorLayoutFamily): ContentEditorLayoutModel {
  const checks: ContentEditorViewId[] = ["qa", "comments"];
  const placed: ContentEditorViewId[] = ["context", ...checks];
  return model(
    split("root", "horizontal", [
      leftSidebar(["files"], { collapsed: true }),
      split("main", "vertical", [panel("top", ["context"], "14rem"), center(gridSurfaces(family))]),
      {
        ...split("right-column", "vertical", [
          panel("right-resources", remainingTools(placed), 60),
          panel("right-checks", checks, 40),
        ]),
        size: "22rem",
      },
    ]),
  );
}

/** Review: the grid with QA and comments side by side below it. */
function createReviewLayout(family: ContentEditorLayoutFamily): ContentEditorLayoutModel {
  const placed: ContentEditorViewId[] = ["qa", "comments"];
  return model(
    split("root", "horizontal", [
      leftSidebar(["files"], { collapsed: true }),
      split("main", "vertical", [
        center(gridSurfaces(family)),
        {
          ...split("review-panels", "horizontal", [
            panel("bottom", ["qa"], 50),
            panel("bottom-comments", ["comments"], 50),
          ]),
          size: "18rem",
        },
      ]),
      rightSidebar(remainingTools(placed), { collapsed: true }),
    ]),
  );
}

/**
 * Visual: the file preview in the centre, with the segment editor docked on its right
 * and the tools tucked into the right rail. The editor is a surface, so its panel can't
 * be dragged, and it tucks away with the right sidebar.
 */
function createVisualLayout(): ContentEditorLayoutModel {
  return model(
    split("root", "horizontal", [
      leftSidebar(["files"], { collapsed: true }),
      center(["file-preview", "grid"]),
      tabset(CONTENT_EDITOR_LAYOUT_SEGMENT_TABSET_ID, ["segment"], {
        size: "26rem",
        minWidth: "20rem",
        collapsible: true,
        tabPlacement: "top",
        disableDrag: true,
      }),
      rightSidebar(CONTENT_EDITOR_LAYOUT_RIGHT_SIDEBAR_VIEWS, {
        collapsed: true,
        selectedId: "visual",
      }),
    ]),
  );
}

/** All languages: every locale's translation in one grid, with TM and comments below. */
function createAllLanguagesLayout(): ContentEditorLayoutModel {
  const bottom: ContentEditorViewId[] = ["tm", "comments"];
  return model(
    split("root", "horizontal", [
      leftSidebar(["files"], { collapsed: true }),
      split("main", "vertical", [center(["multilingual"]), panel("bottom", bottom, "16rem")]),
      rightSidebar(remainingTools(bottom), { collapsed: true }),
    ]),
  );
}

export function createContentEditorLayoutPreset(
  preset: ContentEditorLayoutPresetId,
  family: ContentEditorLayoutFamily,
  collapsed: ContentEditorLayoutCollapsedSidebars = {},
): ContentEditorLayoutModel {
  switch (preset) {
    case "sidebars":
      return createDefaultContentEditorLayout(family, collapsed);
    case "focus":
      return createFocusLayout();
    case "grid":
      return createGridLayout(family);
    case "grid-context":
      return createGridContextLayout(family);
    case "review":
      return createReviewLayout(family);
    case "visual":
      return createVisualLayout();
    case "all-languages":
      return createAllLanguagesLayout();
  }
}

/** Where someone's first layout comes from, before the dockable workspace. */
export type ContentEditorLegacyLayoutChoice = {
  viewMode: ContentEditorWorkspaceViewMode | null;
  /** The persona saved for each file family that has one. */
  personas: Partial<Record<ContentEditorFileViewFamily, ContentEditorWorkspacePersona>>;
};

const LEGACY_VIEW_MODE_PRESETS: Record<
  ContentEditorWorkspaceViewMode,
  ContentEditorLayoutPresetId
> = {
  comfortable: "focus",
  "side-by-side": "sidebars",
  multilingual: "all-languages",
  file: "visual",
};

/**
 * Picks someone's first preset for a family from the view mode and personas they used
 * before: a designer or reviewer persona wins, then the view mode, then the family default.
 */
export function contentEditorLayoutPresetFromLegacyChoice(
  family: ContentEditorLayoutFamily,
  fileFamilies: readonly ContentEditorFileViewFamily[],
  { viewMode, personas }: ContentEditorLegacyLayoutChoice,
): ContentEditorLayoutPresetId {
  const familyPersonas = fileFamilies.map((fileFamily) => personas[fileFamily]);
  if (familyPersonas.includes("designer")) {
    return "visual";
  }
  if (familyPersonas.includes("reviewer")) {
    return "review";
  }
  if (viewMode) {
    const preset = LEGACY_VIEW_MODE_PRESETS[viewMode];
    // File view only means something for visual files.
    if (preset !== "visual" || family === "visual") {
      return preset;
    }
  }
  return contentEditorLayoutDefaultPreset(family);
}
