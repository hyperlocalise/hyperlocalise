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

import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import type { CatTmBestMatchesResponse } from "@/lib/go-svc/go-svc-cat-api";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";

/** go-svc scores at most this many strings per request (`editorCatTmBestMatchMaxSegments`). */
export const TM_BEST_MATCHES_CHUNK_SIZE = 50;

type TmBestMatchSegment = Pick<ContentEditorSegment, "id" | "sourceText" | "contentKind">;

function isMediaSegment(segment: Pick<ContentEditorSegment, "contentKind">): boolean {
  return (
    segment.contentKind === "image_file" ||
    segment.contentKind === "image_url" ||
    segment.contentKind === "video_file" ||
    segment.contentKind === "video_url"
  );
}

/**
 * Splits loaded segments into requests of up to 50 text strings, skipping media segments,
 * blank source strings, and segments already scored.
 */
export function tmBestMatchChunks<T extends TmBestMatchSegment>(
  segments: readonly T[],
  isScored: (segmentId: string) => boolean = () => false,
): T[][] {
  const texts = segments.filter(
    (segment) => !isMediaSegment(segment) && segment.sourceText.trim() && !isScored(segment.id),
  );
  const chunks: T[][] = [];
  for (let start = 0; start < texts.length; start += TM_BEST_MATCHES_CHUNK_SIZE) {
    chunks.push(texts.slice(start, start + TM_BEST_MATCHES_CHUNK_SIZE));
  }
  return chunks;
}

/** Scores already fetched for one language pair; `null` is a string with no match. */
type ScoreCache = {
  key: string;
  scores: Map<string, number | null>;
  merged: WeakSet<object>;
  version: number;
};

/**
 * Best translation memory match % for loaded grid rows, one request per 50 strings rather
 * than one per row. Each string is scored once per language pair: later requests ask only
 * for strings with no score yet. Rows without a match, and failed requests, stay blank.
 */
export function useTmBestMatches({
  client,
  organizationSlug,
  projectId,
  sourceLocale,
  targetLocale,
  segments,
  enabled,
}: {
  client: GoSvcClient | null;
  organizationSlug: string | null | undefined;
  projectId: string | null | undefined;
  sourceLocale: string | null | undefined;
  targetLocale: string | null | undefined;
  segments: readonly TmBestMatchSegment[];
  enabled: boolean;
}): ReadonlyMap<string, number> {
  const cacheKey = [
    organizationSlug ?? "",
    projectId ?? "",
    sourceLocale ?? "",
    targetLocale ?? "",
  ].join("\0");
  const cacheRef = useRef<ScoreCache | null>(null);
  if (cacheRef.current?.key !== cacheKey) {
    cacheRef.current = { key: cacheKey, scores: new Map(), merged: new WeakSet(), version: 0 };
  }
  const cache = cacheRef.current;

  const active = Boolean(
    enabled && client && organizationSlug && projectId && sourceLocale && targetLocale,
  );
  const chunks = active ? tmBestMatchChunks(segments, (id) => cache.scores.has(id)) : [];

  const results = useQueries({
    queries: chunks.map((chunk) => ({
      queryKey: [
        "cat-tm-best-matches",
        organizationSlug ?? "",
        projectId ?? "",
        sourceLocale ?? "",
        targetLocale ?? "",
        chunk.map((segment) => segment.id),
      ] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        client!.cat.tmBestMatches(
          organizationSlug!,
          projectId!,
          {
            sourceLocale: sourceLocale!,
            targetLocale: targetLocale!,
            segments: chunk.map((segment) => ({
              externalStringId: segment.id,
              sourceText: segment.sourceText,
            })),
          },
          { signal },
        ),
      // The column is a hint: a page that fails (e.g. 403 for vendors) stays blank.
      retry: false,
      staleTime: 60_000,
    })),
  });

  // Move each answered chunk into the per-string cache once per response. The next render
  // leaves those strings out, so their chunk's query is dropped.
  results.forEach((result, index) => {
    const data: CatTmBestMatchesResponse | undefined = result.data;
    if (!data || cache.merged.has(data)) {
      return;
    }
    cache.merged.add(data);
    for (const segment of chunks[index] ?? []) {
      cache.scores.set(segment.id, null);
    }
    for (const match of data.matches) {
      cache.scores.set(match.externalStringId, match.matchPercent);
    }
    cache.version += 1;
  });

  const { version } = cache;
  return useMemo(() => {
    if (version === 0) {
      return EMPTY_MATCH_MAP;
    }
    const byId = new Map<string, number>();
    for (const [id, percent] of cache.scores) {
      if (percent !== null) {
        byId.set(id, percent);
      }
    }
    return byId;
  }, [cache, version]);
}

const EMPTY_MATCH_MAP: ReadonlyMap<string, number> = new Map();
