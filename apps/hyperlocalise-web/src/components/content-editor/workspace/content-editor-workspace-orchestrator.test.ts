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

import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";

import type { ContentEditorQueueFilter } from "@/packages/content-editor/filtering-strings/queue-filter";

import {
  createCatWorkspace,
  type ContentEditorWorkspaceOrchestrator,
} from "./content-editor-workspace-orchestrator";
import {
  addSaveFailureFormatCheck,
  getAiSuggestionForSegment,
  resolveSegmentIntelligenceForDisplay,
} from "./store/content-editor-workspace-store-utils";

/** Applies a filter to the workspace and reads the rows the queue panel shows. */
function queuePanel(
  store: ContentEditorWorkspaceOrchestrator,
  filter: ContentEditorQueueFilter,
  usesServerFilter: boolean,
) {
  store.queue.setFilter(filter);
  store.queue.setUsesServerFilter(usesServerFilter);
  return store.queuePanelSegments;
}

/** Applies a filter to the workspace and reads the rows it shows. */
function filteredQueue(
  store: ContentEditorWorkspaceOrchestrator,
  filter: ContentEditorQueueFilter,
  usesServerFilter: boolean,
) {
  store.queue.setFilter(filter);
  store.queue.setUsesServerFilter(usesServerFilter);
  return store.filteredQueueSegments;
}

describe("editor subscription boundaries", () => {
  it("starts with the host's server-filter mode so the first render lists the server page", () => {
    const store = createCatWorkspace(createContentEditorWorkspaceState(), null, {
      initialQueueFilter: "needs_review",
      usesServerQueueFilter: true,
    });

    expect(store.queue.usesServerFilter).toBe(true);
    expect(store.filteredQueueSegments).toEqual(store.queue.segments);
  });

  it("reuses the filtered queue while it is observed and recomputes when the store filter changes", () => {
    const store = createCatWorkspace(createContentEditorWorkspaceState());
    const stop = autorun(() => {
      return store.filteredQueueSegments;
    });
    const first = store.filteredQueueSegments;
    expect(store.filteredQueueSegments).toBe(first);

    store.queue.setFilter("skipped");
    expect(store.filteredQueueSegments).not.toBe(first);
    expect(store.filteredQueueSegments).toEqual([]);
    stop();
  });

  it("hydrates without throwing when the localStorage identifier is missing", () => {
    vi.stubGlobal("localStorage", undefined);
    vi.stubGlobal("window", undefined);

    try {
      expect(() => createCatWorkspace(createContentEditorWorkspaceState())).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("gives queue rows the file's message format and placeholder patterns", () => {
    const state = createContentEditorWorkspaceState();
    const store = createCatWorkspace({
      ...state,
      fileContext: {
        ...state.fileContext,
        messageFormat: "i18next",
        placeholderPatterns: ["%%[a-z]+%%"],
      },
    });
    const row = store.queuePanelSegments[0]!;
    expect(row.messageFormat).toBe("i18next");
    expect(row.placeholderPatterns).toEqual(["%%[a-z]+%%"]);
  });

  it("keeps the ordered queue subscription stable when a draft changes", () => {
    const store = createCatWorkspace(createContentEditorWorkspaceState());
    let listReads = 0;
    let rowReads = 0;
    const stopList = autorun(() => {
      const segments = store.queuePanelSegments;
      listReads += 1;
      return segments;
    });
    const row = store.queuePanelSegments[0]!;
    const stopRow = autorun(() => {
      const targetText = row.targetText;
      rowReads += 1;
      return targetText;
    });
    const before = listReads;
    store.setTargetText(row.id, "Changed translation");
    expect(listReads).toBe(before);
    expect(rowReads).toBe(2);
    expect(row.targetText).toBe("Changed translation");
    stopList();
    stopRow();
  });

  it("keeps the selected segment view stable while its translation changes", () => {
    const store = createCatWorkspace(createContentEditorWorkspaceState());
    let selectionReads = 0;
    let textReads = 0;
    const stopSelection = autorun(() => {
      const selection = [store.selectedSegmentView?.id, store.intelligenceSegmentView?.key];
      selectionReads += 1;
      return selection;
    });
    const selected = store.selectedSegmentView!;
    const stopText = autorun(() => {
      const targetText = selected.targetText;
      textReads += 1;
      return targetText;
    });

    store.setTargetText(selected.id, "Typed translation");

    expect(selectionReads).toBe(1);
    expect(textReads).toBe(2);
    expect(store.selectedSegmentView).toBe(selected);
    expect(selected.targetText).toBe("Typed translation");
    stopSelection();
    stopText();
  });

  it("gives the lazy selected view the same fields as the composed view", () => {
    const store = createCatWorkspace(createContentEditorWorkspaceState());
    const selected = store.selectedSegmentView!;
    store.setTargetText(selected.id, "Typed translation");

    expect({ ...selected }).toEqual(store.getSegmentView(selected.id));
  });

  it("keeps target and comment loading local to the requested segment", () => {
    const store = createCatWorkspace(createContentEditorWorkspaceState());
    const [first, second] = store.queue.segments;
    store.setSelectedSegmentId(first!.id);
    store.setSegmentTargetLoading(true, first!.id);
    store.setCommentsLoading(true, first!.id);
    expect(store.isSegmentTargetLoading).toBe(true);
    store.setSelectedSegmentId(second!.id);
    expect(store.isSegmentTargetLoading).toBe(false);
    expect(store.isCommentsLoading).toBe(false);
    store.setSelectedSegmentId(first!.id);
    expect(store.isCommentsLoading).toBe(true);
  });
});

describe("ContentEditorWorkspaceOrchestrator hydration", () => {
  it("preserves selected segment and unsaved target edits across server refreshes", () => {
    const previousInitialState = createContentEditorWorkspaceState({
      selectedSegmentId: "seg-02",
      segments: [
        {
          id: "seg-01",
          index: 1,
          key: "first",
          sourceText: "First",
          targetText: "Old first",
          sourceLocale: "en-US",
          targetLocale: "vi",
          status: "needs_review",
        },
        {
          id: "seg-02",
          index: 2,
          key: "second",
          sourceText: "Second",
          targetText: "Old second",
          sourceLocale: "en-US",
          targetLocale: "vi",
          status: "pending",
        },
      ],
    });
    const store = createCatWorkspace(previousInitialState);
    store.setTargetText("seg-02", "Unsaved second");
    store.setFormatChecks(
      "seg-02",
      [
        {
          id: "edited-check",
          label: "Edited format",
          status: "pass",
          message: "Edited segment checks are still current.",
        },
      ],
      false,
    );

    const nextInitialState = createContentEditorWorkspaceState({
      selectedSegmentId: "seg-01",
      segments: [
        {
          id: "seg-01",
          index: 1,
          key: "first",
          sourceText: "First",
          targetText: "Saved first",
          sourceLocale: "en-US",
          targetLocale: "vi",
          status: "reviewed",
        },
        {
          id: "seg-02",
          index: 2,
          key: "second",
          sourceText: "Second",
          targetText: "Old second",
          sourceLocale: "en-US",
          targetLocale: "vi",
          status: "pending",
        },
      ],
    });

    store.hydrateFromServerSnapshot(nextInitialState);

    expect(store.queue.selectedSegmentId).toBe("seg-02");
    expect(store.getSegmentView("seg-01")).toMatchObject({
      id: "seg-01",
      targetText: "Old first",
      status: "needs_review",
    });
    expect(store.getSegmentView("seg-02")).toMatchObject({
      id: "seg-02",
      targetText: "Unsaved second",
      status: "pending",
    });
    expect(store.intelligenceState.segmentFormatChecks["seg-02"]?.[0]).toMatchObject({
      id: "edited-check",
    });
  });

  it("preserves save failure checks for unedited segments across server refreshes", () => {
    const previousInitialState = createContentEditorWorkspaceState({
      selectedSegmentId: "seg-02",
      segments: [
        {
          id: "seg-02",
          index: 2,
          key: "second",
          sourceText: "Second",
          targetText: "Old second",
          sourceLocale: "en-US",
          targetLocale: "vi",
          status: "pending",
        },
      ],
    });
    const store = createCatWorkspace(previousInitialState);
    store.addSaveFailureCheck("seg-02", "Provider rejected the update.", "Save failed");

    const nextInitialState = createContentEditorWorkspaceState({
      selectedSegmentId: "seg-02",
      segments: [
        {
          id: "seg-02",
          index: 2,
          key: "second",
          sourceText: "Second",
          targetText: "Old second",
          sourceLocale: "en-US",
          targetLocale: "vi",
          status: "pending",
        },
      ],
      segmentFormatChecks: {
        "seg-02": [],
      },
    });

    store.hydrateFromServerSnapshot(nextInitialState);

    expect(store.intelligenceState.segmentFormatChecks["seg-02"]).toContainEqual(
      expect.objectContaining({
        id: "save-failed-seg-02",
        message: "Provider rejected the update.",
      }),
    );
  });

  it("preserves lazy-loaded translation when paginated queue snapshots rehydrate twice", () => {
    const pageOne = createContentEditorWorkspaceState({
      selectedSegmentId: "seg-01",
      queueSegments: [
        { id: "seg-01", index: 1, key: "hero.title", sourceText: "Hello" },
        { id: "seg-02", index: 2, key: "settings.title", sourceText: "Settings" },
      ],
    });
    const store = createCatWorkspace(pageOne);

    store.applySegmentTarget("seg-01", {
      text: "Bonjour",
      externalTranslationId: "translation-1",
      isApproved: false,
    });

    const pageOneAndTwo = createContentEditorWorkspaceState({
      selectedSegmentId: "seg-01",
      queueSegments: [
        { id: "seg-01", index: 1, key: "hero.title", sourceText: "Hello" },
        { id: "seg-02", index: 2, key: "settings.title", sourceText: "Settings" },
        { id: "seg-03", index: 3, key: "footer.title", sourceText: "Footer" },
      ],
    });

    store.hydrateFromServerSnapshot(pageOneAndTwo);
    store.hydrateFromServerSnapshot(pageOneAndTwo);

    expect(store.getSegmentView("seg-01")?.targetText).toBe("Bonjour");
    expect(store.getSegmentView("seg-03")?.targetText).toBe("");
  });

  it("removes stale unedited segments while preserving dirty drafts on queue refresh", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-02",
        queueSegments: [
          { id: "seg-01", index: 1, key: "first", sourceText: "First" },
          { id: "seg-02", index: 2, key: "second", sourceText: "Second" },
          { id: "seg-03", index: 3, key: "third", sourceText: "Third" },
        ],
      }),
    );
    store.setTargetText("seg-03", "Unsaved third");
    store.toggleSegmentChecked("seg-02", true);

    store.hydrateFromServerSnapshot(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        queueSegments: [{ id: "seg-01", index: 1, key: "first", sourceText: "First" }],
      }),
    );

    expect(store.queue.segments.map((segment) => segment.id)).toEqual(["seg-01", "seg-03"]);
    expect(store.getSegmentView("seg-02")).toBeUndefined();
    expect(store.getSegmentView("seg-03")?.targetText).toBe("Unsaved third");
    expect(store.queue.selectedSegmentId).toBe("seg-01");
    expect([...store.queue.checkedSegmentIds]).toEqual([]);
  });

  it("removes clean queue segments that no longer belong after a local status change", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-02",
        segments: [
          {
            id: "seg-01",
            index: 1,
            key: "first",
            sourceText: "First",
            targetText: "Premier",
            sourceLocale: "en-US",
            targetLocale: "fr",
            status: "needs_review",
          },
          {
            id: "seg-02",
            index: 2,
            key: "second",
            sourceText: "Second",
            targetText: "Deuxième",
            sourceLocale: "en-US",
            targetLocale: "fr",
            status: "needs_review",
          },
        ],
      }),
    );

    store.markSegmentSaved("seg-02", "Deuxième", "reviewed");
    expect(store.removeQueueSegmentIfClean("seg-02")).toBe(true);
    expect(store.queue.segments.map((segment) => segment.id)).toEqual(["seg-01"]);
    expect(store.getSegmentView("seg-02")).toBeUndefined();
  });

  it("keeps dirty drafts when asking to remove a filtered-out queue segment", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-02",
        segments: [
          {
            id: "seg-01",
            index: 1,
            key: "first",
            sourceText: "First",
            targetText: "Premier",
            sourceLocale: "en-US",
            targetLocale: "fr",
            status: "needs_review",
          },
          {
            id: "seg-02",
            index: 2,
            key: "second",
            sourceText: "Second",
            targetText: "Deuxième",
            sourceLocale: "en-US",
            targetLocale: "fr",
            status: "needs_review",
          },
        ],
      }),
    );

    store.setTargetText("seg-02", "Unsaved");
    expect(store.removeQueueSegmentIfClean("seg-02")).toBe(false);
    expect(store.getSegmentView("seg-02")?.targetText).toBe("Unsaved");
  });

  it("keeps the selected dirty segment visible when a queue refresh filters it out", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-02",
        queueSegments: [
          { id: "seg-01", index: 1, key: "first", sourceText: "First" },
          { id: "seg-02", index: 2, key: "second", sourceText: "Second" },
        ],
      }),
    );
    store.setTargetText("seg-02", "Unsaved second");

    store.hydrateFromServerSnapshot(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        queueSegments: [{ id: "seg-01", index: 1, key: "first", sourceText: "First" }],
      }),
    );

    expect(store.queue.selectedSegmentId).toBe("seg-02");
    expect(store.queue.segments.map((segment) => segment.id)).toEqual(["seg-01", "seg-02"]);
    expect(store.getSegmentView("seg-02")?.targetText).toBe("Unsaved second");
  });

  it("keeps on-demand QA checks for earlier rows when the next page arrives", () => {
    const pageOne = createContentEditorWorkspaceState({
      selectedSegmentId: "seg-01",
      queueSegments: [
        { id: "seg-01", index: 1, key: "first", sourceText: "First" },
        { id: "seg-02", index: 2, key: "second", sourceText: "Second" },
      ],
      segmentFormatChecks: {},
    });
    const store = createCatWorkspace(pageOne);
    const qaCheck = {
      id: "qa-placeholder",
      label: "Placeholders",
      status: "pass" as const,
      message: "Placeholders match.",
    };
    store.setFormatChecks("seg-02", [qaCheck], false);

    store.hydrateFromServerSnapshot(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        queueSegments: [
          { id: "seg-01", index: 1, key: "first", sourceText: "First" },
          { id: "seg-02", index: 2, key: "second", sourceText: "Second" },
          { id: "seg-03", index: 3, key: "third", sourceText: "Third" },
        ],
        segmentFormatChecks: {},
      }),
    );

    expect(store.intelligenceState.segmentFormatChecks["seg-02"]).toEqual([qaCheck]);
    expect(store.intelligenceState.segmentFormatChecks["seg-03"]).toBeUndefined();
  });

  it("uses the new selected segment checks when a refresh removes the previous selection", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-02",
        queueSegments: [
          { id: "seg-01", index: 1, key: "first", sourceText: "First" },
          { id: "seg-02", index: 2, key: "second", sourceText: "Second" },
        ],
        formatChecks: [
          {
            id: "old-selected-check",
            label: "Old selected check",
            status: "warn",
            message: "This belongs to the removed segment.",
          },
        ],
      }),
    );

    store.hydrateFromServerSnapshot(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        queueSegments: [{ id: "seg-01", index: 1, key: "first", sourceText: "First" }],
        formatChecks: [
          {
            id: "new-selected-check",
            label: "New selected check",
            status: "pass",
            message: "This belongs to the remaining segment.",
          },
        ],
      }),
    );

    expect(store.queue.selectedSegmentId).toBe("seg-01");
    expect(store.intelligenceState.formatChecks.map((check) => check.id)).toEqual([
      "new-selected-check",
    ]);
  });

  it("keeps lazy-loaded targets when queue snapshots omit target text", () => {
    const initialState = createContentEditorWorkspaceState({
      selectedSegmentId: "seg-01",
      segments: [
        {
          id: "seg-01",
          index: 1,
          key: "hero.title",
          sourceText: "Hello",
          targetText: "",
          sourceLocale: "en",
          targetLocale: "ca",
          status: "pending",
        },
      ],
    });
    const store = createCatWorkspace(initialState);

    store.applySegmentTarget("seg-01", {
      text: "Hola",
      externalTranslationId: "translation-1",
      isApproved: true,
    });

    store.hydrateFromServerSnapshot(initialState);

    expect(store.getSegmentView("seg-01")).toMatchObject({
      targetText: "Hola",
    });
    expect([...store.segments.dirtySegmentIds]).toEqual([]);
  });

  it("does not overwrite unsaved target edits when lazy target sync refetches", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        queueSegments: [{ id: "seg-01", index: 1, key: "hero.title", sourceText: "Hello" }],
      }),
    );

    store.applySegmentTarget("seg-01", {
      text: "Bonjour",
      externalTranslationId: "translation-1",
      isApproved: false,
    });
    store.setTargetText("seg-01", "Bonjour modifié");

    store.applySegmentTarget("seg-01", {
      text: "Bonjour",
      externalTranslationId: "translation-1",
      isApproved: true,
    });

    expect(store.getSegmentView("seg-01")).toMatchObject({
      targetText: "Bonjour modifié",
      status: "reviewed",
    });
    expect(store.segments.dirtySegmentIds.has("seg-01")).toBe(true);
  });

  it("does not notify observers when applying an identical lazy target again", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        queueSegments: [{ id: "seg-01", index: 1, key: "hero.title", sourceText: "Hello" }],
      }),
    );

    store.applySegmentTarget("seg-01", {
      text: "Bonjour",
      externalTranslationId: "translation-1",
      isApproved: false,
    });

    const metaBefore = store.queue.segmentMeta.get("seg-01");
    let notifications = 0;
    const dispose = autorun(() => {
      const targetText = store.getSegmentView("seg-01")?.targetText;
      const segment = store.queue.segmentMeta.get("seg-01");
      notifications += 1;
      return [targetText, segment];
    });

    notifications = 0;
    store.applySegmentTarget("seg-01", {
      text: "Bonjour",
      externalTranslationId: "translation-1",
      isApproved: false,
    });

    expect(notifications).toBe(0);
    expect(store.queue.segmentMeta.get("seg-01")).toBe(metaBefore);
    dispose();
  });

  it("keeps dirty draft text when lazy target sync returns an empty server target", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        queueSegments: [{ id: "seg-01", index: 1, key: "hero.title", sourceText: "Hello" }],
      }),
    );

    store.applySegmentTarget("seg-01", {
      text: "",
      externalTranslationId: null,
      isApproved: false,
    });
    store.setTargetText("seg-01", "Bonjour modifié");

    store.applySegmentTarget("seg-01", {
      text: "",
      externalTranslationId: null,
      isApproved: false,
    });

    expect(store.getSegmentView("seg-01")).toMatchObject({
      targetText: "Bonjour modifié",
    });
    expect(store.segments.dirtySegmentIds.has("seg-01")).toBe(true);
  });

  it("keeps dirty user edits when a later server refetch arrives", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        queueSegments: [{ id: "seg-01", index: 1, key: "hero.title", sourceText: "Hello" }],
        segments: [],
      }),
    );

    store.applySegmentTarget("seg-01", {
      text: "",
      externalTranslationId: null,
      isApproved: false,
    });
    store.setTargetText("seg-01", "Bonjour modifié");

    store.applySegmentTarget("seg-01", {
      text: "Bonjour",
      externalTranslationId: "translation-1",
      isApproved: true,
    });

    expect(store.getSegmentView("seg-01")).toMatchObject({
      targetText: "Bonjour modifié",
      status: "reviewed",
    });
    expect(store.segments.dirtySegmentIds.has("seg-01")).toBe(true);
  });

  it("shows the server's text when unsaved text is dropped in an editor without a lazy source", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        queueSegments: [{ id: "seg-01", index: 1, key: "hero.title", sourceText: "Hello" }],
        segments: [],
      }),
    );
    const applyText = (text: string) =>
      store.applySegmentTarget("seg-01", { text, externalTranslationId: null, isApproved: false });

    applyText("Bonjour");
    store.setTargetText("seg-01", "Coucou");
    applyText("Salut");
    expect(store.getSegmentView("seg-01")).toMatchObject({ targetText: "Coucou" });

    store.discardDraft("seg-01");
    expect(store.getSegmentView("seg-01")).toMatchObject({ targetText: "Salut" });
    expect(store.segments.dirtySegmentIds.has("seg-01")).toBe(false);
  });

  it("does not overwrite a clean saved draft when a stale lazy target fetch completes afterward", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        queueSegments: [{ id: "seg-01", index: 1, key: "hero.title", sourceText: "Hello" }],
      }),
    );

    store.applySegmentTarget("seg-01", {
      text: "Bonjour",
      externalTranslationId: "translation-1",
      isApproved: false,
    });
    store.setTargetText("seg-01", "Bonjour modifié");
    store.markSegmentSaved("seg-01", "Bonjour modifié", "reviewed");

    store.applySegmentTarget("seg-01", {
      text: "Bonjour",
      externalTranslationId: "translation-1",
      isApproved: false,
    });

    expect(store.getSegmentView("seg-01")).toMatchObject({
      targetText: "Bonjour modifié",
      status: "reviewed",
    });
    expect(store.segments.dirtySegmentIds.has("seg-01")).toBe(false);
  });

  it("clears the local commit guard after a matching lazy target refetch", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        queueSegments: [{ id: "seg-01", index: 1, key: "hero.title", sourceText: "Hello" }],
      }),
    );

    store.applySegmentTarget("seg-01", {
      text: "Bonjour",
      externalTranslationId: "translation-1",
      isApproved: false,
    });
    store.markSegmentSaved("seg-01", "Bonjour modifié", "reviewed");

    store.applySegmentTarget("seg-01", {
      text: "Bonjour modifié",
      externalTranslationId: "translation-2",
      isApproved: true,
    });

    expect(store.getSegmentView("seg-01")).toMatchObject({
      targetText: "Bonjour modifié",
      status: "reviewed",
    });

    store.applySegmentTarget("seg-01", {
      text: "Bonjour",
      externalTranslationId: "translation-1",
      isApproved: false,
    });

    expect(store.getSegmentView("seg-01")).toMatchObject({
      targetText: "Bonjour",
      status: "needs_review",
    });
  });

  it("clears the local commit guard when the server returns normalized saved text", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        queueSegments: [{ id: "seg-01", index: 1, key: "hero.title", sourceText: "Hello" }],
      }),
    );

    store.applySegmentTarget("seg-01", {
      text: "Bonjour",
      externalTranslationId: "translation-1",
      isApproved: false,
    });
    store.setTargetText("seg-01", "Bonjour modifié ");
    store.markSegmentSaved("seg-01", "Bonjour modifié ", "reviewed");

    // Stale pre-save fetch must still be ignored.
    store.applySegmentTarget("seg-01", {
      text: "Bonjour",
      externalTranslationId: "translation-1",
      isApproved: false,
    });
    expect(store.getSegmentView("seg-01")).toMatchObject({
      targetText: "Bonjour modifié ",
      status: "reviewed",
    });

    // Server-normalized confirmation (trailing space stripped) must clear the guard
    // and update the draft — otherwise later syncs would be discarded forever.
    store.applySegmentTarget("seg-01", {
      text: "Bonjour modifié",
      externalTranslationId: "translation-2",
      isApproved: true,
    });
    expect(store.getSegmentView("seg-01")).toMatchObject({
      targetText: "Bonjour modifié",
      status: "reviewed",
    });

    store.applySegmentTarget("seg-01", {
      text: "Bonjour",
      externalTranslationId: "translation-3",
      isApproved: false,
    });
    expect(store.getSegmentView("seg-01")).toMatchObject({
      targetText: "Bonjour",
      status: "needs_review",
    });
  });

  it("keeps lazy-loaded comments when queue snapshots omit comment bodies", () => {
    const queueState = createContentEditorWorkspaceState({
      selectedSegmentId: "seg-01",
      segments: [
        {
          id: "seg-01",
          index: 1,
          key: "hero.title",
          sourceText: "Hello",
          targetText: "",
          sourceLocale: "en",
          targetLocale: "fr",
          status: "pending",
        },
      ],
    });
    const store = createCatWorkspace(queueState);
    store.applySegmentComments("seg-01", [
      {
        externalCommentId: "comment-1",
        type: "comment",
        status: null,
        text: "Keep this concise.",
        createdAt: "2026-07-04T00:00:00.000Z",
        locale: "fr",
        author: null,
      },
    ]);
    store.hydrateFromServerSnapshot(queueState);
    expect(store.getSegmentView("seg-01")?.comments).toEqual([
      {
        id: "comment-1",
        type: "comment",
        status: null,
        text: "Keep this concise.",
        createdAt: "2026-07-04T00:00:00.000Z",
        locale: "fr",
        author: null,
      },
    ]);
    expect(store.segments.comments.has("seg-01")).toBe(true);
  });

  it("preserves skipped status for empty target segments on initial hydration", () => {
    const initialState = createContentEditorWorkspaceState({
      selectedSegmentId: "seg-01",
      segments: [
        {
          id: "seg-01",
          index: 1,
          key: "empty",
          sourceText: "Empty segment",
          targetText: "",
          sourceLocale: "en",
          targetLocale: "fr",
          status: "skipped",
        },
        {
          id: "seg-02",
          index: 2,
          key: "pending",
          sourceText: "Pending segment",
          targetText: "",
          sourceLocale: "en",
          targetLocale: "fr",
          status: "pending",
        },
      ],
    });
    const store = createCatWorkspace(initialState);

    expect(store.matchesQueueFilter("seg-01", "skipped")).toBe(true);
    expect(store.matchesQueueFilter("seg-02", "skipped")).toBe(false);
    expect(queuePanel(store, "skipped", false)).toEqual([
      expect.objectContaining({ id: "seg-01", status: "skipped" }),
    ]);
  });

  it("creates a draft when skipping an unedited pending segment", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        segments: [],
        queueSegments: [
          { id: "seg-01", index: 1, key: "hero.title", sourceText: "Hello" },
          { id: "seg-02", index: 2, key: "footer.title", sourceText: "Footer" },
        ],
      }),
    );

    store.setSegmentStatus("seg-01", "skipped");

    expect(store.segments.drafts.get("seg-01")).toMatchObject({
      targetText: "",
      status: "skipped",
    });
    expect(store.matchesQueueFilter("seg-01", "skipped")).toBe(true);
    expect(queuePanel(store, "skipped", false)).toEqual([
      expect.objectContaining({ id: "seg-01", status: "skipped" }),
    ]);
  });

  it("preserves session-local skipped status across queue hydration and target sync", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-02",
        segments: [
          {
            id: "seg-01",
            index: 1,
            key: "first",
            sourceText: "First",
            targetText: "Premier",
            sourceLocale: "en-US",
            targetLocale: "fr",
            status: "needs_review",
          },
          {
            id: "seg-02",
            index: 2,
            key: "second",
            sourceText: "Second",
            targetText: "Deuxième",
            sourceLocale: "en-US",
            targetLocale: "fr",
            status: "needs_review",
          },
        ],
      }),
    );

    store.setSegmentStatus("seg-02", "skipped");
    store.rememberLocalStatusOverride("seg-02", "skipped");

    store.hydrateFromServerSnapshot(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        queueSegments: [
          { id: "seg-01", index: 1, key: "first", sourceText: "First" },
          { id: "seg-02", index: 2, key: "second", sourceText: "Second" },
        ],
      }),
    );
    store.applySegmentTarget("seg-02", {
      text: "Deuxième",
      externalTranslationId: "translation-2",
      isApproved: false,
    });

    expect(store.getSegmentView("seg-02")?.status).toBe("skipped");
    expect(filteredQueue(store, "needs_review", true).map((segment) => segment.id)).toEqual([
      "seg-01",
    ]);
    expect(filteredQueue(store, "skipped", false).map((segment) => segment.id)).toEqual(["seg-02"]);
  });

  it("filters the queue to unsaved drafts from local dirty state", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        segments: [
          {
            id: "seg-01",
            index: 1,
            key: "first",
            sourceText: "First",
            targetText: "Premier",
            sourceLocale: "en-US",
            targetLocale: "fr",
            status: "needs_review",
          },
          {
            id: "seg-02",
            index: 2,
            key: "second",
            sourceText: "Second",
            targetText: "",
            sourceLocale: "en-US",
            targetLocale: "fr",
            status: "pending",
          },
        ],
      }),
    );

    store.setTargetText("seg-02", "Deuxième");

    expect(filteredQueue(store, "unsaved", false).map((segment) => segment.id)).toEqual(["seg-02"]);
  });

  it("puts skipped segments last for untranslated-first sort", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        segments: [
          {
            id: "seg-01",
            index: 1,
            key: "first",
            sourceText: "First",
            targetText: "",
            sourceLocale: "en-US",
            targetLocale: "fr",
            status: "pending",
          },
          {
            id: "seg-02",
            index: 2,
            key: "second",
            sourceText: "Second",
            targetText: "",
            sourceLocale: "en-US",
            targetLocale: "fr",
            status: "pending",
          },
        ],
      }),
    );

    store.setQueueSort("untranslated_first");
    store.setSegmentStatus("seg-01", "skipped");

    expect(filteredQueue(store, "all", false).map((segment) => segment.id)).toEqual([
      "seg-02",
      "seg-01",
    ]);
  });

  it("returns composed target text for side-by-side queue rows", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        segments: [
          {
            id: "seg-01",
            index: 1,
            key: "hero.title",
            sourceText: "Hello",
            targetText: "Saved translation",
            sourceLocale: "en-US",
            targetLocale: "fr",
            status: "reviewed",
          },
          {
            id: "seg-02",
            index: 2,
            key: "footer.title",
            sourceText: "Footer",
            targetText: "",
            sourceLocale: "en-US",
            targetLocale: "fr",
            status: "pending",
          },
        ],
      }),
    );

    store.setTargetText("seg-02", "Unsaved draft");

    expect(queuePanel(store, "all", false)).toEqual([
      expect.objectContaining({
        id: "seg-01",
        targetText: "Saved translation",
        status: "reviewed",
      }),
      expect.objectContaining({
        id: "seg-02",
        targetText: "Unsaved draft",
        status: "pending",
      }),
    ]);
  });

  it("stores file locale context separately from queue segment metadata", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        fileContext: {
          sourcePath: "locales/en.json",
          filename: "en.json",
          sourceLocale: "en-GB",
          targetLocale: "fr-CA",
          providerKind: "crowdin",
          canEditTranslations: true,
          canAddComments: true,
        },
        segments: [
          {
            id: "seg-01",
            index: 1,
            key: "hero.title",
            sourceText: "Hello",
            targetText: "",
            sourceLocale: "en-GB",
            targetLocale: "fr-CA",
            status: "pending",
          },
        ],
      }),
    );

    expect(store.fileContext).toMatchObject({
      sourceLocale: "en-GB",
      targetLocale: "fr-CA",
      sourcePath: "locales/en.json",
    });
    expect(store.queue.segments[0]).toEqual({
      id: "seg-01",
      index: 1,
      key: "hero.title",
      sourceText: "Hello",
    });
    expect(store.getSegmentView("seg-01")).toMatchObject({
      sourceLocale: "en-GB",
      targetLocale: "fr-CA",
    });
  });

  it("tracks dirty segment ids from draft baselines", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        segments: [
          {
            id: "seg-1",
            index: 1,
            key: "hello",
            sourceText: "Hello",
            targetText: "Saved",
            sourceLocale: "en",
            targetLocale: "vi",
            status: "pending",
          },
        ],
      }),
    );

    store.setTargetText("seg-1", "Unsaved edit");
    expect([...store.segments.dirtySegmentIds]).toEqual(["seg-1"]);

    store.markSegmentSaved("seg-1", "Unsaved edit");
    expect([...store.segments.dirtySegmentIds]).toEqual([]);
  });
});

describe("addSaveFailureFormatCheck", () => {
  it("adds the save failure to file-level and selected segment format checks", () => {
    const state = createContentEditorWorkspaceState({
      formatChecks: [
        {
          id: "save-failed-old",
          label: "Save failed",
          status: "fail",
          message: "Previous failure.",
          category: "qa",
        },
        {
          id: "file-check",
          label: "File check",
          status: "warn",
          message: "Visible through the file-level fallback.",
        },
      ],
      segmentFormatChecks: {
        "seg-02": [
          {
            id: "segment-check",
            label: "Segment check",
            status: "warn",
            message: "Visible for the selected segment.",
          },
        ],
      },
    });

    const next = addSaveFailureFormatCheck(
      state,
      "seg-02",
      "Provider rejected the update.",
      "Save failed",
    );

    expect(next.formatChecks).toMatchObject([
      {
        id: "save-failed-seg-02",
        message: "Provider rejected the update.",
      },
      {
        id: "file-check",
      },
    ]);
    expect(next.segmentFormatChecks?.["seg-02"]).toMatchObject([
      {
        id: "save-failed-seg-02",
        message: "Provider rejected the update.",
      },
      {
        id: "segment-check",
      },
    ]);
  });
});

describe("getAiSuggestionForSegment", () => {
  it("prefers segment-level AI suggestions over the file-level fallback", () => {
    const state = createContentEditorWorkspaceState({
      intelligence: {
        ...createContentEditorWorkspaceState().intelligence,
        aiSuggestion: "Use the file-level suggestion.",
      },
      segmentIntelligence: {
        "seg-02": {
          ...createContentEditorWorkspaceState().intelligence,
          aiSuggestion: "Use the segment-level suggestion.",
        },
      },
    });

    expect(getAiSuggestionForSegment(state, "seg-02")).toBe("Use the segment-level suggestion.");
  });
});

describe("resolveSegmentIntelligenceForDisplay", () => {
  it("falls back to file-level AI fields when hydrated segment intelligence omits them", () => {
    const state = createContentEditorWorkspaceState({
      intelligence: {
        ...createContentEditorWorkspaceState().intelligence,
        aiSuggestion: "Use the file-level suggestion.",
        aiReasoning: "File-level reasoning.",
      },
      segmentIntelligence: {
        "seg-02": {
          glossaryTerms: [],
          productMeaning: "Card description",
          maxLength: 80,
        },
      },
    });

    expect(resolveSegmentIntelligenceForDisplay(state, "seg-02")).toEqual(
      expect.objectContaining({
        productMeaning: "Card description",
        maxLength: 80,
        aiSuggestion: "Use the file-level suggestion.",
        aiReasoning: "File-level reasoning.",
      }),
    );
  });

  it("does not explain a segment's own suggestion with the file's reason", () => {
    const { intelligence } = createContentEditorWorkspaceState();
    const state = createContentEditorWorkspaceState({
      intelligence: { ...intelligence, aiReasoning: "File-level reasoning." },
      segmentIntelligence: {
        "seg-02": { glossaryTerms: [], aiSuggestion: "From Lara, which gives no reason." },
      },
    });

    expect(resolveSegmentIntelligenceForDisplay(state, "seg-02").aiReasoning).toBeUndefined();
  });
});

describe("ContentEditorWorkspaceOrchestrator ui state", () => {
  it("keeps intelligence on the selected segment instead of hover", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        segments: [
          {
            id: "seg-01",
            index: 1,
            key: "first",
            sourceText: "First",
            targetText: "First target",
            sourceLocale: "en-US",
            targetLocale: "vi",
            status: "pending",
          },
          {
            id: "seg-02",
            index: 2,
            key: "second",
            sourceText: "Second",
            targetText: "Second target",
            sourceLocale: "en-US",
            targetLocale: "vi",
            status: "pending",
          },
        ],
      }),
    );

    expect(store.queue.selectedSegmentId).toBe("seg-01");
    expect(store.intelligenceSegmentView?.key).toBe("first");

    store.setSelectedSegmentId("seg-02");

    expect(store.queue.selectedSegmentId).toBe("seg-02");
    expect(store.queue.selectedSegmentId).toBe("seg-02");
    expect(store.intelligenceSegmentView?.key).toBe("second");
  });

  it("tracks loading segment ids from the selected target", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({ selectedSegmentId: "seg-01" }),
    );

    store.setSegmentTargetLoading(true);

    expect([...store.loadingSegmentIds]).toEqual(["seg-01"]);
  });

  it("treats unhydrated side-by-side load-range rows as loading", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        queueSegments: [
          { id: "seg-01", index: 1, key: "first", sourceText: "First" },
          { id: "seg-02", index: 2, key: "second", sourceText: "Second" },
          { id: "seg-03", index: 3, key: "third", sourceText: "Third" },
        ],
        segments: [],
      }),
    );

    store.layout.openFamily("strings");
    store.ui.setSideBySideViewport({
      visibleSegmentIds: ["seg-01", "seg-02"],
      loadSegmentIds: ["seg-01", "seg-02", "seg-03"],
    });

    expect([...store.loadingSegmentIds].toSorted()).toEqual(["seg-01", "seg-02", "seg-03"]);

    store.applySegmentTarget("seg-02", {
      text: "Second target",
      externalTranslationId: "translation-2",
      isApproved: false,
    });

    expect([...store.loadingSegmentIds].toSorted()).toEqual(["seg-01", "seg-03"]);
  });

  it("includes queue target loading segment ids in side-by-side loading state", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        queueSegments: [
          { id: "seg-01", index: 1, key: "first", sourceText: "First" },
          { id: "seg-02", index: 2, key: "second", sourceText: "Second" },
          { id: "seg-03", index: 3, key: "third", sourceText: "Third" },
        ],
        segments: [],
      }),
    );

    store.setQueueTargetLoadingSegmentIds(["seg-02", "seg-03"]);

    expect([...store.loadingSegmentIds].toSorted()).toEqual(["seg-02", "seg-03"]);

    store.setSegmentTargetLoading(true);

    expect([...store.loadingSegmentIds].toSorted()).toEqual(["seg-01", "seg-02", "seg-03"]);

    store.setQueueTargetLoadingSegmentIds([]);

    expect([...store.loadingSegmentIds]).toEqual(["seg-01"]);
  });

  it("drops queue loading ids once draft target text is present", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        queueSegments: [
          { id: "seg-01", index: 1, key: "first", sourceText: "First" },
          { id: "seg-02", index: 2, key: "second", sourceText: "Second" },
          { id: "seg-03", index: 3, key: "third", sourceText: "Third" },
        ],
        segments: [],
      }),
    );

    store.setQueueTargetLoadingSegmentIds(["seg-02", "seg-03"]);
    store.setTargetText("seg-02", "Typed while fetching");

    expect([...store.loadingSegmentIds]).toEqual(["seg-03"]);
  });

  it("stops treating failed viewport target loads as loading", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        queueSegments: [
          { id: "seg-01", index: 1, key: "first", sourceText: "First" },
          { id: "seg-02", index: 2, key: "second", sourceText: "Second" },
          { id: "seg-03", index: 3, key: "third", sourceText: "Third" },
        ],
        segments: [],
      }),
    );

    store.layout.openFamily("strings");
    store.ui.setSideBySideViewport({
      visibleSegmentIds: ["seg-01", "seg-02"],
      loadSegmentIds: ["seg-01", "seg-02", "seg-03"],
    });

    expect([...store.loadingSegmentIds].toSorted()).toEqual(["seg-01", "seg-02", "seg-03"]);

    store.markSegmentTargetLoadFailed("seg-01");
    store.markSegmentTargetLoadFailed("seg-02");

    expect([...store.loadingSegmentIds]).toEqual(["seg-03"]);
    expect(store.hasFailedTarget("seg-01")).toBe(true);
    expect(store.hasHydratedTarget("seg-01")).toBe(false);
  });

  it("returns a failed viewport row to loading when its target fetch retries", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        queueSegments: [
          { id: "seg-01", index: 1, key: "first", sourceText: "First" },
          { id: "seg-02", index: 2, key: "second", sourceText: "Second" },
        ],
        segments: [],
      }),
    );

    store.layout.openFamily("strings");
    store.ui.setSideBySideViewport({
      visibleSegmentIds: ["seg-01", "seg-02"],
      loadSegmentIds: ["seg-01", "seg-02"],
    });
    store.markSegmentTargetLoadFailed("seg-02");

    expect([...store.loadingSegmentIds]).toEqual(["seg-01"]);

    store.setQueueTargetLoadingSegmentIds(["seg-02"]);

    expect([...store.loadingSegmentIds].toSorted()).toEqual(["seg-01", "seg-02"]);
    expect(store.hasFailedTarget("seg-02")).toBe(false);
  });

  it("clears a failed target load after the payload hydrates", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        queueSegments: [
          { id: "seg-01", index: 1, key: "first", sourceText: "First" },
          { id: "seg-02", index: 2, key: "second", sourceText: "Second" },
        ],
        segments: [],
      }),
    );

    store.layout.openFamily("strings");
    store.ui.setSideBySideViewport({
      visibleSegmentIds: ["seg-01", "seg-02"],
      loadSegmentIds: ["seg-01", "seg-02"],
    });
    store.markSegmentTargetLoadFailed("seg-02");

    store.applySegmentTarget("seg-02", {
      text: "Second target",
      externalTranslationId: "translation-2",
      isApproved: false,
    });

    expect(store.hasFailedTarget("seg-02")).toBe(false);
    expect(store.hasHydratedTarget("seg-02")).toBe(true);
    expect([...store.loadingSegmentIds]).toEqual(["seg-01"]);
  });
});

describe("ContentEditorWorkspaceOrchestrator queue snapshot ingest", () => {
  it("treats a missing snapshot as already ingested", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        queueSegments: [{ id: "seg-01", index: 1, key: "first", sourceText: "First" }],
      }),
    );

    expect(store.hasIngestedQueueSnapshot(null)).toBe(true);
  });

  it("reports a different queue as not ingested until hydrate runs", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        queueSegments: [
          { id: "seg-01", index: 1, key: "first", sourceText: "First" },
          { id: "seg-02", index: 2, key: "second", sourceText: "Second" },
        ],
      }),
    );
    const nextSnapshot = createContentEditorWorkspaceState({
      selectedSegmentId: "seg-01",
      queueSegments: [{ id: "seg-01", index: 1, key: "first", sourceText: "First" }],
    });

    expect(store.hasIngestedQueueSnapshot(nextSnapshot)).toBe(false);

    store.ingestQueue(nextSnapshot);

    expect(store.hasIngestedQueueSnapshot(nextSnapshot)).toBe(true);
  });

  it("treats a new object with the same queue ids as already ingested", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        queueSegments: [{ id: "seg-01", index: 1, key: "first", sourceText: "First" }],
      }),
    );
    const sameIds = createContentEditorWorkspaceState({
      selectedSegmentId: "seg-01",
      queueSegments: [{ id: "seg-01", index: 1, key: "first", sourceText: "First" }],
    });

    expect(store.hasIngestedQueueSnapshot(sameIds)).toBe(true);
  });
});

describe("ContentEditorWorkspaceOrchestrator file scope", () => {
  it("opens File view for a document, but keeps the strings list in All Files", () => {
    const state = createContentEditorWorkspaceState();
    const layoutFamilyOf = (sourcePath: string) => {
      const store = createCatWorkspace({
        ...state,
        fileContext: { ...state.fileContext, sourcePath, providerKind: null },
      });
      store.viewInputs.inputs = {
        shell: { fileContext: store.fileContext },
        selectedSegment: { sourcePath: "docs/intro.md" },
      } as unknown as typeof store.viewInputs.inputs;
      return store.layoutFamily;
    };

    expect(layoutFamilyOf("docs/intro.md")).toBe("visual");
    expect(layoutFamilyOf("*")).toBe("strings");
  });

  const generatedSegment = (store: ReturnType<typeof createCatWorkspace>) =>
    store.getSegmentView("seg-02")!;

  it("aborts in-flight image generation when the workspace is disposed", () => {
    const store = createCatWorkspace(createContentEditorWorkspaceState());
    let generationSignal!: AbortSignal;
    void store.imageGenerationController.generate(
      generatedSegment(store),
      "vi",
      (_, __, options) => {
        generationSignal = options!.signal!;
        return new Promise<void>(() => {});
      },
    );

    store.dispose();

    expect(generationSignal.aborted).toBe(true);
    expect(store.imageGenerations.runningCount).toBe(0);
  });

  it("aborts in-flight image generation when unsaved changes are discarded to leave", () => {
    const store = createCatWorkspace(createContentEditorWorkspaceState());
    let generationSignal!: AbortSignal;
    void store.imageGenerationController.generate(
      generatedSegment(store),
      "vi",
      (_, __, options) => {
        generationSignal = options!.signal!;
        return new Promise<void>(() => {});
      },
    );

    store.confirmUnsavedNavigation();

    expect(generationSignal.aborted).toBe(true);
    expect(store.imageGenerations.runningCount).toBe(0);
  });

  it("clears queue data and marks the translation view loading without dropping page chrome", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" }),
    );
    store.page.applyChrome({
      files: [],
      selectedSourcePath: "app/dashboard/index.tsx",
      allFiles: false,
      canUseAllFiles: false,
      targetLocale: "vi",
      targetLocales: ["vi"],
      repositoryFullNames: [],
      selectedRepositoryFullName: null,
      activitySourcePath: "app/dashboard/index.tsx",
      organizationSlug: "acme",
      projectId: "proj_1",
      showFileSidebar: true,
    });

    expect(store.queue.segments.length).toBeGreaterThan(0);
    let generationSignal!: AbortSignal;
    void store.imageGenerationController.generate(
      generatedSegment(store),
      "vi",
      (_, __, options) => {
        generationSignal = options!.signal!;
        return new Promise<void>(() => {});
      },
    );
    expect(store.imageGenerations.runningCount).toBe(1);
    expect(generationSignal.aborted).toBe(false);

    store.prepareFileScopeChange({
      sourcePath: "locales/messages.po",
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
    });

    expect(store.queue.segments).toEqual([]);
    expect(store.queue.selectedSegmentId).toBe("");
    expect(generationSignal.aborted).toBe(true);
    expect(store.imageGenerations.runningCount).toBe(0);
    expect(store.ui.translationViewLoading).toBe(true);
    expect(store.isFileScopeCurrent(0)).toBe(false);
    expect(store.isFileScopeCurrent(store.fileScopeGeneration)).toBe(true);
    expect(store.page.selectedSourcePath).toBe("locales/messages.po");
    expect(store.page.targetLocale).toBe("fr-FR");
    expect(store.page.showFileSidebar).toBe(true);
    expect(store.page.organizationSlug).toBe("acme");

    const nextSnapshot = createContentEditorWorkspaceState({
      selectedSegmentId: "seg-01",
      segments: [
        {
          id: "seg-01",
          index: 1,
          key: "hello",
          sourceText: "Hello",
          targetText: "Bonjour",
          sourceLocale: "en-US",
          targetLocale: "fr-FR",
          status: "pending",
        },
      ],
      queueSegments: [{ id: "seg-01", index: 1, key: "hello", sourceText: "Hello" }],
    });
    store.ingestQueue(nextSnapshot);

    expect(store.ui.translationViewLoading).toBe(false);
    expect(store.queue.segments.map((segment) => segment.id)).toEqual(["seg-01"]);
    expect(store.page.showFileSidebar).toBe(true);
  });

  it("resets only when the file scope key changes after the first one", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" }),
    );
    const nextFile = {
      sourcePath: "locales/next.json",
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
    };

    store.syncFileScope("first", nextFile);
    store.syncFileScope("first", nextFile);
    expect(store.queue.selectedSegmentId).toBe("seg-02");

    store.syncFileScope("second", nextFile);
    expect(store.fileScopeKey).toBe("second");
    expect(store.queue.selectedSegmentId).toBe("");
    expect(store.queue.segments).toEqual([]);
  });

  it("shows the next file's rows when a native queue window was set for the previous file", () => {
    const previousFile = createContentEditorWorkspaceState({
      selectedSegmentId: "seg-01",
      queueSegments: [{ id: "seg-01", index: 1, key: "first", sourceText: "First" }],
      segments: undefined,
    });
    const store = createCatWorkspace(previousFile);
    store.attachServerTargetSource({ get: () => undefined, subscribe: () => () => undefined });
    // A second snapshot of the same file records the queue window.
    store.ingestQueue({ ...previousFile });
    expect(queuePanel(store, "all", true).map((segment) => segment.id)).toEqual(["seg-01"]);

    store.prepareFileScopeChange({
      sourcePath: "locales/next.json",
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
    });
    store.ingestQueue(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-09",
        queueSegments: [{ id: "seg-09", index: 1, key: "other", sourceText: "Other" }],
        segments: undefined,
      }),
    );

    expect(queuePanel(store, "all", true).map((segment) => segment.id)).toEqual(["seg-09"]);
  });

  it("shows the server's newer text after a failed save whose edit was undone", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        selectedSegmentId: "seg-01",
        queueSegments: [{ id: "seg-01", index: 1, key: "first", sourceText: "First" }],
        segments: undefined,
      }),
    );
    const target = (text: string, version: number) => ({
      text,
      version,
      externalTranslationId: "t-1",
      isApproved: false,
    });
    let current = target("Premier", 1);
    let changed: (segmentId: string, next: typeof current) => void = () => {};
    store.attachServerTargetSource({
      get: () => current,
      subscribe: (listener) => {
        changed = listener;
        return () => {};
      },
    });

    store.setTargetText("seg-01", "Mine");
    store.beginWrite("seg-01", "draft");
    store.addSaveFailureCheck("seg-01", "Not saved", "Save failed");
    store.endWrite("seg-01");
    expect(store.targetState("seg-01")?.targetText).toBe("Mine");
    store.setTargetText("seg-01", "Premier");
    current = target("Theirs", 2);
    changed("seg-01", current);

    expect(store.targetState("seg-01")?.targetText).toBe("Theirs");
    // The person still sees that their save failed.
    expect(store.intelligenceState.segmentFormatChecks["seg-01"]?.[0]?.id).toBe(
      "save-failed-seg-01",
    );
  });

  it("unticks the open row when a search leaves it out of the list", () => {
    const row = (id: string, index: number) => ({ id, index, key: id, sourceText: id });
    const listed = (...ids: string[]) =>
      createContentEditorWorkspaceState({
        selectedSegmentId: ids[0],
        queueSegments: ids.map((id, index) => row(id, index + 1)),
        segments: undefined,
      });
    const store = createCatWorkspace(listed("seg-01", "seg-02"));
    store.attachServerTargetSource({ get: () => undefined, subscribe: () => () => undefined });
    store.toggleSegmentChecked("seg-01", true);
    store.toggleSegmentChecked("seg-02", true);

    store.ingestQueue(listed("seg-02"));

    expect(store.queue.selectedSegmentId).toBe("seg-01");
    expect([...store.queue.checkedSegmentIds]).toEqual(["seg-02"]);
  });

  it("keeps the previous provider kind while a Crowdin markdown file is loading", () => {
    const store = createCatWorkspace(
      createContentEditorWorkspaceState({
        fileContext: {
          sourcePath: "locales/en.json",
          filename: "en.json",
          sourceLocale: "en-US",
          targetLocale: "fr-FR",
          providerKind: "crowdin",
          canEditTranslations: true,
          canAddComments: true,
        },
      }),
    );

    store.prepareFileScopeChange({
      sourcePath: "docs/intro.md",
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
    });

    expect(store.fileContext.providerKind).toBe("crowdin");
    expect(store.fileContext.sourcePath).toBe("docs/intro.md");
  });
});

describe("queue pages", () => {
  function firstPage() {
    return createContentEditorWorkspaceState({
      selectedSegmentId: "seg-01",
      queueSegments: [{ id: "seg-01", index: 1, key: "first", sourceText: "First" }],
    });
  }

  function withNextPage(previous: ReturnType<typeof firstPage>) {
    // The mapper hands back the same objects for rows of pages already loaded.
    return {
      ...previous,
      fileContext: previous.fileContext ? { ...previous.fileContext } : previous.fileContext,
      queueSegments: [
        ...previous.queueSegments,
        { id: "seg-02", index: 2, key: "second", sourceText: "Second" },
      ],
      segmentIntelligence: {
        ...previous.segmentIntelligence,
        "seg-02": { glossaryTerms: [] },
      },
    };
  }

  it("appends a page without re-writing the rows already loaded", () => {
    const page = firstPage();
    const store = createCatWorkspace(page);
    const firstRow = store.queue.segmentMeta.get("seg-01");
    const fileContext = store.fileContext;
    const rowReads = vi.fn();
    const dispose = autorun(() => rowReads(store.queue.segmentMeta.get("seg-01")));
    const fileContextReads = vi.fn();
    const disposeFileContext = autorun(() => fileContextReads(store.fileContext));

    store.ingestQueue(withNextPage(page));

    expect(store.queue.segments.map((segment) => segment.id)).toEqual(["seg-01", "seg-02"]);
    expect(store.queue.segmentMeta.get("seg-01")).toBe(firstRow);
    expect(store.fileContext).toBe(fileContext);
    expect(rowReads).toHaveBeenCalledTimes(1);
    expect(fileContextReads).toHaveBeenCalledTimes(1);
    dispose();
    disposeFileContext();
  });

  it("keeps what a loaded row learned since its page arrived", () => {
    const page = firstPage();
    const store = createCatWorkspace(page);
    const firstRow = store.queue.segmentMeta.get("seg-01");
    if (!firstRow) throw new Error("expected the first row");
    store.queue.upsert({ ...firstRow, targetAssetUrl: "https://example.com/target.png" });

    store.ingestQueue(withNextPage(page));

    expect(store.queue.segmentMeta.get("seg-01")?.targetAssetUrl).toBe(
      "https://example.com/target.png",
    );
  });

  it("re-writes a row whose server data changed", () => {
    const page = firstPage();
    const store = createCatWorkspace(page);
    const next = withNextPage(page);

    store.ingestQueue({
      ...next,
      queueSegments: [
        { ...next.queueSegments[0], sourceText: "First, edited" },
        next.queueSegments[1],
      ],
    });

    expect(store.queue.segmentMeta.get("seg-01")?.sourceText).toBe("First, edited");
  });
});
