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
import { autorun } from "mobx";
import { describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorIntelligenceStore } from "./content-editor-intelligence-store";
import { ContentEditorLayoutStore } from "./content-editor-layout-store";
import { ContentEditorQueueStore } from "./content-editor-queue-store";
import { ContentEditorSegmentDraft } from "./content-editor-segment-draft";
import { ContentEditorSegmentStore } from "./content-editor-segment-store";
import { ContentEditorWorkspaceUiStore } from "./content-editor-workspace-ui-store";
import { ContentEditorWorkspaceOrchestrator } from "../content-editor-workspace-orchestrator";
import {
  CAT_FILES_PANEL_COLLAPSED_STORAGE_KEY,
  CAT_SHORTCUT_HINTS_HIDDEN_STORAGE_KEY,
} from "../content-editor-workspace-panel-state";

const queueSegments = [
  { id: "seg-01", index: 1, key: "first", sourceText: "First" },
  { id: "seg-02", index: 2, key: "second", sourceText: "Second" },
  { id: "seg-03", index: 3, key: "third", sourceText: "Third" },
] as const;

it("keeps server snapshot objects as given instead of observable copies", () => {
  const intelligence = new ContentEditorIntelligenceStore();
  const record = { glossaryTerms: [] };
  const checks = [{ id: "check", label: "QA", status: "warn" as const, message: "Check" }];
  intelligence.setSegment("first", record);
  intelligence.setChecks("first", checks, true);

  expect(intelligence.bySegment.first).toBe(record);
  expect(intelligence.segmentFormatChecks.first).toBe(checks);
  expect(intelligence.formatChecks).toBe(checks);

  const segments = new ContentEditorSegmentStore();
  const comments = [{ id: "comment", body: "Hi", type: "comment" as const }];
  segments.setComments("first", comments as never);
  expect(segments.comments.get("first")).toBe(comments);
});

it("does not invalidate another segment's intelligence when checks arrive", () => {
  const store = new ContentEditorIntelligenceStore();
  store.setSegment("first", { glossaryTerms: [] });
  let runs = 0;
  const dispose = autorun(() => {
    const first = store.bySegment.first;
    runs += 1;
    return first;
  });
  store.setSegment("second", { glossaryTerms: [], aiSuggestion: "Bonjour" });
  expect(runs).toBe(1);
  dispose();
});

describe("ContentEditorQueueStore", () => {
  it("constructs without throwing when storage is unavailable", () => {
    vi.stubGlobal("localStorage", undefined);
    vi.stubGlobal("window", {});

    try {
      const queue = new ContentEditorQueueStore();
      expect(queue.selectionMode).toBe(false);
      expect(() => queue.setSelectionMode(true)).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("sorts segments by index", () => {
    const queue = new ContentEditorQueueStore();
    queue.replace([
      { id: "seg-03", index: 3, key: "third", sourceText: "Third" },
      { id: "seg-01", index: 1, key: "first", sourceText: "First" },
    ]);

    expect(queue.segments.map((segment) => segment.id)).toEqual(["seg-01", "seg-03"]);
  });

  it("keeps queue selection and checked IDs within the current queue", () => {
    const queue = new ContentEditorQueueStore();
    queue.replace(queueSegments.slice(0, 2));
    queue.select("seg-02");
    queue.selectAll(["seg-01", "seg-02"]);

    queue.replace([queueSegments[0]]);

    expect(queue.selectedSegmentId).toBe("seg-01");
    expect([...queue.checkedSegmentIds]).toEqual(["seg-01"]);
  });

  it("merges segments without dropping existing queue entries", () => {
    const queue = new ContentEditorQueueStore();
    queue.replace([queueSegments[0]]);
    queue.merge([queueSegments[1]]);

    expect(queue.segments.map((segment) => segment.id)).toEqual(["seg-01", "seg-02"]);
  });

  it("removes a segment and its checked state", () => {
    const queue = new ContentEditorQueueStore();
    queue.replace([...queueSegments]);
    queue.toggleChecked("seg-02", true);

    queue.remove("seg-02");

    expect(queue.segments.map((segment) => segment.id)).toEqual(["seg-01", "seg-03"]);
    expect(queue.checkedSegmentIds.has("seg-02")).toBe(false);
  });

  it("clears checked segments when the filter changes", () => {
    const queue = new ContentEditorQueueStore();
    queue.replace([...queueSegments]);
    queue.toggleChecked("seg-02", true);

    queue.setFilter("needs_review");

    expect(queue.filter).toBe("needs_review");
    expect(queue.checkedSegmentIds.size).toBe(0);
  });

  it("stores queue search independently of the segment list", () => {
    const queue = new ContentEditorQueueStore();

    queue.setSearch("welcome");

    expect(queue.search).toBe("welcome");
  });

  it("clears checked segments when bulk selection mode is turned off", () => {
    const queue = new ContentEditorQueueStore();
    queue.replace([...queueSegments]);
    queue.toggleChecked("seg-02", true);

    queue.setSelectionMode(true);
    queue.setSelectionMode(false);

    expect(queue.selectionMode).toBe(false);
    expect(queue.checkedSegmentIds.size).toBe(0);
  });

  it("toggles hidden metadata on queue segments", () => {
    const queue = new ContentEditorQueueStore();
    queue.replace([...queueSegments]);

    queue.setHidden(["seg-02"], true);
    expect(queue.segments.find((segment) => segment.id === "seg-02")?.isHidden).toBe(true);

    queue.setHidden(["seg-02"], false);
    expect(queue.segments.find((segment) => segment.id === "seg-02")?.isHidden).toBeUndefined();
  });

  it("toggles locked metadata on queue segments", () => {
    const queue = new ContentEditorQueueStore();
    queue.replace([...queueSegments]);

    queue.setLocked(["seg-02"], true);
    expect(queue.segments.find((segment) => segment.id === "seg-02")?.isLocked).toBe(true);

    queue.setLocked(["seg-02"], false);
    expect(queue.segments.find((segment) => segment.id === "seg-02")?.isLocked).toBeUndefined();
  });

  it("falls back to the first visible segment when the selected segment disappears", () => {
    const queue = new ContentEditorQueueStore();
    queue.replace([...queueSegments]);
    queue.select("seg-03");

    queue.reconcileVisibleIds(new Set(["seg-01", "seg-02"]));

    expect(queue.selectedSegmentId).toBe("seg-01");
    expect([...queue.checkedSegmentIds]).toEqual([]);
  });

  describe("Shift-click ranges", () => {
    const order = ["seg-01", "seg-02", "seg-03", "seg-04", "seg-05"];
    const ticked = (queue: ContentEditorQueueStore) => [...queue.checkedSegmentIds].sort();

    it("ticks every row from the last box clicked to the Shift-clicked one, either way round", () => {
      const queue = new ContentEditorQueueStore();
      queue.checkFromClick("seg-04", true);
      queue.checkFromClick("seg-02", true, order);

      expect(ticked(queue)).toEqual(["seg-02", "seg-03", "seg-04"]);
    });

    it("gives the range the clicked box's new state, so a Shift-click can untick", () => {
      const queue = new ContentEditorQueueStore();
      queue.selectAll(order);
      queue.checkFromClick("seg-02", false);
      queue.checkFromClick("seg-04", false, order);

      expect(ticked(queue)).toEqual(["seg-01", "seg-05"]);
    });

    it("starts the next range at the last box clicked, Shift or not", () => {
      const queue = new ContentEditorQueueStore();
      queue.checkFromClick("seg-01", true);
      queue.checkFromClick("seg-02", true, order);
      queue.checkFromClick("seg-05", true, order);

      expect(ticked(queue)).toEqual(order);
      queue.checkFromClick("seg-03", false, order);
      expect(ticked(queue)).toEqual(["seg-01", "seg-02"]);
    });

    it("ticks just the clicked row with no earlier click, or one no longer in the list", () => {
      const queue = new ContentEditorQueueStore();
      queue.checkFromClick("seg-03", true, order);
      expect(ticked(queue)).toEqual(["seg-03"]);

      // The list no longer shows seg-03, as after a search.
      queue.checkFromClick("seg-05", true, ["seg-04", "seg-05"]);
      expect(ticked(queue)).toEqual(["seg-03", "seg-05"]);
    });

    it.each([
      ["the filter changes", (queue: ContentEditorQueueStore) => queue.setFilter("untranslated")],
      ["the sort changes", (queue: ContentEditorQueueStore) => queue.setSort("untranslated_first")],
      ["Select is turned off", (queue: ContentEditorQueueStore) => queue.setSelectionMode(false)],
      [
        "the file or language changes",
        (queue: ContentEditorQueueStore) => queue.resetForFileScope(),
      ],
    ])("forgets the start when %s", (_case, change) => {
      const queue = new ContentEditorQueueStore();
      queue.checkFromClick("seg-01", true);
      change(queue);
      queue.checkFromClick("seg-04", true, order);

      expect(ticked(queue)).toEqual(["seg-04"]);
    });

    it("keeps the start through a search that still lists it", () => {
      const queue = new ContentEditorQueueStore();
      queue.checkFromClick("seg-02", true);
      queue.setSearch("second");
      queue.checkFromClick("seg-05", true, ["seg-02", "seg-04", "seg-05"]);

      expect(ticked(queue)).toEqual(["seg-02", "seg-04", "seg-05"]);
    });
  });
  it("keeps the row objects it is given, so per-row caches stay keyed by them", () => {
    const queue = new ContentEditorQueueStore();
    const first = { ...queueSegments[0], inlineTags: [] };
    queue.replace([first]);

    expect(queue.segmentMeta.get("seg-01")).toBe(first);
    expect(queue.segments[0]).toBe(first);
  });

  it("does not re-sort or notify the order when a row changes in place", () => {
    const queue = new ContentEditorQueueStore();
    queue.replace([...queueSegments]);
    const order = queue.orderedSegmentIds;
    let orderRuns = 0;
    const dispose = autorun(() => {
      const ids = queue.orderedSegmentIds;
      orderRuns += 1;
      return ids;
    });

    queue.upsert({ ...queueSegments[1], sourceText: "Second, edited" });
    queue.setHidden(["seg-03"], true);

    expect(orderRuns).toBe(1);
    expect(queue.orderedSegmentIds).toBe(order);
    expect(queue.segments.map((segment) => segment.sourceText)).toEqual([
      "First",
      "Second, edited",
      "Third",
    ]);
    dispose();
  });

  it("re-sorts when rows arrive, leave or move", () => {
    const queue = new ContentEditorQueueStore();
    queue.merge([queueSegments[2], queueSegments[0]]);
    expect(queue.orderedSegmentIds).toEqual(["seg-01", "seg-03"]);

    queue.upsert(queueSegments[1]);
    expect(queue.orderedSegmentIds).toEqual(["seg-01", "seg-02", "seg-03"]);

    queue.upsert({ ...queueSegments[0], index: 4 });
    expect(queue.orderedSegmentIds).toEqual(["seg-02", "seg-03", "seg-01"]);

    queue.remove("seg-03");
    expect(queue.orderedSegmentIds).toEqual(["seg-02", "seg-01"]);

    queue.clearSegments();
    expect(queue.segments).toEqual([]);
  });

  it("keeps the same segments array when nothing in it changed", () => {
    const queue = new ContentEditorQueueStore();
    queue.replace([...queueSegments]);
    const seen: unknown[] = [];
    const dispose = autorun(() => {
      seen.push(queue.segments);
    });

    queue.upsert(queueSegments[0]);
    queue.select("seg-02");

    expect(seen).toHaveLength(1);
    dispose();
  });
});

describe("ContentEditorSegmentDraft", () => {
  it("tracks dirty state from the saved baseline", () => {
    const draft = new ContentEditorSegmentDraft("seg-01", "Saved", "pending");

    expect(draft.isDirty).toBe(false);

    draft.setTargetText("Edited");
    expect(draft.isDirty).toBe(true);

    draft.markSaved("Edited", "reviewed");
    expect(draft.isDirty).toBe(false);
    expect(draft.status).toBe("reviewed");
  });

  it("applies server snapshots without leaving the draft dirty", () => {
    const draft = new ContentEditorSegmentDraft("seg-01", "Local", "pending");
    draft.setTargetText("Unsaved");

    draft.applyServerTarget("Server", "reviewed");

    expect(draft.targetText).toBe("Server");
    expect(draft.isDirty).toBe(false);
    expect(draft.status).toBe("reviewed");
  });

  it("ignores no-op server target and status updates", () => {
    const draft = new ContentEditorSegmentDraft("seg-01", "Saved", "reviewed");
    let notifications = 0;
    const dispose = autorun(() => {
      const values = [draft.targetText, draft.savedTargetText, draft.status];
      notifications += 1;
      return values;
    });

    notifications = 0;
    draft.applyServerTarget("Saved", "reviewed");
    draft.applyServerStatus("reviewed");

    expect(notifications).toBe(0);
    dispose();
  });

  it("updates status from server without changing the target baseline", () => {
    const draft = new ContentEditorSegmentDraft("seg-01", "Saved", "pending");

    draft.applyServerStatus("skipped");

    expect(draft.status).toBe("skipped");
    expect(draft.isDirty).toBe(false);
  });
});

describe("ContentEditorSegmentStore", () => {
  it("owns segment drafts independently from queue metadata", () => {
    const segments = new ContentEditorSegmentStore();
    segments.setTargetText("seg-01", "Draft", true);

    expect(segments.dirtySegmentIds.has("seg-01")).toBe(true);
    expect(segments.hasDirtySegments).toBe(true);
    expect(segments.removeIfClean("seg-01")).toBe(false);

    segments.markSaved("seg-01", "Saved", "needs_review", true);
    expect(segments.removeIfClean("seg-01")).toBe(true);
  });

  it("ignores edits for segments that are not in the queue", () => {
    const segments = new ContentEditorSegmentStore();

    segments.setTargetText("missing", "Draft", false);
    segments.setStatus("missing", "skipped", false);

    expect(segments.drafts.size).toBe(0);
  });

  it("creates a draft when setting status for an unedited queued segment", () => {
    const segments = new ContentEditorSegmentStore();

    segments.setStatus("seg-01", "skipped", true);

    expect(segments.drafts.get("seg-01")).toMatchObject({
      targetText: "",
      status: "skipped",
    });
  });

  it("clears drafts and comments", () => {
    const segments = new ContentEditorSegmentStore();
    segments.setTargetText("seg-01", "Draft", true);
    segments.comments.set("seg-01", [
      { id: "c-1", type: "comment", status: null, text: "Note", createdAt: null, locale: null },
    ]);

    segments.clear();

    expect(segments.drafts.size).toBe(0);
    expect(segments.comments.size).toBe(0);
  });

  it("clears comment errors", () => {
    const segments = new ContentEditorSegmentStore();
    segments.commentPostError = "Failed to post.";

    segments.clearCommentError();

    expect(segments.commentPostError).toBeUndefined();
  });
});

describe("ContentEditorIntelligenceStore", () => {
  it("owns segment intelligence and selected checks", () => {
    const intelligence = new ContentEditorIntelligenceStore();
    intelligence.mergeSegment("seg-01", {
      glossaryTerms: [],
      aiSuggestion: "Suggestion",
    });
    intelligence.setChecks(
      "seg-01",
      [{ id: "check", label: "Check", status: "pass", message: "Passed" }],
      true,
    );

    expect(intelligence.bySegment["seg-01"]?.aiSuggestion).toBe("Suggestion");
    expect(intelligence.formatChecks[0]?.id).toBe("check");
  });

  it("keeps file-level checks unchanged when updating a non-selected segment", () => {
    const intelligence = new ContentEditorIntelligenceStore();
    intelligence.formatChecks = [
      { id: "selected-check", label: "Selected", status: "pass", message: "Visible" },
    ];

    intelligence.setChecks(
      "seg-02",
      [{ id: "other-check", label: "Other", status: "warn", message: "Hidden" }],
      false,
    );

    expect(intelligence.formatChecks[0]?.id).toBe("selected-check");
    expect(intelligence.segmentFormatChecks["seg-02"]?.[0]?.id).toBe("other-check");
  });

  it("merges segment intelligence on top of file defaults", () => {
    const intelligence = new ContentEditorIntelligenceStore();
    intelligence.fileIntelligence = {
      glossaryTerms: [],
      productMeaning: "File meaning",
      aiSuggestion: "File suggestion",
    };

    intelligence.mergeSegment("seg-01", { productMeaning: "Segment meaning" });

    expect(intelligence.bySegment["seg-01"]).toMatchObject({
      productMeaning: "Segment meaning",
      aiSuggestion: "File suggestion",
    });
  });

  it("tracks agent context reveal and lookup lifecycle", () => {
    const intelligence = new ContentEditorIntelligenceStore();

    intelligence.revealAgentContext("seg-01");
    intelligence.beginContextLookup("seg-01");
    intelligence.endContextLookup("seg-01");

    expect(intelligence.revealedAgentContextSegmentIds.has("seg-01")).toBe(true);
    expect(intelligence.contextLoadingSegmentIds.has("seg-01")).toBe(false);
  });

  it("primes the add-to-glossary wizard and remembers created glossaries", () => {
    const intelligence = new ContentEditorIntelligenceStore();

    intelligence.setGlossaryDefinition("kept until remount");
    intelligence.primeGlossaryWizard({
      sourceTerm: "Dashboard",
      targetTerm: "Bảng điều khiển",
      selectedGlossaryId: "glossary-1",
      defaultGlossaryName: "Shared with Product.",
    });
    intelligence.primeGlossaryWizard({
      sourceTerm: "Later",
      targetTerm: "Sau",
      selectedGlossaryId: "glossary-2",
      defaultGlossaryName: "Shared with Design.",
    });

    expect(intelligence.glossaryPrimaryTerm).toBe("Later");
    expect(intelligence.glossaryTargetDraft).toBe("Sau");
    expect(intelligence.glossarySelectedId).toBe("glossary-2");
    expect(intelligence.glossaryNewName).toBe("Shared with Design.");
    expect(intelligence.glossaryDefinition).toBe("");

    intelligence.setGlossaryCreateDialogOpen(true, "Shared with Product.");
    intelligence.rememberCreatedGlossary({
      id: "glossary-created",
      name: "Product team terms",
      teamId: "team-product",
    });

    expect(intelligence.glossaryCreated).toEqual([
      { id: "glossary-created", name: "Product team terms", teamId: "team-product" },
    ]);
    expect(intelligence.glossarySelectedId).toBe("glossary-created");
    expect(intelligence.glossaryCreateDialogOpen).toBe(false);
  });
});

describe("ContentEditorWorkspaceUiStore", () => {
  it("tracks file-view dirty flags, source pane, and generate dialog", () => {
    const ui = new ContentEditorWorkspaceUiStore();

    ui.applyFileViewViewer("image");
    expect(ui.fileViewSourcePaneVisible).toBe(true);

    ui.setFileViewImageLayersDirty(true);
    ui.setFileViewGenerateDialogOpen(true);
    ui.toggleFileViewSourcePane();
    expect(ui.fileViewImageLayersDirty).toBe(true);
    expect(ui.fileViewGenerateDialogOpen).toBe(true);
    expect(ui.fileViewSourcePaneVisible).toBe(false);

    ui.applyFileViewViewer("markdown");
    expect(ui.fileViewImageLayersDirty).toBe(false);
    expect(ui.fileViewGenerateDialogOpen).toBe(false);
    expect(ui.fileViewDocumentReviewBlocked).toBe(true);
    expect(ui.fileViewSourcePaneVisible).toBe(false);

    ui.applyFileViewViewer("markdown");
    ui.setFileViewDocumentReviewBlocked(false);
    expect(ui.fileViewDocumentReviewBlocked).toBe(false);
  });

  it("opens the translation memory for a search and remembers which was handled", () => {
    const ui = new ContentEditorWorkspaceUiStore();

    ui.requestTmSearch("save changes");
    expect(ui.detailsTab).toBe("details");
    expect(ui.tmSearchRequest).toEqual({ query: "save changes", nonce: 1 });

    ui.markTmSearchRequestHandled(1);
    ui.requestTmSearch("");
    expect(ui.tmSearchRequest).toEqual({ query: "", nonce: 2 });
    expect(ui.tmSearchHandledNonce).toBe(1);

    ui.markTmSearchRequestHandled(2);
    ui.markTmSearchRequestHandled(1);
    expect(ui.tmSearchHandledNonce).toBe(2);
  });

  it("opens one toolbar dialog at a time and keeps the export format across openings", () => {
    const ui = new ContentEditorWorkspaceUiStore();

    expect(ui.chromeDialog).toBeNull();
    expect(ui.exportFormat).toBe("csv");

    ui.openChromeDialog("export");
    ui.setExportFormat("xliff");
    ui.openChromeDialog("import");
    expect(ui.chromeDialog).toBe("import");

    ui.openChromeDialog("shortcuts");
    expect(ui.chromeDialog).toBe("shortcuts");

    ui.closeChromeDialog();
    ui.openChromeDialog("export");
    expect(ui.chromeDialog).toBe("export");
    expect(ui.exportFormat).toBe("xliff");
  });

  it("persists the shortcut hint preference", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });

    try {
      const ui = new ContentEditorWorkspaceUiStore();
      expect(ui.shortcutHintsHidden).toBe(false);

      ui.setShortcutHintsHidden(true);

      expect(store.get(CAT_SHORTCUT_HINTS_HIDDEN_STORAGE_KEY)).toBe("true");
      expect(new ContentEditorWorkspaceUiStore().shortcutHintsHidden).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("persists the files panel collapse state", () => {
    const store = new Map<string, string>();
    const setItem = vi.fn((key: string, value: string) => store.set(key, value));
    vi.stubGlobal("localStorage", { getItem: (key: string) => store.get(key) ?? null, setItem });

    try {
      const ui = new ContentEditorWorkspaceUiStore();

      expect(ui.filesPanelCollapsed).toBe(false);

      ui.toggleFilesPanel();

      expect(ui.filesPanelCollapsed).toBe(true);
      expect(setItem).toHaveBeenCalledWith(CAT_FILES_PANEL_COLLAPSED_STORAGE_KEY, "true");

      expect(new ContentEditorWorkspaceUiStore().filesPanelCollapsed).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("toggles the docked sidebars instead while the workspace host is on screen", () => {
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", { getItem: vi.fn(() => null), setItem });

    try {
      const layout = new ContentEditorLayoutStore({ readSavedLayout: () => null });
      const ui = new ContentEditorWorkspaceUiStore({ layout });
      layout.openFamily("strings");
      layout.setHostMounted(true);
      const applyPending = () =>
        layout.handleModelChanged(layout.pendingModel!, {
          reason: "setModel",
          isUserInteraction: false,
        });

      expect(ui.filesPanelCollapsed).toBe(false);

      ui.toggleFilesPanel();
      layout.toggleSlot("right");
      applyPending();
      expect(ui.filesPanelCollapsed).toBe(true);
      expect(layout.visibleViews).toEqual(["grid"]);
      // The docked layout keeps its own state.
      expect(setItem).not.toHaveBeenCalled();

      ui.revealQaDetails();
      applyPending();
      expect(layout.visibleViews).toEqual(["grid", "qa"]);

      layout.setHostMounted(false);
      expect(ui.filesPanelCollapsed).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("opens the QA tab when QA details are revealed", () => {
    vi.stubGlobal("localStorage", { getItem: vi.fn(), setItem: vi.fn() });

    try {
      const ui = new ContentEditorWorkspaceUiStore();

      ui.revealQaDetails();

      expect(ui.qaDetailsRevealNonce).toBe(1);
      expect(ui.detailsTab).toBe("qa");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps collapsed Details sections in memory and keeps the Activity filter", () => {
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", { getItem: vi.fn(() => '["tm"]'), setItem });

    try {
      const ui = new ContentEditorWorkspaceUiStore();
      expect(ui.detailsSections.isCollapsed("tm")).toBe(false);

      ui.detailsSections.toggle("tm");
      ui.detailsSections.setCollapsed("source", true);
      expect(ui.detailsSections.isCollapsed("tm")).toBe(true);
      expect(ui.detailsSections.isCollapsed("source")).toBe(true);
      expect(setItem).not.toHaveBeenCalled();

      ui.setSegmentActivityFilter("edits");
      expect(ui.segmentActivityFilter).toBe("edits");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("skips persistence when collapse state is applied transiently", () => {
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", { getItem: vi.fn(), setItem });

    try {
      const ui = new ContentEditorWorkspaceUiStore();
      ui.setFilesPanelCollapsed(true, { persist: false });

      expect(ui.filesPanelCollapsed).toBe(true);
      expect(setItem).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("reveals QA details through a store signal instead of a window event", () => {
    const ui = new ContentEditorWorkspaceUiStore();

    expect(ui.qaDetailsRevealNonce).toBe(0);

    ui.revealQaDetails();
    ui.revealQaDetails();

    expect(ui.qaDetailsRevealNonce).toBe(2);
  });

  it("tracks the virtualized side-by-side viewport and load range", () => {
    const ui = new ContentEditorWorkspaceUiStore();

    ui.setSideBySideViewport({
      visibleSegmentIds: ["seg-01", "seg-02"],
      loadSegmentIds: ["seg-01", "seg-02", "seg-03"],
    });

    expect(ui.visibleSideBySideSegmentIds).toEqual(["seg-01", "seg-02"]);
    expect(ui.loadSideBySideSegmentIds).toEqual(["seg-01", "seg-02", "seg-03"]);

    ui.setSideBySideViewport({ visibleSegmentIds: [], loadSegmentIds: [] });

    expect(ui.visibleSideBySideSegmentIds).toEqual([]);
    expect(ui.loadSideBySideSegmentIds).toEqual([]);
  });

  it("persists selection mode and clears checked strings when it is turned off", () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: vi.fn((key: string) => storage.get(key) ?? null),
        setItem: vi.fn((key: string, value: string) => storage.set(key, value)),
      },
    });

    try {
      const orchestrator = new ContentEditorWorkspaceOrchestrator();

      orchestrator.setSelectionMode(true);
      expect(orchestrator.queue.selectionMode).toBe(true);
      expect(storage.get("content-editor-queue:selection-mode:v1")).toBe("true");

      orchestrator.queue.toggleChecked("seg-1", true);
      orchestrator.queue.toggleChecked("seg-2", true);
      expect(orchestrator.queue.checkedSegmentIds.size).toBe(2);

      orchestrator.setSelectionMode(false);
      expect(orchestrator.queue.selectionMode).toBe(false);
      expect(orchestrator.queue.checkedSegmentIds.size).toBe(0);
      expect(storage.get("content-editor-queue:selection-mode:v1")).toBe("false");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
