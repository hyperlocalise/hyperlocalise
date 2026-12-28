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
import { useQueries, type QueryClient } from "@tanstack/react-query";
import { useMemo, useRef } from "react";

import { tmBestMatchChunks } from "@/components/content-editor/side-by-side/use-tm-best-matches";
import type { ContentEditorStringScreenshots } from "@/components/content-editor/shared/dependencies";
import type { CatStringScreenshotsResponse } from "@/lib/go-svc/go-svc-cat-api";
import type { StringScreenshot } from "@/packages/content-editor/previewing-strings/string-screenshot-thumbnail";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

const QUERY_KEY = "content-editor-string-screenshots";

/**
 * go-svc signs links for an hour. An answer can bring a link that is up to LINK_KEPT_MS old and then
 * stands for REFRESH_MS, so both together must stay under the hour.
 */
const LINK_KEPT_MS = 25 * 60_000;
const REFRESH_MS = 30 * 60_000;

const NONE: ReadonlyMap<string, StringScreenshot> = new Map();

type Known = {
  key: string;
  screenshots: Map<string, StringScreenshot>;
  /** The first link of each picture. Every answer has new ones, which would load it again. */
  links: Map<string, { url: string; since: number }>;
  merged: WeakSet<object>;
  version: number;
};

/** Reads the screenshots again, for after one was added to a string. */
export function refreshStringScreenshots(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: [QUERY_KEY] });
}

function merge(
  known: Known,
  segmentIds: string[],
  answer: CatStringScreenshotsResponse,
  answeredAt: number,
) {
  for (const { id, imageUrl } of answer.screenshots) {
    const link = known.links.get(id);
    if (!link || answeredAt - link.since >= LINK_KEPT_MS) {
      known.links.set(id, { url: imageUrl, since: answeredAt });
    }
  }
  const pictures = new Map(answer.screenshots.map((picture) => [picture.id, picture]));
  for (const id of segmentIds) known.screenshots.delete(id);
  for (const { externalStringId, screenshotId, marker, count } of answer.strings) {
    const picture = pictures.get(screenshotId);
    if (!picture) continue;
    known.screenshots.set(externalStringId, {
      id: screenshotId,
      name: picture.name,
      imageUrl: known.links.get(screenshotId)?.url ?? picture.imageUrl,
      marker,
      count,
    });
  }
  known.version += 1;
}

/**
 * The first screenshot of each loaded string, one request per 50 strings rather than one per row.
 * Strings without a screenshot, and those whose request failed, are left out.
 */
export function useStringScreenshots({
  source,
  segments,
  enabled,
}: {
  /** Undefined where the list can't load screenshots. */
  source: ContentEditorStringScreenshots | undefined;
  segments: readonly Pick<ContentEditorSegment, "id" | "sourceText" | "contentKind">[];
  enabled: boolean;
}): ReadonlyMap<string, StringScreenshot> {
  const scope = source?.scope ?? [];
  const key = JSON.stringify(scope);
  const knownRef = useRef<Known | null>(null);
  if (knownRef.current?.key !== key) {
    knownRef.current = {
      key,
      screenshots: new Map(),
      links: new Map(),
      merged: new WeakSet(),
      version: 0,
    };
  }
  const known = knownRef.current;

  const chunks =
    enabled && source ? tmBestMatchChunks(segments).map((chunk) => chunk.map(({ id }) => id)) : [];
  const results = useQueries({
    queries: chunks.map((segmentIds) => ({
      queryKey: [QUERY_KEY, ...scope, segmentIds],
      queryFn: ({ signal }: { signal: AbortSignal }) => source!.load(segmentIds, signal),
      // The column is a hint: strings whose request fails stay blank.
      retry: false,
      staleTime: REFRESH_MS,
      refetchInterval: REFRESH_MS,
    })),
  });

  // Kept per string, so that rows keep their picture while a chunk that grew loads again.
  results.forEach(({ data, dataUpdatedAt }, index) => {
    if (!data || known.merged.has(data)) return;
    known.merged.add(data);
    merge(known, chunks[index] ?? [], data, dataUpdatedAt);
  });

  const { version } = known;
  return useMemo(() => (version === 0 ? NONE : new Map(known.screenshots)), [known, version]);
}
