"use client";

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
import { observer } from "mobx-react-lite";
import { useLayoutEffect, useRef } from "react";

import { useContentEditorWorkspace } from "./content-editor-workspace-context";
import {
  forgetLastString,
  readLastString,
  writeLastString,
  type ContentEditorLastString,
} from "./last-string-storage";

/**
 * How many rows opening a file reads to reach the string that was open last. Rows load a page at
 * a time and stay in the browser, so a string further down is not remembered.
 */
export const LAST_STRING_MAX_ROWS = 1_000;

/** Rows read past the string's old row in the same list, for strings added above it since. */
const LAST_STRING_EXTRA_ROWS = 100;

export type ContentEditorLastStringInput = {
  /** This browser's record for the signed-in person. */
  storageKey: string;
  /** The project, branch, file, job and language, which remember a string each. */
  place: string;
  /** The list's filters, search and order. */
  list: string;
  /** A link names the string to open, which wins over the one open last. */
  opensLink: boolean;
  /** The link is still being opened: the strings selected on the way are not the person's. */
  isOpeningLink: boolean;
  /** The list holds its current filters' rows and is not reading a page. */
  isListReady: boolean;
  hasMoreRows: boolean;
  /** Reads the next page to look for the string, without the translations a shown page has. */
  loadMoreRows: () => boolean;
};

type OpenPlace = {
  place: string;
  /** The string to go back to; null once it is open, or there is nothing to go back to. */
  returningTo: ContentEditorLastString | null;
  /** The list the file opened with. Another one means the person changed it. */
  list: string;
  /** The row the file opened on by itself. It is remembered once the person works on it. */
  openedOnId: string;
  /** The string this browser remembers now, so it is written once. */
  rememberedId: string;
};

/**
 * Opens a file on the string that was open last in it, and remembers the one open now. It leaves
 * the filters alone: when they hide the string, or it is gone, the file opens at its first row.
 * It also gives up as soon as the person opens another string, types, or changes the list.
 */
export const ContentEditorLastStringSync = observer(function ContentEditorLastStringSync({
  fileScopeKey,
  storageKey,
  place,
  list,
  opensLink,
  isOpeningLink,
  isListReady,
  hasMoreRows,
  loadMoreRows,
}: ContentEditorLastStringInput & { fileScopeKey?: string }) {
  const store = useContentEditorWorkspace();
  const openPlaceRef = useRef<OpenPlace | null>(null);
  const { selectedSegmentId } = store.queue;
  const rowIds = store.queue.orderedSegmentIds;
  const isDirty = Boolean(store.segments.drafts.get(selectedSegmentId)?.isDirty);

  // A layout effect: a string on the first page opens before the first row is painted.
  useLayoutEffect(() => {
    // Until the store is reset for this file, its open string is the previous file's.
    if (fileScopeKey && store.fileScopeKey !== fileScopeKey) return;
    // Earlier effects of the same commit may have changed what this render read.
    const openId = store.queue.selectedSegmentId;
    const hasRow = (segmentId: string) => store.queue.segmentMeta.has(segmentId);

    if (openPlaceRef.current?.place !== place) {
      openPlaceRef.current = {
        place,
        returningTo: opensLink ? null : readLastString(storageKey, place),
        list,
        openedOnId: "",
        rememberedId: "",
      };
    }
    const open = openPlaceRef.current;
    if (!openId || isOpeningLink) return;

    const isTyping = Boolean(store.segments.drafts.get(openId)?.isDirty);
    if (open.returningTo) {
      const last = open.returningTo;
      const personMovedOn =
        isTyping || open.list !== list || (openId !== open.openedOnId && hasRow(open.openedOnId));
      if (!personMovedOn) {
        open.openedOnId = openId;
        if (hasRow(last.segmentId)) {
          open.returningTo = null;
          open.rememberedId = last.segmentId;
          open.openedOnId = "";
          if (last.segmentId !== openId) store.setSelectedSegmentId(last.segmentId);
          return;
        }
        if (!isListReady) return;
        const rowsToRead =
          last.list === list
            ? Math.min(last.row + LAST_STRING_EXTRA_ROWS, LAST_STRING_MAX_ROWS)
            : LAST_STRING_MAX_ROWS;
        if (hasMoreRows && store.queue.segmentMeta.size < rowsToRead) {
          loadMoreRows();
          return;
        }
      }
      open.returningTo = null;
    } else if (!open.openedOnId && !open.rememberedId && !opensLink) {
      open.openedOnId = openId;
    }

    if (openId === open.rememberedId || (openId === open.openedOnId && !isTyping)) return;
    const row = store.queue.orderedSegmentIds.indexOf(openId);
    if (row < 0) return;
    open.rememberedId = openId;
    open.openedOnId = "";
    if (row < LAST_STRING_MAX_ROWS) {
      writeLastString(storageKey, { place, segmentId: openId, list, row });
    } else {
      forgetLastString(storageKey, place);
    }
  }, [
    fileScopeKey,
    hasMoreRows,
    isDirty,
    isListReady,
    isOpeningLink,
    list,
    loadMoreRows,
    opensLink,
    place,
    rowIds,
    selectedSegmentId,
    storageKey,
    store,
  ]);

  return null;
});
