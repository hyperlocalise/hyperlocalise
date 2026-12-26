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
// @vitest-environment happy-dom

import { act, renderHook } from "@testing-library/react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorFailures } from "@/packages/content-editor/showing-failures/failures";
import type { ContentEditorQueueFilter } from "@/packages/content-editor/filtering-strings/queue-filter";
import { ContentEditorTestProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import type { ContentEditorAdvancedQueueFilter } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";

import { projectFileCatWorkspaceMessages } from "./project-file-content-editor-workspace.messages";
import {
  isLinkedSegmentListFiltered,
  LINKED_SEGMENT_SEEK_MAX_ROWS,
  nextLinkedSegmentSeekStep,
  useContentEditorLinkedSegmentSeek,
} from "./use-content-editor-linked-segment-seek";

// The results have no place here, so they fall back to a toast.
vi.mock("sonner", () => ({ toast: { warning: vi.fn(), error: vi.fn() } }));

const loaded = {
  ready: true,
  found: false,
  hasMore: false,
  filtered: false,
  searchingLink: false,
  clearedFilters: false,
  triedHidden: false,
};

describe("nextLinkedSegmentSeekStep", () => {
  it("waits while the list is loading", () => {
    expect(nextLinkedSegmentSeekStep({ ...loaded, ready: false, found: true })).toBe("wait");
  });

  it("stops once the string is loaded", () => {
    expect(nextLinkedSegmentSeekStep({ ...loaded, found: true, hasMore: true })).toBe("found");
  });

  it("reads the next page while the string is not loaded yet", () => {
    expect(nextLinkedSegmentSeekStep({ ...loaded, hasMore: true, filtered: true })).toBe(
      "load_next",
    );
  });

  it("drops the link's search when it does not find the string, before clearing filters", () => {
    expect(nextLinkedSegmentSeekStep({ ...loaded, searchingLink: true, filtered: true })).toBe(
      "drop_key_search",
    );
    expect(nextLinkedSegmentSeekStep({ ...loaded, searchingLink: true, hasMore: true })).toBe(
      "load_next",
    );
  });

  it("clears the link's filters once when the filtered list does not have the string", () => {
    expect(nextLinkedSegmentSeekStep({ ...loaded, filtered: true })).toBe("clear_filters");
    expect(nextLinkedSegmentSeekStep({ ...loaded, filtered: true, clearedFilters: true })).toBe(
      "show_hidden",
    );
  });

  it("looks among hidden strings once, then reports the string missing", () => {
    expect(nextLinkedSegmentSeekStep(loaded)).toBe("show_hidden");
    // The Hidden list is filtered, but the link's filters are not cleared after it.
    expect(nextLinkedSegmentSeekStep({ ...loaded, filtered: true, triedHidden: true })).toBe(
      "not_found",
    );
    expect(
      nextLinkedSegmentSeekStep({
        ...loaded,
        filtered: true,
        clearedFilters: true,
        triedHidden: true,
      }),
    ).toBe("not_found");
  });
});

describe("isLinkedSegmentListFiltered", () => {
  it("counts a quick filter, a search, a qualifier and advanced fields", () => {
    expect(isLinkedSegmentListFiltered({ queueFilter: "reviewed", search: "" })).toBe(true);
    expect(isLinkedSegmentListFiltered({ queueFilter: "all", search: " cart " })).toBe(true);
    expect(
      isLinkedSegmentListFiltered({ queueFilter: "all", search: "", queueFilterQualifier: "mt" }),
    ).toBe(true);
    expect(
      isLinkedSegmentListFiltered({
        queueFilter: "all",
        search: "",
        queueAdvanced: { comments: "with" },
      }),
    ).toBe(true);
  });

  it("does not count a key job's scope, which a link keeps", () => {
    expect(isLinkedSegmentListFiltered({ queueFilter: "all", search: "  " })).toBe(false);
    expect(
      isLinkedSegmentListFiltered({
        queueFilter: "all",
        search: "",
        queueAdvanced: { jobId: "job_1" },
      }),
    ).toBe(false);
  });
});

type Row = { key: string; externalStringId: string };
type ListState = { segments: Row[]; ready: boolean; hasMore: boolean };
type LinkFilters = {
  /** What the link names: the linked string's key unless set. */
  linkKey?: string;
  queueFilter?: ContentEditorQueueFilter;
  search?: string;
  queueFilterQualifier?: string;
  queueAdvanced?: ContentEditorAdvancedQueueFilter;
};

const LINKED: Row = { key: "checkout.cta", externalStringId: "str_cta" };
const OTHER: Row = { key: "checkout.title", externalStringId: "str_title" };

/**
 * Mounts the hook with the filters in React state, as the editor holds them, and the list's pages
 * passed in, so each test rerenders through page loads and filter changes.
 */
const failures = new ContentEditorFailures();

function renderSeek(initialList: ListState, link: LinkFilters = {}) {
  const loadNextPage = vi.fn(() => true);
  const rendered = renderHook(
    (list: ListState) => {
      const [queueFilter, setQueueFilter] = useState<ContentEditorQueueFilter>(
        link.queueFilter ?? "all",
      );
      const [search, setSearch] = useState(link.search ?? "");
      const [queueFilterQualifier, setQueueFilterQualifier] = useState(link.queueFilterQualifier);
      const [queueAdvanced, setQueueAdvanced] = useState(link.queueAdvanced);
      // As the query does: rows passed in belong to the filters current when the test passed
      // them. After the hook changes the filters, the list is not ready until new rows arrive.
      const filterKey = JSON.stringify([queueFilter, search, queueFilterQualifier, queueAdvanced]);
      const rowsFor = useRef<{ list: ListState; filterKey: string } | null>(null);
      if (rowsFor.current?.list !== list) rowsFor.current = { list, filterKey };
      const seek = useContentEditorLinkedSegmentSeek({
        failures,
        linkKey: link.linkKey ?? LINKED.key,
        scopeIdentity: "proj_1\0locales/en.json\0fr",
        ...list,
        ready: list.ready && rowsFor.current.filterKey === filterKey,
        loadNextPage,
        queueFilter,
        search,
        queueFilterQualifier,
        queueAdvanced,
        setQueueFilter,
        setSearch,
        setQueueFilterQualifier,
        setQueueAdvanced,
      });
      return { queueFilter, search, queueFilterQualifier, queueAdvanced, setSearch, seek };
    },
    {
      initialProps: initialList,
      wrapper: ({ children }) => (
        <ContentEditorTestProviders>{children}</ContentEditorTestProviders>
      ),
    },
  );
  return { ...rendered, loadNextPage };
}

const message = (descriptor: { defaultMessage?: unknown }) => descriptor.defaultMessage;

describe("useContentEditorLinkedSegmentSeek", () => {
  beforeEach(() => {
    vi.mocked(toast.warning).mockClear();
    vi.mocked(toast.error).mockClear();
  });

  it("reads pages until the linked string loads, then leaves the filters alone", () => {
    const { rerender, loadNextPage, result } = renderSeek(
      { segments: [OTHER], ready: true, hasMore: true },
      { queueFilter: "reviewed" },
    );
    expect(loadNextPage).toHaveBeenCalledTimes(1);

    // The next page is loading: nothing to do yet.
    rerender({ segments: [OTHER], ready: false, hasMore: true });
    expect(loadNextPage).toHaveBeenCalledTimes(1);

    rerender({ segments: [OTHER, LINKED], ready: true, hasMore: false });
    // Found: searched by its key within the same filter, which finds it.
    expect(result.current).toMatchObject({ queueFilter: "reviewed", search: LINKED.key });
    rerender({ segments: [LINKED], ready: true, hasMore: false });
    expect(result.current.seek.settled).toBe(true);
    expect(toast.warning).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();

    // Done: a later page or a filter change does not start it again.
    rerender({ segments: [OTHER], ready: true, hasMore: true });
    expect(loadNextPage).toHaveBeenCalledTimes(1);
  });

  it("clears the link's filters once, keeping a key job's scope, and says so when found", () => {
    const { rerender, result } = renderSeek(
      { segments: [OTHER], ready: true, hasMore: false },
      {
        queueFilter: "reviewed",
        search: "cart",
        queueFilterQualifier: undefined,
        queueAdvanced: { jobId: "job_1", comments: "with" },
      },
    );
    expect(result.current).toMatchObject({
      queueFilter: "all",
      search: "",
      queueAdvanced: { jobId: "job_1" },
    });

    // The cleared list loads; its own change of filters does not end the seek.
    rerender({ segments: [OTHER], ready: false, hasMore: false });
    rerender({ segments: [OTHER, LINKED], ready: true, hasMore: false });
    // Found: the search becomes its key, so the list shows it alone.
    expect(result.current.search).toBe(LINKED.key);
    expect(result.current.seek.settled).toBe(false);
    rerender({ segments: [LINKED], ready: true, hasMore: false });
    expect(result.current.seek).toEqual({
      settled: true,
      foundKey: LINKED.key,
      linkSearch: LINKED.key,
    });
    expect(toast.warning).toHaveBeenCalledWith(
      message(projectFileCatWorkspaceMessages.linkedStringFilterCleared),
      { action: undefined },
    );
  });

  it("looks among hidden strings once the full list lacks the string, and says so when found", () => {
    const { rerender, result } = renderSeek(
      { segments: [OTHER], ready: true, hasMore: false },
      { queueAdvanced: { jobId: "job_1" } },
    );
    // Nothing filtered: no clearing, straight to the Hidden list, within the job's scope.
    expect(result.current.queueAdvanced).toEqual({ jobId: "job_1", visibility: "hidden" });

    rerender({ segments: [], ready: false, hasMore: false });
    rerender({ segments: [LINKED], ready: true, hasMore: false });
    // Its key search, still among hidden strings, finds it.
    rerender({ segments: [LINKED], ready: true, hasMore: false });
    expect(result.current).toMatchObject({
      search: LINKED.key,
      queueAdvanced: { jobId: "job_1", visibility: "hidden" },
    });
    expect(toast.warning).toHaveBeenCalledWith(
      message(projectFileCatWorkspaceMessages.linkedStringHidden),
      { action: undefined },
    );
    expect(toast.warning).toHaveBeenCalledTimes(1);
  });

  it("goes from cleared filters to hidden strings to missing, then back to the full list", () => {
    const { rerender, result } = renderSeek(
      { segments: [OTHER], ready: true, hasMore: false },
      { queueFilter: "untranslated" },
    );
    expect(result.current.queueFilter).toBe("all");

    rerender({ segments: [OTHER], ready: false, hasMore: false });
    rerender({ segments: [OTHER], ready: true, hasMore: false });
    expect(result.current.queueAdvanced).toEqual({ visibility: "hidden" });

    rerender({ segments: [], ready: false, hasMore: false });
    rerender({ segments: [], ready: true, hasMore: false });
    expect(toast.error).toHaveBeenCalledWith(
      message(projectFileCatWorkspaceMessages.linkedStringNotOpened),
      expect.objectContaining({
        description: message(projectFileCatWorkspaceMessages.linkedStringNotFound),
      }),
    );
    expect(result.current.queueAdvanced).toBeUndefined();
    expect(result.current.seek).toEqual({ settled: true, foundKey: null, linkSearch: "" });
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it("finds a string by its key search at once, and keeps that search", () => {
    const { result, loadNextPage } = renderSeek(
      { segments: [LINKED], ready: true, hasMore: false },
      { search: LINKED.key },
    );
    expect(loadNextPage).not.toHaveBeenCalled();
    expect(result.current.search).toBe(LINKED.key);
    expect(result.current.seek).toEqual({
      settled: true,
      foundKey: LINKED.key,
      linkSearch: LINKED.key,
    });
  });

  it("drops the search for a link that names an id, finds the string, then searches its key", () => {
    const { rerender, result } = renderSeek(
      { segments: [], ready: true, hasMore: false },
      { linkKey: LINKED.externalStringId, search: LINKED.externalStringId },
    );
    // The search does not match ids: the whole list is read instead.
    expect(result.current.search).toBe("");
    expect(result.current.seek).toEqual({ settled: false, foundKey: null, linkSearch: "" });

    rerender({ segments: [], ready: false, hasMore: false });
    rerender({ segments: [OTHER, LINKED], ready: true, hasMore: false });
    expect(result.current.search).toBe(LINKED.key);
    rerender({ segments: [LINKED], ready: true, hasMore: false });
    expect(result.current.seek).toEqual({
      settled: true,
      foundKey: LINKED.key,
      linkSearch: LINKED.key,
    });
    expect(toast.warning).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("opens a string its key search does not find in the whole list, as legacy HTML keys are", () => {
    const { rerender, result } = renderSeek(
      { segments: [], ready: true, hasMore: false },
      { search: LINKED.key },
    );
    // The key search finds nothing: the whole list is read, and has it.
    expect(result.current.search).toBe("");
    rerender({ segments: [OTHER, LINKED], ready: true, hasMore: false });
    expect(result.current.search).toBe(LINKED.key);

    // Its shown key is not the stored one, so its search is empty: back to the whole list.
    rerender({ segments: [], ready: true, hasMore: false });
    expect(result.current.search).toBe("");
    expect(result.current.seek.settled).toBe(false);

    rerender({ segments: [OTHER, LINKED], ready: true, hasMore: false });
    expect(result.current.search).toBe("");
    expect(result.current.seek).toEqual({ settled: true, foundKey: LINKED.key, linkSearch: "" });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("stops reading a view of the list at the row bound, then looks elsewhere", () => {
    const rows = (prefix: string, count: number): Row[] =>
      Array.from({ length: count }, (_, index) => ({
        key: `${prefix}.${index}`,
        externalStringId: `${prefix}_${index}`,
      }));
    const { rerender, result, loadNextPage } = renderSeek(
      { segments: rows("a", LINKED_SEGMENT_SEEK_MAX_ROWS - 1), ready: true, hasMore: true },
      { queueFilter: "reviewed" },
    );
    expect(loadNextPage).toHaveBeenCalledTimes(1);

    // The bound is reached and the file has more: the seek does not read on, it clears filters.
    rerender({ segments: rows("a", LINKED_SEGMENT_SEEK_MAX_ROWS), ready: true, hasMore: true });
    expect(loadNextPage).toHaveBeenCalledTimes(1);
    expect(result.current.queueFilter).toBe("all");

    // The cleared list starts again from its first page, with its own bound.
    rerender({ segments: rows("b", 10), ready: true, hasMore: true });
    expect(loadNextPage).toHaveBeenCalledTimes(2);
    rerender({ segments: rows("b", LINKED_SEGMENT_SEEK_MAX_ROWS), ready: true, hasMore: true });
    expect(result.current.queueAdvanced).toEqual({ visibility: "hidden" });

    rerender({ segments: rows("c", LINKED_SEGMENT_SEEK_MAX_ROWS), ready: true, hasMore: true });
    expect(loadNextPage).toHaveBeenCalledTimes(2);
    expect(toast.error).toHaveBeenCalledWith(
      message(projectFileCatWorkspaceMessages.linkedStringNotOpened),
      expect.objectContaining({
        description: message(projectFileCatWorkspaceMessages.linkedStringNotFound),
      }),
    );
    expect(result.current.seek).toEqual({ settled: true, foundKey: null, linkSearch: "" });
  });

  it("reports a string missing when the whole list, read again after its key search, lacks it", () => {
    const { rerender, result } = renderSeek(
      { segments: [], ready: true, hasMore: false },
      { search: LINKED.key, queueFilter: "reviewed" },
    );
    rerender({ segments: [OTHER, LINKED], ready: true, hasMore: false });
    expect(result.current.search).toBe(LINKED.key);
    rerender({ segments: [], ready: true, hasMore: false });
    expect(result.current.search).toBe("");

    // Read again, the list no longer has it: missing, and the person's filter stays.
    rerender({ segments: [OTHER], ready: true, hasMore: false });
    expect(toast.error).toHaveBeenCalledWith(
      message(projectFileCatWorkspaceMessages.linkedStringNotOpened),
      expect.objectContaining({
        description: message(projectFileCatWorkspaceMessages.linkedStringNotFound),
      }),
    );
    expect(result.current.queueFilter).toBe("reviewed");
    expect(result.current.seek.settled).toBe(true);
  });

  it("stops when the person changes the search while the link is being opened", () => {
    const { rerender, result, loadNextPage } = renderSeek(
      { segments: [OTHER], ready: true, hasMore: true },
      { queueFilter: "reviewed" },
    );
    expect(loadNextPage).toHaveBeenCalledTimes(1);

    act(() => result.current.setSearch("menu"));
    rerender({ segments: [OTHER], ready: true, hasMore: true });
    rerender({ segments: [OTHER], ready: true, hasMore: false });

    expect(loadNextPage).toHaveBeenCalledTimes(1);
    expect(result.current).toMatchObject({ queueFilter: "reviewed", search: "menu" });
    expect(toast.warning).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });
});
