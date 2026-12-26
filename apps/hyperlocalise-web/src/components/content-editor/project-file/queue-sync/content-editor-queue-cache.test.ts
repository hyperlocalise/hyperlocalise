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

import { createCatSegment } from "@/components/content-editor/shared/content-editor-api.fixture";

import {
  applyRowMutationsToQueueData,
  isOffsetPaged,
  loadedQueueRowIds,
  mergeRefreshedQueuePage,
  queuePagesHoldingRows,
  refreshPageParam,
  rewoundPageParam,
  sameQueueRow,
} from "./content-editor-queue-cache";
import { queueTestData, queueTestPage, queueTestRows } from "./content-editor-queue-sync.fixture";

function twoPages() {
  return queueTestData([
    queueTestPage(queueTestRows(0, 3), 0),
    queueTestPage(queueTestRows(3, 6), 3),
  ]);
}

describe("applyRowMutationsToQueueData", () => {
  it("replaces only the pages and rows that change", () => {
    const data = twoPages();
    const next = applyRowMutationsToQueueData(data, [
      { kind: "set_hidden", segmentIds: ["s-4"], isHidden: true },
    ]);
    expect(next).not.toBe(data);
    expect(next.pageParams).toBe(data.pageParams);
    expect(next.pages[0]).toBe(data.pages[0]);
    expect(next.pages[1]).not.toBe(data.pages[1]);
    expect(next.pages[1]!.segments[0]).toBe(data.pages[1]!.segments[0]);
    expect(next.pages[1]!.segments[1]!.isHidden).toBe(true);
    expect(next.pages[1]!.pagination).toBe(data.pages[1]!.pagination);
  });

  it("returns the data itself when nothing changes", () => {
    const data = twoPages();
    expect(
      applyRowMutationsToQueueData(data, [
        { kind: "set_hidden", segmentIds: ["unknown"], isHidden: true },
      ]),
    ).toBe(data);
  });

  it("changes a row on every page that holds it", () => {
    // A filtered list read again from an earlier offset can hold a row twice.
    const data = queueTestData([
      queueTestPage(queueTestRows(0, 3), 0),
      queueTestPage(queueTestRows(2, 5), 2),
    ]);
    const next = applyRowMutationsToQueueData(data, [
      { kind: "set_locked", segmentIds: ["s-2"], isLocked: true },
    ]);
    expect(next.pages[0]!.segments[2]!.isLocked).toBe(true);
    expect(next.pages[1]!.segments[0]!.isLocked).toBe(true);
  });
});

describe("loadedQueueRowIds and queuePagesHoldingRows", () => {
  it("lists every loaded row", () => {
    expect([...loadedQueueRowIds(twoPages())]).toEqual(["s-0", "s-1", "s-2", "s-3", "s-4", "s-5"]);
    expect(loadedQueueRowIds(undefined).size).toBe(0);
  });

  it("finds the pages holding rows, once each, in page order", () => {
    const data = twoPages();
    expect(queuePagesHoldingRows(data, ["s-5", "s-1", "s-4"])).toEqual([0, 1]);
    expect(queuePagesHoldingRows(data, ["s-3"])).toEqual([1]);
    expect(queuePagesHoldingRows(data, ["missing"])).toEqual([]);
    expect(queuePagesHoldingRows(data, [])).toEqual([]);
  });
});

describe("refreshPageParam", () => {
  it("reads a page from where the server really started it", () => {
    const data = queueTestData([
      queueTestPage(queueTestRows(0, 3), 0),
      queueTestPage(queueTestRows(1, 4), 1),
    ]);
    // The second page was asked for at 3 but started earlier to make up for rows that left.
    data.pageParams[1] = { offset: 3 };
    expect(refreshPageParam(data, 1)).toEqual({ offset: 1 });
    expect(refreshPageParam(data, 0)).toEqual({ offset: 0 });
  });

  it("keeps provider paging fields and falls back to the parameter without pagination", () => {
    const page = { ...queueTestPage(queueTestRows(0, 3), 0), pagination: undefined };
    const data = { pages: [page], pageParams: [{ offset: 50, phraseScanPage: 2 }] };
    expect(refreshPageParam(data, 0)).toEqual({ offset: 50, phraseScanPage: 2 });
    expect(refreshPageParam({ pages: [], pageParams: [] }, 3)).toEqual({ offset: 0 });
  });
});

describe("mergeRefreshedQueuePage", () => {
  const current = queueTestPage(queueTestRows(0, 3), 0);

  it("takes fresh rows in place and keeps the page's own order and pagination", () => {
    const fresh = queueTestPage(
      [...queueTestRows(0, 3, { "s-1": { isLocked: true } })].reverse(),
      0,
      { totalCount: 7 },
    );
    const merged = mergeRefreshedQueuePage(current, fresh);
    expect(merged.segments.map((row) => row.externalStringId)).toEqual(["s-0", "s-1", "s-2"]);
    expect(merged.segments[1]!.isLocked).toBe(true);
    expect(merged.segments[0]).toBe(current.segments[0]);
    expect(merged.pagination).toBe(current.pagination);
  });

  it("keeps a row the fresh read no longer has, so nothing moves under the reader", () => {
    const fresh = queueTestPage([...queueTestRows(0, 1), ...queueTestRows(2, 4)], 0);
    const merged = mergeRefreshedQueuePage(current, fresh);
    expect(merged).toBe(current);
  });

  it("ignores rows the page did not hold", () => {
    const fresh = queueTestPage(queueTestRows(1, 4, { "s-3": { isHidden: true } }), 0);
    expect(
      mergeRefreshedQueuePage(current, fresh).segments.map((row) => row.externalStringId),
    ).toEqual(["s-0", "s-1", "s-2"]);
  });

  it("keeps rows a newer local write owns", () => {
    const fresh = queueTestPage(
      queueTestRows(0, 3, { "s-0": { isHidden: true }, "s-2": { isHidden: true } }),
      0,
    );
    const merged = mergeRefreshedQueuePage(current, fresh, (id) => id === "s-0");
    expect(merged.segments[0]).toBe(current.segments[0]);
    expect(merged.segments[2]!.isHidden).toBe(true);
  });

  it("returns the page itself when no row really changed", () => {
    // A fresh read builds new objects with the same content.
    const fresh = queueTestPage(queueTestRows(0, 3), 0);
    expect(mergeRefreshedQueuePage(current, fresh)).toBe(current);
  });

  it("updates a grouped row's summary", () => {
    const grouped = queueTestPage(
      queueTestRows(0, 2, {
        "s-0": { occurrenceCount: 3, groupStatus: "pending", divergentLocales: ["fr"] },
      }),
      0,
    );
    const fresh = queueTestPage(
      queueTestRows(0, 2, { "s-0": { occurrenceCount: 3, groupStatus: "needs_review" } }),
      0,
    );
    const merged = mergeRefreshedQueuePage(grouped, fresh);
    expect(merged.segments[0]!.groupStatus).toBe("needs_review");
    expect(merged.segments[0]).not.toHaveProperty("divergentLocales");
    expect(merged.segments[1]).toBe(grouped.segments[1]);
  });
});

describe("sameQueueRow", () => {
  const base = createCatSegment({ tags: ["a"], inlineTags: { x: "<b>" } });

  it("compares rows field by field", () => {
    expect(sameQueueRow(base, { ...base, tags: ["a"], inlineTags: { x: "<b>" } })).toBe(true);
    expect(sameQueueRow(base, { ...base, tags: ["b"] })).toBe(false);
    expect(sameQueueRow(base, { ...base, inlineTags: { x: "<i>" } })).toBe(false);
    expect(sameQueueRow(base, { ...base, isHidden: true })).toBe(false);
    expect(sameQueueRow(base, { ...base, tags: ["a", "b"] })).toBe(false);
  });

  it("treats a missing field and an undefined one as the same", () => {
    expect(sameQueueRow(base, { ...base, isLocked: undefined })).toBe(true);
  });

  it("tells null from a missing field", () => {
    expect(sameQueueRow(base, { ...base, designUrl: null })).toBe(false);
  });
});

describe("rewoundPageParam", () => {
  it("starts the next page as many places earlier as rows may have left", () => {
    expect(rewoundPageParam({ offset: 60 }, 3)).toEqual({ offset: 57 });
  });

  it("never starts before the list", () => {
    expect(rewoundPageParam({ offset: 2 }, 5)).toEqual({ offset: 0 });
  });

  it("keeps the parameter for the first page, for no moved rows, and for provider paging", () => {
    const first = { offset: 0 };
    expect(rewoundPageParam(first, 4)).toBe(first);
    const next = { offset: 50 };
    expect(rewoundPageParam(next, 0)).toBe(next);
    for (const provider of [
      { offset: 50, phraseScanPage: 2 },
      { offset: 50, phraseScanSkip: 1 },
      { offset: 50, sortBucket: 1 },
      { offset: 50, sortBucketOffset: 10 },
    ]) {
      expect(isOffsetPaged(provider)).toBe(false);
      expect(rewoundPageParam(provider, 4)).toBe(provider);
    }
    expect(isOffsetPaged(next)).toBe(true);
  });
});
