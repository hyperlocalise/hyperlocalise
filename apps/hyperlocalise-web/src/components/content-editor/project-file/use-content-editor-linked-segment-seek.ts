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
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useIntl } from "react-intl";

import type { ContentEditorFailures } from "@/packages/content-editor/showing-failures/failures";
import type { ContentEditorQueueFilter } from "@/packages/content-editor/filtering-strings/queue-filter";
import {
  serializeAdvancedQueueFilter,
  type ContentEditorAdvancedQueueFilter,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";

import { projectFileCatWorkspaceMessages } from "./project-file-content-editor-workspace.messages";

/**
 * How many rows a link reads in one view of the list (the link's search, the whole list, the
 * cleared filters, the Hidden list) before it stops looking there. Past this, a string missing
 * from a large file would cost hundreds of page reads, and the browser would hold every row.
 */
export const LINKED_SEGMENT_SEEK_MAX_ROWS = 1_000;

/** What opening a link to a string does next, from what the list has loaded so far. */
export type LinkedSegmentSeekStep =
  | "wait"
  | "found"
  | "load_next"
  | "drop_key_search"
  | "clear_filters"
  | "show_hidden"
  | "not_found";

/**
 * A link names a string by key or by id, and opens with that value in the search box: a key
 * finds its string at once. The editor reads the list a page at a time, so the string is found
 * by reading pages until it shows up. When the search does not find it (the link names an id,
 * which the search does not match, or the link's filters hide it), the search is dropped once
 * and the whole list is read. Then the link's filters are cleared once (the string may no longer
 * pass them), then hidden strings are shown once (only the Hidden list has them). Only then is
 * the string reported missing. A string found this way is then searched by its key; when that
 * search does not find it (a legacy HTML string's shown key is not the one stored), the whole
 * list shows with the string open. Each of these reads at most LINKED_SEGMENT_SEEK_MAX_ROWS rows.
 */
export function nextLinkedSegmentSeekStep(input: {
  ready: boolean;
  found: boolean;
  hasMore: boolean;
  /** The search is still the link's value. */
  searchingLink: boolean;
  filtered: boolean;
  clearedFilters: boolean;
  triedHidden: boolean;
}): LinkedSegmentSeekStep {
  if (!input.ready) return "wait";
  if (input.found) return "found";
  if (input.hasMore) return "load_next";
  if (input.searchingLink) return "drop_key_search";
  // The Hidden list is the last place to look. It counts as filtered, so this comes first.
  if (input.triedHidden) return "not_found";
  if (input.filtered && !input.clearedFilters) return "clear_filters";
  return "show_hidden";
}

/** The part of the advanced filter that is a scope, not a filter: a key job's strings. */
function scopeOnly(
  advanced: ContentEditorAdvancedQueueFilter | undefined,
): ContentEditorAdvancedQueueFilter | undefined {
  return advanced?.jobId ? { jobId: advanced.jobId } : undefined;
}

/** Whether a search, a quick filter or an advanced filter (beyond a job's scope) narrows the list. */
export function isLinkedSegmentListFiltered(input: {
  queueFilter: ContentEditorQueueFilter;
  search: string;
  queueFilterQualifier?: string;
  queueAdvanced?: ContentEditorAdvancedQueueFilter;
}) {
  return (
    input.queueFilter !== "all" ||
    input.search.trim().length > 0 ||
    Boolean(input.queueFilterQualifier) ||
    serializeAdvancedQueueFilter(input.queueAdvanced) !==
      serializeAdvancedQueueFilter(scopeOnly(input.queueAdvanced))
  );
}

function filterSignature(input: {
  queueFilter: ContentEditorQueueFilter;
  search: string;
  queueFilterQualifier?: string;
  queueAdvanced?: ContentEditorAdvancedQueueFilter;
}) {
  return [
    input.queueFilter,
    input.search.trim(),
    input.queueFilterQualifier ?? "",
    serializeAdvancedQueueFilter(input.queueAdvanced) ?? "",
  ].join("\0");
}

type SeekState = {
  identity: string;
  done: boolean;
  droppedLinkSearch: boolean;
  /** The key a string found in the whole list is being searched by, to show it alone. */
  confirmingKey: string | null;
  /** Its key search did not find it: it opens in the whole list. */
  keySearchFailed: boolean;
  clearedFilters: boolean;
  triedHidden: boolean;
  /** The filters the seek expects; another value means the person changed them, which ends it. */
  signature: string | null;
};

/** Where opening a link stands: still looking, or done with the key of the string it opened. */
export type LinkedSegmentSeekResult = {
  /** True once the string was found, reported missing, or the person changed the filters. */
  settled: boolean;
  /** The key of the string the link opened; null until found, and when it was not. */
  foundKey: string | null;
  /** The search the link left: the found key, or empty when the string shows in the whole list. */
  linkSearch: string;
};

const IDLE_RESULT: LinkedSegmentSeekResult = { settled: true, foundKey: null, linkSearch: "" };

/**
 * Opens the string a link names wherever it is: reads later pages until it is loaded (the
 * hydrator then selects it and the list scrolls to it), drops the search and clears the link's
 * filters when they hide it, and says so when it is gone. Once found, the search is the string's
 * key, so the list shows that string alone; when it is gone the whole file shows.
 */
export function useContentEditorLinkedSegmentSeek(input: {
  /** The key or id from the link's `segment` parameter; null when no link is being opened. */
  linkKey: string | null;
  failures: ContentEditorFailures;
  /** Changes when another file or locale is opened, which starts a new seek. */
  scopeIdentity: string;
  /** The rows loaded so far, as the queue pages hold them. */
  segments: readonly { key: string; externalStringId: string }[] | undefined;
  /** The list has its current filters' rows and is not reading a page. */
  ready: boolean;
  hasMore: boolean;
  /** Reads the next page for the seek alone: without the translations a shown page carries. */
  loadNextPage: () => boolean;
  queueFilter: ContentEditorQueueFilter;
  search: string;
  queueFilterQualifier?: string;
  queueAdvanced?: ContentEditorAdvancedQueueFilter;
  setQueueFilter: Dispatch<SetStateAction<ContentEditorQueueFilter>>;
  setSearch: Dispatch<SetStateAction<string>>;
  setQueueFilterQualifier: Dispatch<SetStateAction<string | undefined>>;
  setQueueAdvanced: Dispatch<SetStateAction<ContentEditorAdvancedQueueFilter | undefined>>;
}): LinkedSegmentSeekResult {
  const intl = useIntl();
  const identity = `${input.scopeIdentity}\0${input.linkKey ?? ""}`;
  const stateRef = useRef<SeekState | null>(null);
  if (stateRef.current?.identity !== identity) {
    stateRef.current = {
      identity,
      done: !input.linkKey,
      droppedLinkSearch: false,
      confirmingKey: null,
      keySearchFailed: false,
      clearedFilters: false,
      triedHidden: false,
      signature: null,
    };
  }
  const [result, setResult] = useState<{ identity: string; value: LinkedSegmentSeekResult }>({
    identity: "",
    value: IDLE_RESULT,
  });

  const {
    linkKey,
    failures,
    segments,
    ready,
    hasMore,
    loadNextPage,
    queueFilter,
    search,
    queueFilterQualifier,
    queueAdvanced,
    setQueueFilter,
    setSearch,
    setQueueFilterQualifier,
    setQueueAdvanced,
  } = input;

  useEffect(() => {
    const state = stateRef.current;
    if (!state || state.done || !linkKey) return;

    const settle = (foundKey: string | null, linkSearch: string) => {
      state.done = true;
      setResult({ identity, value: { settled: true, foundKey, linkSearch } });
    };
    const tellFound = () => {
      if (state.triedHidden) {
        failures.results.tellOnPage(
          intl.formatMessage(projectFileCatWorkspaceMessages.linkedStringHidden),
        );
      } else if (state.clearedFilters) {
        failures.results.tellOnPage(
          intl.formatMessage(projectFileCatWorkspaceMessages.linkedStringFilterCleared),
        );
      }
    };

    const filters = { queueFilter, search, queueFilterQualifier, queueAdvanced };
    const signature = filterSignature(filters);
    if (state.signature === null) {
      state.signature = signature;
    } else if (state.signature !== signature) {
      // The person picked another filter or typed a search while the link was being opened.
      settle(null, "");
      return;
    }

    // A link names a string by key, or by id as the hydrator matches it.
    const row = segments?.find((item) => item.key === linkKey || item.externalStringId === linkKey);
    // Each view of the list is read up to a bound; a filter change starts a new view from its
    // first page. Past the bound the seek treats the view as read to its end.
    const canReadMore = hasMore && (segments?.length ?? 0) < LINKED_SEGMENT_SEEK_MAX_ROWS;

    if (state.confirmingKey !== null) {
      // The string was found in the whole list; is it found by its key too?
      if (!ready) return;
      if (row) {
        settle(state.confirmingKey, state.confirmingKey);
        tellFound();
        return;
      }
      if (canReadMore) {
        loadNextPage();
        return;
      }
      // Its shown key is not one the search finds: read the whole list again and open it there.
      state.confirmingKey = null;
      state.keySearchFailed = true;
      state.signature = filterSignature({ ...filters, search: "" });
      setSearch("");
      return;
    }

    const step = nextLinkedSegmentSeekStep({
      ready,
      found: Boolean(row),
      hasMore: canReadMore,
      searchingLink: !state.droppedLinkSearch && search.trim() === linkKey.trim(),
      filtered: isLinkedSegmentListFiltered(filters),
      clearedFilters: state.clearedFilters,
      // The string was found in this list before its key search missed it: when reading the
      // list again does not reach it, it is not behind another filter. Report it missing.
      triedHidden: state.triedHidden || state.keySearchFailed,
    });

    switch (step) {
      case "wait":
        return;
      case "found": {
        if (!row) return;
        if (search.trim() === row.key || state.keySearchFailed) {
          settle(row.key, search.trim());
          tellFound();
          return;
        }
        // Found by id or in the whole list: search for its key, so the list shows it alone.
        state.confirmingKey = row.key;
        state.signature = filterSignature({ ...filters, search: row.key });
        setSearch(row.key);
        return;
      }
      case "load_next":
        loadNextPage();
        return;
      case "drop_key_search":
        state.droppedLinkSearch = true;
        state.signature = filterSignature({ ...filters, search: "" });
        setSearch("");
        return;
      case "clear_filters": {
        state.clearedFilters = true;
        const scope = scopeOnly(queueAdvanced);
        state.signature = filterSignature({
          queueFilter: "all",
          search: "",
          queueFilterQualifier: undefined,
          queueAdvanced: scope,
        });
        setQueueFilter("all");
        setSearch("");
        setQueueFilterQualifier(undefined);
        setQueueAdvanced(scope);
        return;
      }
      case "show_hidden": {
        state.triedHidden = true;
        const hidden: ContentEditorAdvancedQueueFilter = {
          ...scopeOnly(queueAdvanced),
          visibility: "hidden",
        };
        state.signature = filterSignature({
          queueFilter: "all",
          search: "",
          queueFilterQualifier: undefined,
          queueAdvanced: hidden,
        });
        setQueueFilter("all");
        setSearch("");
        setQueueFilterQualifier(undefined);
        setQueueAdvanced(hidden);
        return;
      }
      case "not_found": {
        settle(null, "");
        // Leave the full list, not the empty Hidden list the last try left.
        if (state.triedHidden) setQueueAdvanced(scopeOnly(queueAdvanced));
        failures.showOnPage({
          title: intl.formatMessage(projectFileCatWorkspaceMessages.linkedStringNotOpened),
          reason: intl.formatMessage(projectFileCatWorkspaceMessages.linkedStringNotFound),
        });
        return;
      }
    }
  }, [
    failures,
    hasMore,
    intl,
    linkKey,
    loadNextPage,
    queueAdvanced,
    queueFilter,
    queueFilterQualifier,
    ready,
    search,
    segments,
    setQueueAdvanced,
    setQueueFilter,
    setQueueFilterQualifier,
    setSearch,
    identity,
  ]);

  if (!linkKey) return IDLE_RESULT;
  if (result.identity === identity) return result.value;
  return { settled: false, foundKey: null, linkSearch: "" };
}
