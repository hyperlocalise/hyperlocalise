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
import { useQueries } from "@tanstack/react-query";
import { useMemo, useRef } from "react";

import type { ContentEditorNearbyStrings } from "@/components/content-editor/shared/dependencies";
import { tmBestMatchChunks } from "@/components/content-editor/side-by-side/use-tm-best-matches";
import type { CatNearbyStringsResponse } from "@/lib/go-svc/go-svc-cat-api";
import {
  contentEditorWorkspaceQueueAdvancedParam,
  contentEditorWorkspaceQueueFilterQualifierParam,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import {
  contentEditorWorkspaceQueueFilterParam,
  contentEditorWorkspaceQueueSortParam,
  contentEditorWorkspaceSearchParam,
} from "@/lib/projects/content-editor/content-editor-workspace-query-params";
import type {
  NearbyString,
  NearbyStrings,
} from "@/packages/content-editor/browsing-strings/nearby-strings";
import { isContentEditorQueueFiltered } from "@/packages/content-editor/filtering-strings/no-strings";
import { buildCatSegmentShareUrl } from "@/packages/strings/describing-strings/share-link";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { useContentEditorWorkspace } from "./content-editor-workspace-context";
import { readViewInputs } from "./views/content-editor-workspace-view-model";

const STATUS = {
  untranslated: "pending",
  translated: "needs_review",
  approved: "reviewed",
} as const;

/** Someone may translate a nearby string meanwhile. It is context, so it need not be live. */
const KEPT_MS = 60_000;

type Known = {
  key: string;
  strings: Map<string, NearbyString>;
  around: Map<string, { before: string[]; after: string[] }>;
  merged: WeakSet<object>;
  version: number;
};

function merge(known: Known, answer: CatNearbyStringsResponse) {
  for (const nearby of answer.nearby) {
    known.strings.set(nearby.externalStringId, {
      id: nearby.externalStringId,
      key: nearby.key,
      sourceText: nearby.sourceText,
      targetText: nearby.targetText,
      status: STATUS[nearby.targetStatus],
      isHidden: nearby.isHidden ?? false,
    });
  }
  for (const { externalStringId, before, after } of answer.strings) {
    known.around.set(externalStringId, { before, after });
  }
  known.version += 1;
}

/** The address of a string in its whole file: the filters that leave it out are dropped. */
export function nearbyStringUrl(baseUrl: string, nearby: Pick<NearbyString, "id" | "key">) {
  const url = new URL(baseUrl);
  for (const name of [
    contentEditorWorkspaceQueueFilterParam,
    contentEditorWorkspaceQueueFilterQualifierParam,
    contentEditorWorkspaceQueueAdvancedParam,
    contentEditorWorkspaceQueueSortParam,
    contentEditorWorkspaceSearchParam,
  ]) {
    url.searchParams.delete(name);
  }
  return buildCatSegmentShareUrl({
    baseUrl: url.toString(),
    segmentId: nearby.id,
    segmentKey: nearby.key,
  });
}

/**
 * The strings before and after each loaded string, one request per 50 strings. Each string is asked
 * for once per list, so a saved string that leaves the list loads nothing again. Strings whose
 * request failed show none.
 */
export function useNearbyStrings({
  source,
  filters,
  segments,
  enabled,
}: {
  /** Undefined where the list can't load nearby strings. */
  source: ContentEditorNearbyStrings | undefined;
  /** What narrows the list. Another filter reads the strings again, as they may have changed. */
  filters: unknown;
  segments: readonly Pick<ContentEditorSegment, "id" | "sourceText" | "contentKind">[];
  enabled: boolean;
}): Pick<NearbyStrings, "strings" | "around"> | undefined {
  const scope = source?.scope ?? [];
  const key = JSON.stringify([scope, filters]);
  const knownRef = useRef<Known | null>(null);
  if (knownRef.current?.key !== key) {
    knownRef.current = {
      key,
      strings: new Map(),
      around: new Map(),
      merged: new WeakSet(),
      version: 0,
    };
  }
  const known = knownRef.current;

  const active = enabled && source !== undefined;
  const chunks = active
    ? tmBestMatchChunks(segments, (id) => known.around.has(id)).map((chunk) =>
        chunk.map(({ id }) => id),
      )
    : [];
  const results = useQueries({
    queries: chunks.map((segmentIds) => ({
      queryKey: ["content-editor-nearby-strings", ...scope, segmentIds],
      queryFn: ({ signal }: { signal: AbortSignal }) => source!.load(segmentIds, signal),
      // They are a help, not the work: strings whose request fails show none.
      retry: false,
      staleTime: KEPT_MS,
    })),
  });

  // Kept per string, so that rows keep their nearby strings while others load.
  for (const { data } of results) {
    if (!data || known.merged.has(data)) continue;
    known.merged.add(data);
    merge(known, data);
  }

  const { version } = known;
  return useMemo(
    () =>
      active && version > 0
        ? { strings: new Map(known.strings), around: new Map(known.around) }
        : undefined,
    [active, known, version],
  );
}

/**
 * The nearby strings of the open list, or undefined while nothing narrows it: the whole file shows
 * every string beside its neighbours already. Call it only in an observer.
 */
export function useNearbyStringsOfList(): NearbyStrings | undefined {
  const store = useContentEditorWorkspace();
  const inputs = readViewInputs(store);
  const { queueAdvanced } = inputs;
  const jobId = queueAdvanced?.jobId;
  const isNarrowed =
    Boolean(jobId) ||
    isContentEditorQueueFiltered({
      queueFilter: inputs.queueFilter ?? "all",
      search: inputs.queueSearch ?? "",
      queueFilterQualifier: inputs.queueFilterQualifier,
      queueAdvanced,
      tagsShown: false,
    });
  const nearby = useNearbyStrings({
    source: inputs.dependencies.services?.nearbyStrings,
    filters: [inputs.queueFilter, inputs.queueSearch, inputs.queueFilterQualifier, queueAdvanced],
    segments: inputs.queueSegments,
    enabled: store.ui.showNearbyStrings && isNarrowed,
  });
  return useMemo(
    () =>
      nearby && {
        ...nearby,
        // A task of some strings lists only those, so it could not open the others.
        linkTo: jobId ? undefined : (string) => nearbyStringUrl(window.location.href, string),
      },
    [jobId, nearby],
  );
}
