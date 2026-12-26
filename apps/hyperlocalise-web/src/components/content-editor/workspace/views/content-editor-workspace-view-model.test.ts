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

import { describe, expect, it } from "vite-plus/test";

import type { ContentEditorWorkspaceOrchestrator } from "../content-editor-workspace-orchestrator";
import type { ContentEditorAdvancedQueueFilter } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import type { ContentEditorQueueSegment } from "@/packages/strings/describing-strings/string-types";
import { ContentEditorQueueStore } from "../store/content-editor-queue-store";
import {
  selectContextLookupError,
  selectEditorNavigation,
  selectFilteredWordCount,
  selectPreviewStringLookup,
} from "./content-editor-workspace-view-model";

const segments = [
  { id: "seg-cta", key: "checkout.cta", sourceText: "Buy now", index: 0 },
  { id: "seg-hint", key: "checkout.hint", sourceText: "Free returns", index: 1 },
  { id: "seg-legal", key: "footer.legal", sourceText: "Terms apply", index: 2 },
  { id: "seg-dup-a", key: "shared.ok", sourceText: "OK", index: 3, sourcePath: "a.json" },
  { id: "seg-dup-b", key: "shared.ok", sourceText: "Okay", index: 4, sourcePath: "b.json" },
] as unknown as ContentEditorQueueSegment[];

/** Only what the lookup reads; `seg-hint` is queued but its target is not fetched yet. */
function fakeWorkspace() {
  const targets = new Map([
    ["seg-cta", { targetText: "Acheter" }],
    ["seg-legal", { targetText: "" }],
  ]);
  const queue = new ContentEditorQueueStore();
  queue.replace(segments);
  return {
    fileContext: { sourcePath: "locales/en.json", targetLocale: "fr" },
    queue,
    targetState: (id: string) => targets.get(id),
  } as unknown as ContentEditorWorkspaceOrchestrator;
}

describe("selectPreviewStringLookup", () => {
  it("returns loaded targets and marks a target that is not fetched yet as unknown", () => {
    const lookup = selectPreviewStringLookup(fakeWorkspace(), "fr");
    expect(lookup("checkout.cta")).toEqual({ sourceText: "Buy now", targetText: "Acheter" });
    expect(lookup("footer.legal")).toEqual({ sourceText: "Terms apply", targetText: "" });
    expect(lookup("checkout.hint")).toEqual({ sourceText: "Free returns", targetText: null });
    expect(lookup("missing.key")).toBeUndefined();
    expect(lookup("checkout.cta", "locales/other.json")).toBeUndefined();
  });

  it("matches a key in several files only when the node names the file", () => {
    const lookup = selectPreviewStringLookup(fakeWorkspace(), "fr");
    expect(lookup("shared.ok")).toBeUndefined();
    expect(lookup("shared.ok", "b.json")).toEqual({ sourceText: "Okay", targetText: null });
  });

  it("returns the same lookup for a workspace and locale", () => {
    const workspace = fakeWorkspace();
    expect(selectPreviewStringLookup(workspace, "fr")).toBe(
      selectPreviewStringLookup(workspace, "fr"),
    );
    expect(selectPreviewStringLookup(workspace, "de")).not.toBe(
      selectPreviewStringLookup(workspace, "fr"),
    );
  });

  it("gives another locale no target, so the preview shows the source", () => {
    const lookup = selectPreviewStringLookup(fakeWorkspace(), "de");
    expect(lookup("checkout.cta")).toEqual({ sourceText: "Buy now", targetText: "" });
  });
});

/** A workspace with the first page of a 5,000-string file loaded and its first string open. */
function pagedWorkspace(filter: "all" | "skipped" | "untranslated" = "all") {
  const queue = new ContentEditorQueueStore();
  queue.replace(segments);
  queue.setFilter(filter);
  // The project editor always filters on the server, Skipped and Unsaved included.
  queue.setUsesServerFilter(true);
  const inputs = {
    shell: { selectedSegmentId: "seg-cta" },
    queueSegments: segments,
    selectedSegment: undefined,
    queuePagination: { offset: 0, limit: 50, returnedCount: 50, totalCount: 5000, hasMore: true },
    hasMoreQueue: true,
  };
  return { queue, viewInputs: { inputs } } as unknown as ContentEditorWorkspaceOrchestrator;
}

describe("selectEditorNavigation", () => {
  it("counts every string in the file, not only the loaded page", () => {
    expect(selectEditorNavigation(pagedWorkspace())).toMatchObject({
      segmentPosition: 1,
      totalSegments: 5000,
      hasNextSegment: true,
    });
  });

  it("leaves the total unknown while a filter only the browser applies has rows left to load", () => {
    expect(selectEditorNavigation(pagedWorkspace("skipped")).totalSegments).toBeNull();
  });

  it("counts every string a filter the server applies matches", () => {
    expect(selectEditorNavigation(pagedWorkspace("untranslated")).totalSegments).toBe(5000);
  });
});

describe("selectFilteredWordCount", () => {
  function filteredWorkspace(
    filter: "all" | "skipped" | "untranslated",
    inputs: { queueSearch?: string; queueAdvanced?: ContentEditorAdvancedQueueFilter } = {},
  ) {
    const workspace = pagedWorkspace(filter);
    const all = workspace.viewInputs.inputs!;
    Object.assign(all, { queueFilter: filter, queueSearch: "", ...inputs });
    all.queuePagination = { ...all.queuePagination!, wordCount: 148 };
    return workspace;
  }

  it("gives the words of a list that a filter or a search narrows", () => {
    expect(selectFilteredWordCount(filteredWorkspace("untranslated"))).toBe(148);
    expect(selectFilteredWordCount(filteredWorkspace("all", { queueSearch: "cart" }))).toBe(148);
  });

  it("gives none for the whole file, or for all strings of a task", () => {
    expect(selectFilteredWordCount(filteredWorkspace("all"))).toBeUndefined();
    const task = filteredWorkspace("all", { queueAdvanced: { jobId: "job_1" } });
    expect(selectFilteredWordCount(task)).toBeUndefined();
  });

  it("gives none for a filter only the browser applies, which the server did not count", () => {
    const workspace = filteredWorkspace("skipped", { queueSearch: "cart" });
    expect(selectFilteredWordCount(workspace)).toBeUndefined();
  });
});

describe("selectContextLookupError", () => {
  it("gives the reason only for the string whose lookup failed", () => {
    const check = { id: "context-lookup-failed-seg-cta", message: "Repository not selected." };
    const workspace = {
      intelligenceState: { segmentFormatChecks: { "seg-cta": [{ id: "other" }, check] } },
    } as unknown as ContentEditorWorkspaceOrchestrator;

    expect(selectContextLookupError(workspace, "seg-cta")).toBe("Repository not selected.");
    expect(selectContextLookupError(workspace, "seg-hint")).toBeUndefined();
  });
});
