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
import { makeAutoObservable } from "mobx";

import type { SegmentActivityFilter } from "@/components/content-editor/activity-log/content-editor-segment-activity-model";

import { ContentEditorDetailsSectionsStore } from "./content-editor-details-sections-store";
import type { ContentEditorLayoutStore } from "./content-editor-layout-store";
import type { ContentEditorViewId } from "../views/content-editor-view-registry";
import { sameSegmentIdList } from "@/components/content-editor/side-by-side/content-editor-side-by-side-visible-range";
import type { ContentEditorFileViewerId } from "@/components/content-editor/workspace/content-editor-file-view-capabilities";
import {
  readCatFileViewSourcePaneVisible,
  writeCatFileViewSourcePaneVisible,
} from "@/components/content-editor/file-view/content-editor-file-view-source-pane";
import {
  contentEditorPageLimitForViewMode,
  readCatWorkspaceViewMode,
  writeCatWorkspaceViewMode,
  type ContentEditorWorkspaceViewMode,
} from "@/components/content-editor/workspace/content-editor-workspace-view-mode";
import {
  readContentEditorDensity,
  readContentEditorDensityPromptSeen,
  readContentEditorOneLine,
  writeContentEditorDensity,
  writeContentEditorDensityPromptSeen,
  writeContentEditorOneLine,
  type ContentEditorDensity,
} from "@/components/content-editor/workspace/content-editor-density";
import {
  readCatDetailsPanelCollapsed,
  readCatFilesPanelCollapsed,
  readCatHiddenFilesHidden,
  readCatShortcutHintsHidden,
  writeCatDetailsPanelCollapsed,
  writeCatFilesPanelCollapsed,
  writeCatHiddenFilesHidden,
  writeCatShortcutHintsHidden,
} from "@/components/content-editor/workspace/content-editor-workspace-panel-state";
import {
  DESIGNER_PERSONA_FILE_FAMILIES,
  defaultPersonaForFileFamily,
  readCatWorkspacePersona,
  writeCatWorkspacePersona,
  type ContentEditorWorkspacePersona,
} from "@/components/content-editor/workspace/content-editor-workspace-persona";
import {
  contentEditorFilteredExportFormats,
  type ContentEditorFilteredExportFormat,
} from "@/lib/projects/content-editor/content-editor-filtered-export";

/** Dialogs opened from the queue toolbar's "…" menu. */
export type ContentEditorChromeDialog = "export" | "import" | "activity" | "shortcuts";

/** Tabs on the Details panel's icon rail. */
export type ContentEditorDetailsTab = "details" | "qa" | "comments" | "unicode" | "activity";

/** The docked view that stands in for a Details tab; tabs without one open the sidebar. */
const DETAILS_TAB_VIEWS: Partial<Record<ContentEditorDetailsTab, ContentEditorViewId>> = {
  details: "tm",
  qa: "qa",
  comments: "comments",
};

export type ContentEditorWorkspaceUiStoreDeps = {
  /** The dockable layout; while its host is on screen, the panels live in its model. */
  layout?: ContentEditorLayoutStore;
};

export class ContentEditorWorkspaceUiStore {
  viewMode: ContentEditorWorkspaceViewMode;
  /** True while the translation/editor pane is waiting for a new file snapshot. */
  translationViewLoading = false;
  /** Rows intersecting the side-by-side scrollport. Used for QA after hydration. */
  visibleSideBySideSegmentIds: string[] = [];
  /** Rendered side-by-side rows, including overscan. Used to fetch translations. */
  loadSideBySideSegmentIds: string[] = [];
  /** Bumped when the reviewer asks to open the full QA list in the sidebar. */
  qaDetailsRevealNonce = 0;
  /** Latest request to search the translation memory, e.g. for the selected words. */
  tmSearchRequest: { query: string; nonce: number } | null = null;
  /** Nonce of the last search request the search box has acted on. */
  tmSearchHandledNonce = 0;
  /** Format check currently waiting on a Luna guideline explanation. */
  explainingGuidelineCheckId: string | null = null;
  /** True when the workspace was given a multilingual table configuration. */
  multilingualViewAvailable = false;
  /** Today's left file tree pane is collapsed to zero width. */
  private fixedFilesPanelCollapsed = readCatFilesPanelCollapsed();
  /** Today's right segment details pane is collapsed to its icon rail. */
  private fixedDetailsPanelCollapsed = readCatDetailsPanelCollapsed();
  private readonly layout: ContentEditorLayoutStore | null;
  /** Tab the Details panel shows when it is open. */
  detailsTab: ContentEditorDetailsTab = "details";
  /** Kinds of entry the Activity tab shows; kept while moving between strings. */
  segmentActivityFilter: SegmentActivityFilter = "all";
  /** Collapsed sections of the Details tab. */
  readonly detailsSections = new ContentEditorDetailsSectionsStore();
  /**
   * Row size of the grid and tool lists. Follows the account preference once it
   * loads; this browser's copy is used until then.
   */
  density: ContentEditorDensity = readContentEditorDensity();
  /** Clip every row but the open one to one line. Follows the account preference. */
  oneLine = readContentEditorOneLine();
  /** The one-time "try Compact rows" card was answered in this browser. */
  densityPromptSeen = readContentEditorDensityPromptSeen();
  /** Keyboard shortcut strip under the editor is turned off. */
  shortcutHintsHidden = readCatShortcutHintsHidden();
  /** Files whose strings are all hidden are left out of the file tree and picker. */
  hiddenFilesHidden = readCatHiddenFilesHidden();
  /** Toolbar dialog currently open, if any. Only one can be open at a time. */
  chromeDialog: ContentEditorChromeDialog | null = null;
  /** Format picked in the filtered export dialog; kept across openings. */
  exportFormat: ContentEditorFilteredExportFormat = contentEditorFilteredExportFormats[0];
  /** Image layer editor has unsaved edits that should block approve. */
  fileViewImageLayersDirty = false;
  /** Video editor has unsaved edits that should block approve. */
  fileViewVideoDirty = false;
  /** Document/HTML editor has unsaved edits that should block approve. */
  fileViewDocumentReviewBlocked = true;
  /** Generate/regenerate instructions dialog is open. */
  fileViewGenerateDialogOpen = false;
  /** AI context drawer is open in file view. */
  fileViewAiDrawerOpen = false;
  /** Source/original pane is visible next to the target. */
  fileViewSourcePaneVisible = readCatFileViewSourcePaneVisible(true);
  #fileViewViewerId: ContentEditorFileViewerId | null | undefined;
  // Explicit initial modes (e.g. marketing demos) must not overwrite the
  // visitor's real CAT workspace preference.
  #persistViewMode: boolean;

  /**
   * Whether the adaptive workspace persona system is active.
   * Controlled by the release-content-editor-adaptive-workspace release flag.
   */
  adaptiveWorkspaceEnabled = false;

  /**
   * Whether the desktop workspace renders through the dockable workspace host.
   * Controlled by the release-content-editor-docking-workspace release flag.
   */
  dockingWorkspaceEnabled = false;

  /**
   * Current workspace persona. Stored per-file-family so switching between
   * an image file and a string file remembers a separate preference for each.
   * Null means the persona has not been resolved yet for the current file family.
   */
  workspacePersona: ContentEditorWorkspacePersona | null = null;

  /**
   * File family used to scope persona persistence (e.g. "image", "text").
   * Starts as null so the initial applyFileFamily("text") does not early return
   * before reading saved preferences from localStorage.
   */
  #currentFileFamily: string | null = null;

  constructor(
    initialViewMode?: ContentEditorWorkspaceViewMode,
    deps: ContentEditorWorkspaceUiStoreDeps = {},
  ) {
    this.viewMode = initialViewMode ?? readCatWorkspaceViewMode();
    this.#persistViewMode = initialViewMode === undefined;
    this.layout = deps.layout ?? null;
    makeAutoObservable<this, "layout">(this, { layout: false }, { autoBind: true });
  }

  /** The docked layout while its host is on screen; the panels are its sidebars then. */
  private get dockedLayout(): ContentEditorLayoutStore | null {
    return this.layout?.hostMounted ? this.layout : null;
  }

  /** The files panel is hidden: today's pane is collapsed, or no docked tabset shows it. */
  get filesPanelCollapsed(): boolean {
    const docked = this.dockedLayout;
    return docked ? !docked.isVisible("files") : this.fixedFilesPanelCollapsed;
  }

  /** The Details panel is tucked into its rail: today's pane, or the right sidebars when docked. */
  get detailsPanelCollapsed(): boolean {
    const docked = this.dockedLayout;
    return docked ? docked.isSlotCollapsed("right") : this.fixedDetailsPanelCollapsed;
  }

  get pageLimit() {
    return contentEditorPageLimitForViewMode(this.viewMode);
  }

  get isSideBySideView() {
    return this.viewMode === "side-by-side";
  }

  get isFileView() {
    return this.viewMode === "file";
  }

  get resolvedPersona(): ContentEditorWorkspacePersona {
    return this.workspacePersona ?? defaultPersonaForFileFamily(this.#currentFileFamily ?? "text");
  }

  get isDesignerPersona(): boolean {
    return this.resolvedPersona === "designer";
  }

  get isReviewerPersona(): boolean {
    return this.resolvedPersona === "reviewer";
  }

  get isTranslatorPersona(): boolean {
    return this.resolvedPersona === "translator";
  }

  setDockingWorkspaceEnabled(enabled: boolean) {
    this.dockingWorkspaceEnabled = enabled;
  }

  setAdaptiveWorkspaceEnabled(enabled: boolean) {
    if (this.adaptiveWorkspaceEnabled === enabled) {
      return;
    }
    this.adaptiveWorkspaceEnabled = enabled;
    if (enabled && this.#currentFileFamily) {
      const isDesignerFamily = Boolean(
        this.#currentFileFamily &&
        DESIGNER_PERSONA_FILE_FAMILIES.has(this.#currentFileFamily as never),
      );
      if (isDesignerFamily) {
        this.#applyPersonaLayout(this.resolvedPersona, { persistViewMode: false });
      } else {
        const savedViewMode = readCatWorkspaceViewMode();
        if (savedViewMode === "multilingual" && this.multilingualViewAvailable) {
          this.setViewMode("multilingual", { persistViewMode: false });
        } else {
          this.#applyPersonaLayout(this.resolvedPersona, { persistViewMode: false });
        }
      }
    }
  }

  setViewMode(mode: ContentEditorWorkspaceViewMode, options?: { persistViewMode?: boolean }) {
    const previousMode = this.viewMode;
    this.viewMode = mode;
    const shouldPersistViewMode = (options?.persistViewMode ?? true) && this.#persistViewMode;
    if (shouldPersistViewMode) {
      if (
        !this.adaptiveWorkspaceEnabled ||
        mode === "multilingual" ||
        (previousMode === "multilingual" && mode !== "file")
      ) {
        writeCatWorkspaceViewMode(mode);
      }
    }
    if (mode !== "side-by-side") {
      this.setSideBySideViewport({ visibleSegmentIds: [], loadSegmentIds: [] });
    }
    if (this.adaptiveWorkspaceEnabled && this.#persistViewMode) {
      const isFileOnlyDesignerFamily = Boolean(
        this.#currentFileFamily &&
        DESIGNER_PERSONA_FILE_FAMILIES.has(this.#currentFileFamily as never) &&
        this.#currentFileFamily !== "document",
      );
      const targetPersona: ContentEditorWorkspacePersona | null =
        mode === "side-by-side"
          ? isFileOnlyDesignerFamily
            ? null
            : "reviewer"
          : mode === "comfortable"
            ? isFileOnlyDesignerFamily
              ? null
              : "translator"
            : mode === "file"
              ? "designer"
              : null;
      if (targetPersona && this.workspacePersona !== targetPersona) {
        this.workspacePersona = targetPersona;
        writeCatWorkspacePersona(this.#currentFileFamily ?? "text", targetPersona);
      }
    }
  }

  #applyPersonaLayout(
    persona: ContentEditorWorkspacePersona,
    options?: { persistViewMode?: boolean },
  ) {
    if (!this.#persistViewMode) {
      return;
    }
    if (persona === "designer") {
      this.setViewMode("file", options);
    } else if (persona === "reviewer") {
      this.setViewMode("side-by-side", options);
    } else if (persona === "translator") {
      this.setViewMode("comfortable", options);
    }
  }

  /**
   * Called when the active file family changes (e.g. switching from a string
   * file to an image file). Loads the stored persona preference for the new
   * family, falling back to the auto-detected default.
   */
  applyFileFamily(fileFamily: string) {
    if (this.#currentFileFamily === fileFamily) {
      return;
    }

    this.#currentFileFamily = fileFamily;
    const stored = readCatWorkspacePersona(fileFamily);
    this.workspacePersona = stored;

    if (this.adaptiveWorkspaceEnabled) {
      const isDesignerFamily = Boolean(
        fileFamily && DESIGNER_PERSONA_FILE_FAMILIES.has(fileFamily as never),
      );
      if (isDesignerFamily) {
        this.#applyPersonaLayout(this.resolvedPersona, { persistViewMode: false });
      } else {
        const savedViewMode = readCatWorkspaceViewMode();
        if (savedViewMode === "multilingual" && this.multilingualViewAvailable) {
          this.setViewMode("multilingual", { persistViewMode: false });
        } else {
          this.#applyPersonaLayout(this.resolvedPersona, { persistViewMode: false });
        }
      }
    }
  }

  /**
   * Explicitly set the workspace persona. Persists the choice under the
   * current file family so it is restored on future visits, and drives the
   * corresponding workspace layout preset.
   */
  setWorkspacePersona(persona: ContentEditorWorkspacePersona, fileFamily?: string) {
    const family = fileFamily ?? this.#currentFileFamily ?? "text";
    this.#currentFileFamily = family;
    this.workspacePersona = persona;
    writeCatWorkspacePersona(family, persona);
    this.#applyPersonaLayout(persona);
  }

  setFilesPanelCollapsed(collapsed: boolean, options?: { persist?: boolean }) {
    if (this.filesPanelCollapsed === collapsed) {
      return;
    }

    const docked = this.dockedLayout;
    if (docked) {
      if (collapsed) {
        docked.collapseView("files");
      } else {
        docked.openView("files");
      }
      return;
    }

    this.fixedFilesPanelCollapsed = collapsed;
    if (options?.persist ?? true) {
      writeCatFilesPanelCollapsed(collapsed);
    }
  }

  toggleFilesPanel() {
    this.setFilesPanelCollapsed(!this.filesPanelCollapsed);
  }

  setDetailsPanelCollapsed(collapsed: boolean, options?: { persist?: boolean }) {
    if (this.detailsPanelCollapsed === collapsed) {
      return;
    }

    const docked = this.dockedLayout;
    if (docked) {
      docked.setSlotCollapsed("right", collapsed);
      return;
    }

    this.fixedDetailsPanelCollapsed = collapsed;
    if (options?.persist ?? true) {
      writeCatDetailsPanelCollapsed(collapsed);
    }
  }

  toggleDetailsPanel() {
    this.setDetailsPanelCollapsed(!this.detailsPanelCollapsed);
  }

  /** Opens the Details panel on `tab`. */
  openDetailsTab(tab: ContentEditorDetailsTab) {
    this.detailsTab = tab;
    const view = DETAILS_TAB_VIEWS[tab];
    const docked = this.dockedLayout;
    if (docked && view) {
      docked.openView(view);
      return;
    }
    this.setDetailsPanelCollapsed(false);
  }

  /**
   * A click on a rail icon: opens the panel on that tab, or collapses the panel
   * when the icon belongs to the tab that is already open. `shownTab` is the tab
   * on screen, which differs from `detailsTab` when that tab is hidden for this string.
   */
  selectDetailsTab(
    tab: ContentEditorDetailsTab,
    shownTab: ContentEditorDetailsTab = this.detailsTab,
  ) {
    if (!this.detailsPanelCollapsed && shownTab === tab) {
      this.setDetailsPanelCollapsed(true);
      return;
    }
    this.openDetailsTab(tab);
  }

  setSegmentActivityFilter(filter: SegmentActivityFilter) {
    this.segmentActivityFilter = filter;
  }

  setDensity(density: ContentEditorDensity) {
    if (this.density === density) {
      return;
    }

    this.density = density;
    writeContentEditorDensity(density);
  }

  setOneLine(oneLine: boolean) {
    if (this.oneLine === oneLine) {
      return;
    }

    this.oneLine = oneLine;
    writeContentEditorOneLine(oneLine);
  }

  markDensityPromptSeen() {
    if (this.densityPromptSeen) {
      return;
    }

    this.densityPromptSeen = true;
    writeContentEditorDensityPromptSeen();
  }

  setShortcutHintsHidden(hidden: boolean) {
    if (this.shortcutHintsHidden === hidden) {
      return;
    }

    this.shortcutHintsHidden = hidden;
    writeCatShortcutHintsHidden(hidden);
  }

  setHiddenFilesHidden(hidden: boolean) {
    if (this.hiddenFilesHidden === hidden) {
      return;
    }

    this.hiddenFilesHidden = hidden;
    writeCatHiddenFilesHidden(hidden);
  }

  openChromeDialog(dialog: ContentEditorChromeDialog) {
    this.chromeDialog = dialog;
  }

  closeChromeDialog() {
    this.chromeDialog = null;
  }

  setExportFormat(format: ContentEditorFilteredExportFormat) {
    this.exportFormat = format;
  }

  /** Opens the details panel on the translation memory search, prefilled with `query`. */
  requestTmSearch(query: string) {
    this.openDetailsTab("details");
    this.tmSearchRequest = { query, nonce: (this.tmSearchRequest?.nonce ?? 0) + 1 };
  }

  markTmSearchRequestHandled(nonce: number) {
    this.tmSearchHandledNonce = Math.max(this.tmSearchHandledNonce, nonce);
  }

  revealQaDetails() {
    this.openDetailsTab("qa");
    this.qaDetailsRevealNonce += 1;
  }

  setExplainingGuidelineCheckId(checkId: string | null) {
    this.explainingGuidelineCheckId = checkId;
  }

  setSideBySideViewport(input: { visibleSegmentIds: string[]; loadSegmentIds: string[] }) {
    const visibleUnchanged = sameSegmentIdList(
      this.visibleSideBySideSegmentIds,
      input.visibleSegmentIds,
    );
    const loadUnchanged = sameSegmentIdList(this.loadSideBySideSegmentIds, input.loadSegmentIds);
    if (visibleUnchanged && loadUnchanged) {
      return;
    }

    if (!visibleUnchanged) {
      this.visibleSideBySideSegmentIds = input.visibleSegmentIds;
    }
    if (!loadUnchanged) {
      this.loadSideBySideSegmentIds = input.loadSegmentIds;
    }
  }

  setTranslationViewLoading(loading: boolean) {
    this.translationViewLoading = loading;
  }

  setMultilingualViewAvailable(available: boolean) {
    if (this.multilingualViewAvailable === available) {
      return;
    }
    this.multilingualViewAvailable = available;
    if (available && this.adaptiveWorkspaceEnabled && this.#persistViewMode) {
      const isDesignerFamily = Boolean(
        this.#currentFileFamily &&
        DESIGNER_PERSONA_FILE_FAMILIES.has(this.#currentFileFamily as never),
      );
      if (!isDesignerFamily && readCatWorkspaceViewMode() === "multilingual") {
        this.setViewMode("multilingual", { persistViewMode: false });
      }
    }
  }

  applyFileViewViewer(viewerId: ContentEditorFileViewerId | null) {
    if (this.#fileViewViewerId === viewerId) {
      return;
    }
    this.#fileViewViewerId = viewerId;
    const isDocumentViewer = viewerId === "markdown" || viewerId === "html";
    this.fileViewSourcePaneVisible = readCatFileViewSourcePaneVisible(!isDocumentViewer);
    this.fileViewImageLayersDirty = false;
    this.fileViewVideoDirty = false;
    this.fileViewDocumentReviewBlocked = true;
    this.fileViewGenerateDialogOpen = false;
    this.fileViewAiDrawerOpen = false;
  }

  setFileViewImageLayersDirty(dirty: boolean) {
    this.fileViewImageLayersDirty = dirty;
  }

  setFileViewVideoDirty(dirty: boolean) {
    this.fileViewVideoDirty = dirty;
  }

  setFileViewDocumentReviewBlocked(blocked: boolean) {
    this.fileViewDocumentReviewBlocked = blocked;
  }

  setFileViewGenerateDialogOpen(open: boolean) {
    this.fileViewGenerateDialogOpen = open;
  }

  setFileViewAiDrawerOpen(open: boolean) {
    this.fileViewAiDrawerOpen = open;
  }

  setFileViewSourcePaneVisible(visible: boolean, options?: { persist?: boolean }) {
    this.fileViewSourcePaneVisible = visible;
    if (options?.persist ?? true) {
      writeCatFileViewSourcePaneVisible(visible);
    }
  }

  toggleFileViewSourcePane() {
    this.setFileViewSourcePaneVisible(!this.fileViewSourcePaneVisible);
  }
}
