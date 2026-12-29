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
import type { StudioView } from "@/packages/content-editor/arranging-pictures/use-studio-keys";
import { makeAutoObservable } from "mobx";

import type { SegmentActivityFilter } from "@/packages/content-editor/viewing-activity/activity-kinds";

import { ContentEditorDetailsSectionsStore } from "@/packages/content-editor/describing-keys/details-sections-store";
import type { ContentEditorLayoutStore } from "@/packages/content-editor/arranging-panels/layout-store";
import type { ContentEditorViewId } from "@/packages/content-editor/arranging-panels/panels";
import { sameSegmentIdList } from "@/packages/content-editor/editing-side-by-side/rows-on-screen";
import type { ContentEditorFileViewerId } from "@/packages/content-editor/showing-files/file-viewer-id";
import {
  readCatFileViewSourcePaneVisible,
  writeCatFileViewSourcePaneVisible,
} from "@/packages/content-editor/showing-files/file-view-source-pane";
import {
  readContentEditorChangesBaseline,
  readContentEditorDensity,
  readContentEditorOneLine,
  readContentEditorNearbyStrings,
  readContentEditorContextNotes,
  readContentEditorHiddenTmMatchDetails,
  readContentEditorScreenshotColumn,
  readContentEditorShowSpaces,
  readContentEditorSegmentNumbers,
  readContentEditorTextSize,
  readContentEditorTmMatchColumn,
  readContentEditorTrackChanges,
  showsContentEditorSegmentNumbers,
  writeContentEditorChangesBaseline,
  writeContentEditorDensity,
  writeContentEditorOneLine,
  writeContentEditorNearbyStrings,
  writeContentEditorContextNotes,
  writeContentEditorHiddenTmMatchDetails,
  writeContentEditorScreenshotColumn,
  writeContentEditorShowSpaces,
  writeContentEditorSegmentNumbers,
  writeContentEditorTextSize,
  writeContentEditorTmMatchColumn,
  writeContentEditorTrackChanges,
} from "@/components/content-editor/workspace/content-editor-density";
import { type ContentEditorChangesBaseline } from "@/packages/content-editor/comparing-versions/changes-baseline";
import { type ContentEditorDensity } from "@/packages/content-editor/browsing-strings/row-density";
import type { ContentEditorTextSize } from "@/packages/content-editor/choosing-row-size/text-size";
import type { ContentEditorTmMatchDetail } from "@/packages/content-editor/reusing-translations/tm-match-details";
import {
  readCatFilesPanelCollapsed,
  readCatHiddenFilesHidden,
  readCatShortcutHintsHidden,
  writeCatFilesPanelCollapsed,
  writeCatHiddenFilesHidden,
  writeCatShortcutHintsHidden,
} from "@/packages/content-editor/arranging-panels/remembered-panels";
import {
  contentEditorFilteredExportFormats,
  type ContentEditorFilteredExportFormat,
} from "@/lib/projects/content-editor/content-editor-filtered-export";

/** Dialogs opened from the queue toolbar's "…" menu. */
export type ContentEditorChromeDialog = "export" | "import" | "activity" | "findReplace";

/** Tabs on the Details panel's icon rail. */
export type ContentEditorDetailsTab = "details" | "qa" | "comments" | "unicode" | "activity";

/** The docked view that stands in for each Details tab. */
const DETAILS_TAB_VIEWS: Record<ContentEditorDetailsTab, ContentEditorViewId> = {
  details: "tm",
  qa: "qa",
  comments: "comments",
  unicode: "unicode",
  activity: "activity",
};

export type ContentEditorWorkspaceUiStoreDeps = {
  /** The dockable layout; while its host is on screen, the panels live in its model. */
  layout?: ContentEditorLayoutStore;
  /** Brings up the search box in a narrow workspace, which docks no panels. */
  showCompactSearch?: () => void;
};

export class ContentEditorWorkspaceUiStore {
  /** True while the translation/editor pane is waiting for a new file snapshot. */
  translationViewLoading = false;
  /** Rows intersecting the side-by-side scrollport. Used for QA after hydration. */
  visibleSideBySideSegmentIds: string[] = [];
  /** Rendered side-by-side rows, including overscan. Used to fetch translations. */
  loadSideBySideSegmentIds: string[] = [];
  /** Latest request to search the translation memory, e.g. for the selected words. */
  tmSearchRequest: { query: string; nonce: number } | null = null;
  /** Nonce of the last search request the search box has acted on. */
  tmSearchHandledNonce = 0;
  /** Format check currently waiting on a Luna guideline explanation. */
  explainingGuidelineCheckId: string | null = null;
  /** Today's left file tree pane is collapsed to zero width. */
  private fixedFilesPanelCollapsed = readCatFilesPanelCollapsed();
  private readonly layout: ContentEditorLayoutStore | null;
  private readonly showCompactSearch: (() => void) | null;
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
  /** Size of sources and translations, in percent. Follows the account preference. */
  textSize: ContentEditorTextSize = readContentEditorTextSize();
  /**
   * This browser's choice for the grid's # column, or `null` to follow the density.
   * Local only until the Layout menu (HL-1048) gives it a home.
   */
  segmentNumbersChoice: boolean | null = readContentEditorSegmentNumbers();
  /** Show each string's best translation memory match % in a column after Status. */
  showTmMatchColumn = readContentEditorTmMatchColumn();
  /** Show a small screenshot of each string in a column before the source. */
  showScreenshotColumn = readContentEditorScreenshotColumn();
  /** A filtered list shows the strings before and after each string, for context. */
  showNearbyStrings = readContentEditorNearbyStrings();
  /** Show each string's context note under its source text. */
  showContextNotes = readContentEditorContextNotes();
  /** The details that memory matches leave out. */
  hiddenTmMatchDetails: readonly ContentEditorTmMatchDetail[] =
    readContentEditorHiddenTmMatchDetails();
  /** Mark ordinary spaces and line breaks in the texts. Other hidden characters always are. */
  showSpaces = readContentEditorShowSpaces();
  /** Show what changed in the open string's translation, kept while moving between strings. */
  trackChanges = readContentEditorTrackChanges();
  /** Which earlier text the open string's translation is compared with. */
  changesBaseline: ContentEditorChangesBaseline = readContentEditorChangesBaseline();
  /** Keyboard shortcut strip under the editor is turned off. */
  shortcutHintsHidden = readCatShortcutHintsHidden();
  /**
   * Hidden files (a TMS or a manager hid them, or all their strings are hidden) are left out of
   * the file tree and picker.
   */
  hiddenFilesHidden = readCatHiddenFilesHidden();
  /** Toolbar dialog currently open, if any. Only one can be open at a time. */
  chromeDialog: ContentEditorChromeDialog | null = null;
  /** Format picked in the filtered export dialog; kept across openings. */
  exportFormat: ContentEditorFilteredExportFormat = contentEditorFilteredExportFormats[0];
  /** Image layer editor has unsaved edits that should block approve. */
  fileViewImageLayersDirty = false;
  /** Video editor has unsaved edits that should block approve. */
  fileViewVideoDirty = false;
  /** How much room the open image or video gets. */
  pictureView: StudioView = "studio";
  /** Document/HTML editor has unsaved edits that should block approve. */
  fileViewDocumentReviewBlocked = true;
  /** Generate/regenerate instructions dialog is open. */
  fileViewGenerateDialogOpen = false;
  /** Source/original pane is visible next to the target. */
  fileViewSourcePaneVisible = readCatFileViewSourcePaneVisible(true);
  #fileViewViewerId: ContentEditorFileViewerId | null | undefined;

  constructor(deps: ContentEditorWorkspaceUiStoreDeps = {}) {
    this.layout = deps.layout ?? null;
    this.showCompactSearch = deps.showCompactSearch ?? null;
    makeAutoObservable<this, "layout" | "showCompactSearch">(
      this,
      { layout: false, showCompactSearch: false },
      { autoBind: true },
    );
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

  /** Opens the docked view that shows the Details tab `tab`. */
  openDetailsTab(tab: ContentEditorDetailsTab) {
    this.detailsTab = tab;
    this.dockedLayout?.openView(DETAILS_TAB_VIEWS[tab]);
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

  setTextSize(textSize: ContentEditorTextSize) {
    if (this.textSize === textSize) {
      return;
    }

    this.textSize = textSize;
    writeContentEditorTextSize(textSize);
  }

  /** The grid shows the # (segment number) column. */
  get showSegmentNumbers(): boolean {
    return showsContentEditorSegmentNumbers(this.density, this.segmentNumbersChoice);
  }

  setShowSegmentNumbers(show: boolean) {
    if (this.segmentNumbersChoice === show) {
      return;
    }

    this.segmentNumbersChoice = show;
    writeContentEditorSegmentNumbers(show);
  }

  setShowSpaces(show: boolean) {
    if (this.showSpaces === show) {
      return;
    }

    this.showSpaces = show;
    writeContentEditorShowSpaces(show);
  }

  setShowTmMatchColumn(show: boolean) {
    if (this.showTmMatchColumn === show) {
      return;
    }

    this.showTmMatchColumn = show;
    writeContentEditorTmMatchColumn(show);
  }

  setShowScreenshotColumn(show: boolean) {
    if (this.showScreenshotColumn === show) {
      return;
    }

    this.showScreenshotColumn = show;
    writeContentEditorScreenshotColumn(show);
  }

  setShowNearbyStrings(show: boolean) {
    if (this.showNearbyStrings === show) {
      return;
    }

    this.showNearbyStrings = show;
    writeContentEditorNearbyStrings(show);
  }

  setShowContextNotes(show: boolean) {
    if (this.showContextNotes === show) {
      return;
    }

    this.showContextNotes = show;
    writeContentEditorContextNotes(show);
  }

  setTmMatchDetailShown(detail: ContentEditorTmMatchDetail, shown: boolean) {
    if (this.hiddenTmMatchDetails.includes(detail) !== shown) {
      return;
    }

    this.hiddenTmMatchDetails = shown
      ? this.hiddenTmMatchDetails.filter((hidden) => hidden !== detail)
      : [...this.hiddenTmMatchDetails, detail];
    writeContentEditorHiddenTmMatchDetails(this.hiddenTmMatchDetails);
  }

  setTrackChanges(track: boolean) {
    if (this.trackChanges === track) {
      return;
    }

    this.trackChanges = track;
    writeContentEditorTrackChanges(track);
  }

  setChangesBaseline(baseline: ContentEditorChangesBaseline) {
    if (this.changesBaseline === baseline) {
      return;
    }

    this.changesBaseline = baseline;
    writeContentEditorChangesBaseline(baseline);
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
    this.showCompactSearch?.();
    this.tmSearchRequest = { query, nonce: (this.tmSearchRequest?.nonce ?? 0) + 1 };
  }

  markTmSearchRequestHandled(nonce: number) {
    this.tmSearchHandledNonce = Math.max(this.tmSearchHandledNonce, nonce);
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
  }

  setPictureView(view: StudioView) {
    this.pictureView = view;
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
