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
import type { InfiniteData } from "@tanstack/react-query";

import type {
  ProjectFileContentEditorQueuePage,
  ProjectFileContentEditorQueuePageParam,
} from "../project-file-content-editor-api";
import {
  applyRowMutationsToRows,
  type ContentEditorQueueRow,
  type ContentEditorRowMutation,
} from "./content-editor-row-mutation";

export type ContentEditorQueueData = InfiniteData<
  ProjectFileContentEditorQueuePage,
  ProjectFileContentEditorQueuePageParam
>;

/**
 * Writes mutations to every loaded page. Pages without an affected row, and the data object when
 * nothing changed, keep their identity, so nothing downstream re-renders for them.
 */
export function applyRowMutationsToQueueData(
  data: ContentEditorQueueData,
  mutations: readonly ContentEditorRowMutation[],
): ContentEditorQueueData {
  let changed = false;
  const pages = data.pages.map((page) => {
    const segments = applyRowMutationsToRows(page.segments, mutations);
    if (segments === page.segments) {
      return page;
    }
    changed = true;
    return { ...page, segments: [...segments] };
  });
  return changed ? { ...data, pages } : data;
}

/** Ids of every row on the loaded pages. */
export function loadedQueueRowIds(data: ContentEditorQueueData | undefined): Set<string> {
  const ids = new Set<string>();
  for (const page of data?.pages ?? []) {
    for (const segment of page.segments) {
      ids.add(segment.externalStringId);
    }
  }
  return ids;
}

/** Indexes of the loaded pages that hold any of these rows, in page order. */
export function queuePagesHoldingRows(
  data: ContentEditorQueueData,
  segmentIds: Iterable<string>,
): number[] {
  const wanted = new Set(segmentIds);
  const indexes: number[] = [];
  data.pages.forEach((page, index) => {
    if (page.segments.some((segment) => wanted.has(segment.externalStringId))) {
      indexes.push(index);
    }
  });
  return indexes;
}

/**
 * The parameters to read a loaded page again. A page fetched after rows left the list starts
 * earlier than its parameter says; its own pagination holds where it really started.
 */
export function refreshPageParam(
  data: ContentEditorQueueData,
  index: number,
): ProjectFileContentEditorQueuePageParam {
  const param = data.pageParams[index] ?? { offset: 0 };
  const offset = data.pages[index]?.pagination?.offset;
  return offset === undefined ? param : { ...param, offset };
}

/**
 * Updates a loaded page from a fresh read of the same range, row by row, without changing which
 * rows the list holds or their order:
 *
 * - A row in both takes the fresh row, unless `keepLocal` says a newer local write owns it.
 * - A row missing from the fresh read stays as it was. It has usually left the server's filter,
 *   and taking it out from under the reader would shift every row below it.
 * - A fresh row the page did not hold is ignored: it belongs where the list is read next.
 *
 * Returns the page itself when no row changed.
 */
export function mergeRefreshedQueuePage(
  current: ProjectFileContentEditorQueuePage,
  fresh: ProjectFileContentEditorQueuePage,
  keepLocal: (segmentId: string) => boolean = () => false,
): ProjectFileContentEditorQueuePage {
  const freshById = new Map<string, ContentEditorQueueRow>();
  for (const segment of fresh.segments) {
    freshById.set(segment.externalStringId, segment);
  }
  let changed = false;
  const segments = current.segments.map((segment) => {
    const freshSegment = freshById.get(segment.externalStringId);
    if (!freshSegment || keepLocal(segment.externalStringId)) {
      return segment;
    }
    if (sameQueueRow(segment, freshSegment)) {
      return segment;
    }
    changed = true;
    return freshSegment;
  });
  return changed ? { ...current, segments } : current;
}

/** Field-by-field equality for queue rows, which hold only JSON values. */
export function sameQueueRow(left: ContentEditorQueueRow, right: ContentEditorQueueRow): boolean {
  if (left === right) {
    return true;
  }
  const leftKeys = Object.keys(left).filter(
    (key) => left[key as keyof ContentEditorQueueRow] !== undefined,
  );
  const rightKeys = Object.keys(right).filter(
    (key) => right[key as keyof ContentEditorQueueRow] !== undefined,
  );
  if (leftKeys.length !== rightKeys.length) {
    return false;
  }
  return leftKeys.every((key) =>
    sameJsonValue(
      left[key as keyof ContentEditorQueueRow],
      right[key as keyof ContentEditorQueueRow],
    ),
  );
}

function sameJsonValue(left: unknown, right: unknown): boolean {
  if (left === right) {
    return true;
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    return (
      left.length === right.length &&
      left.every((value, index) => sameJsonValue(value, right[index]))
    );
  }
  if (
    typeof left === "object" &&
    typeof right === "object" &&
    left !== null &&
    right !== null &&
    !Array.isArray(left) &&
    !Array.isArray(right)
  ) {
    const leftRecord = left as Record<string, unknown>;
    const rightRecord = right as Record<string, unknown>;
    const keys = new Set([...Object.keys(leftRecord), ...Object.keys(rightRecord)]);
    for (const key of keys) {
      if (!sameJsonValue(leftRecord[key], rightRecord[key])) {
        return false;
      }
    }
    return true;
  }
  return false;
}

/** Whether pages are read by plain offset, so a page can start earlier to make up for rows that left. */
export function isOffsetPaged(param: ProjectFileContentEditorQueuePageParam): boolean {
  return (
    param.phraseScanPage === undefined &&
    param.phraseScanSkip === undefined &&
    param.sortBucket === undefined &&
    param.sortBucketOffset === undefined
  );
}

/**
 * Where the next page starts once `rowsThatMayHaveLeft` loaded rows may have left the server's
 * list. Each row that left moves every later row one place up, so the next unread row is that many
 * places earlier. Starting too early only reads rows again, which the merge drops; starting too
 * late would skip rows for good.
 */
export function rewoundPageParam(
  param: ProjectFileContentEditorQueuePageParam,
  rowsThatMayHaveLeft: number,
): ProjectFileContentEditorQueuePageParam {
  if (rowsThatMayHaveLeft <= 0 || param.offset <= 0 || !isOffsetPaged(param)) {
    return param;
  }
  return { ...param, offset: Math.max(0, param.offset - rowsThatMayHaveLeft) };
}
