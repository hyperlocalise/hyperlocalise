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
import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import type { ContentEditorQueueFilter } from "@/components/content-editor/queue/content-editor-queue-filter";
import {
  serializeAdvancedQueueFilter,
  type ContentEditorAdvancedQueueFilter,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";

import { projectFileCatWorkspaceMessages } from "./project-file-content-editor-workspace.messages";

/** What opening a link to a string does next, from what the list has loaded so far. */
export type LinkedSegmentSeekStep =
  | "wait"
  | "found"
  | "load_next"
  | "clear_filters"
  | "show_hidden"
  | "not_found";

/**
 * A link names a string by key and opens with that key in the search box, so the list shows
 * that string alone. The editor reads the list a page at a time, so the string is
 * found by reading pages until it shows up. When the whole list has been read without it, the
 * link's filters are cleared once (the string may no longer pass them), then hidden strings are
 * shown once (only the Hidden list has them). Only then is the string reported missing.
 */
export function nextLinkedSegmentSeekStep(input: {
  ready: boolean;
  found: boolean;
  hasMore: boolean;
  filtered: boolean;
  clearedFilters: boolean;
  triedHidden: boolean;
}): LinkedSegmentSeekStep {
  if (!input.ready) return "wait";
  if (input.found) return "found";
  if (input.hasMore) return "load_next";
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

/**
 * Whether a search, a quick filter or an advanced filter (beyond a job's scope) narrows the list.
 * The link's own search for its string's key does not count.
 */
export function isLinkedSegmentListFiltered(input: {
  queueFilter: ContentEditorQueueFilter;
  search: string;
  linkSearch?: string | null;
  queueFilterQualifier?: string;
  queueAdvanced?: ContentEditorAdvancedQueueFilter;
}) {
  const search = input.search.trim();
  return (
    input.queueFilter !== "all" ||
    (search.length > 0 && search !== input.linkSearch?.trim()) ||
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
  clearedFilters: boolean;
  triedHidden: boolean;
  /** The filters the seek expects; another value means the person changed them, which ends it. */
  signature: string | null;
};

/**
 * Opens the string a link names wherever it is: reads later pages until it is loaded (the
 * hydrator then selects it and the list scrolls to it), clears the link's filters when they hide
 * it, and says so when it is gone. The search keeps the string's key, so the list shows that
 * string alone; when it is gone the whole file shows.
 */
export function useContentEditorLinkedSegmentSeek(input: {
  /** The key or id from the link's `segment` parameter; null when no link is being opened. */
  linkKey: string | null;
  /** Changes when another file or locale is opened, which starts a new seek. */
  scopeIdentity: string;
  /** The rows loaded so far, as the queue pages hold them. */
  segments: readonly { key: string; externalStringId: string }[] | undefined;
  /** The list has its current filters' rows and is not reading a page. */
  ready: boolean;
  hasMore: boolean;
  loadNextPage: () => boolean;
  queueFilter: ContentEditorQueueFilter;
  search: string;
  queueFilterQualifier?: string;
  queueAdvanced?: ContentEditorAdvancedQueueFilter;
  setQueueFilter: Dispatch<SetStateAction<ContentEditorQueueFilter>>;
  setSearch: Dispatch<SetStateAction<string>>;
  setQueueFilterQualifier: Dispatch<SetStateAction<string | undefined>>;
  setQueueAdvanced: Dispatch<SetStateAction<ContentEditorAdvancedQueueFilter | undefined>>;
}) {
  const intl = useIntl();
  const identity = `${input.scopeIdentity}\0${input.linkKey ?? ""}`;
  const stateRef = useRef<SeekState | null>(null);
  if (stateRef.current?.identity !== identity) {
    stateRef.current = {
      identity,
      done: !input.linkKey,
      clearedFilters: false,
      triedHidden: false,
      signature: null,
    };
  }

  const {
    linkKey,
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

    const filters = { queueFilter, search, queueFilterQualifier, queueAdvanced };
    const signature = filterSignature(filters);
    if (state.signature === null) {
      state.signature = signature;
    } else if (state.signature !== signature) {
      // The person picked another filter or typed a search while the link was being opened.
      state.done = true;
      return;
    }

    const step = nextLinkedSegmentSeekStep({
      ready,
      // A link names a string by key, or by id as the hydrator matches it.
      found: Boolean(
        segments?.some((row) => row.key === linkKey || row.externalStringId === linkKey),
      ),
      hasMore,
      filtered: isLinkedSegmentListFiltered({ ...filters, linkSearch: linkKey }),
      clearedFilters: state.clearedFilters,
      triedHidden: state.triedHidden,
    });

    switch (step) {
      case "wait":
        return;
      case "found":
        state.done = true;
        if (state.triedHidden) {
          toast.info(intl.formatMessage(projectFileCatWorkspaceMessages.linkedStringHidden));
        } else if (state.clearedFilters) {
          toast.info(intl.formatMessage(projectFileCatWorkspaceMessages.linkedStringFilterCleared));
        }
        return;
      case "load_next":
        loadNextPage();
        return;
      case "clear_filters": {
        state.clearedFilters = true;
        const scope = scopeOnly(queueAdvanced);
        state.signature = filterSignature({
          queueFilter: "all",
          search: linkKey,
          queueFilterQualifier: undefined,
          queueAdvanced: scope,
        });
        setQueueFilter("all");
        setSearch(linkKey);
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
          search: linkKey,
          queueFilterQualifier: undefined,
          queueAdvanced: hidden,
        });
        setQueueFilter("all");
        setSearch(linkKey);
        setQueueFilterQualifier(undefined);
        setQueueAdvanced(hidden);
        return;
      }
      case "not_found": {
        state.done = true;
        // Leave the full list, not the empty Hidden list the last try left.
        setSearch("");
        setQueueAdvanced(scopeOnly(queueAdvanced));
        toast.error(intl.formatMessage(projectFileCatWorkspaceMessages.linkedStringNotFound));
        return;
      }
    }
  }, [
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
}
