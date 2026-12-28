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

import type { CatHowTranslatedListResponse } from "@/lib/go-svc/go-svc-cat-how-translated.types";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import type { TranslationOrigin } from "@/lib/projects/translations/translation-origin-rule";
import type { AiMarkState } from "@/packages/content-editor/explaining-translations/ai-mark";

/** go-svc answers for at most this many strings per request (`editorCatTargetsMaxSegments`). */
export const AI_MARKS_CHUNK_SIZE = 50;

/** A row's saved translation, as far as its mark goes. */
export type AiMarkRow = {
  segmentId: string;
  sourcePath: string;
  origin: TranslationOrigin | undefined;
  /** Goes up with every write of the translation, so its checks are read again. */
  version: number | undefined;
  /** A person approved it, so there is nothing left to check. */
  approved: boolean;
};

const checkKey = (row: AiMarkRow) => `${row.segmentId}:${row.version ?? 0}`;

/** Checks already read for one language; `true` is a translation with something to check. */
type CheckCache = {
  key: string;
  needsCheck: Map<string, boolean>;
  merged: WeakSet<object>;
};

/**
 * The AI mark of each loaded row. Who wrote a translation comes with it, so the mark shows at once;
 * whether there is something to check takes a request per 50 strings, for AI's own unapproved
 * texts only. A failed request leaves the mark without its sign.
 */
export function useAiMarks({
  client,
  organizationSlug,
  projectId,
  targetLocale,
  rows,
  enabled,
}: {
  client: GoSvcClient | null;
  organizationSlug: string | null | undefined;
  projectId: string | null | undefined;
  targetLocale: string | null | undefined;
  rows: readonly AiMarkRow[];
  enabled: boolean;
}): ReadonlyMap<string, AiMarkState> {
  const cacheKey = [organizationSlug ?? "", projectId ?? "", targetLocale ?? ""].join("\0");
  const cacheRef = useRef<CheckCache | null>(null);
  if (cacheRef.current?.key !== cacheKey) {
    cacheRef.current = { key: cacheKey, needsCheck: new Map(), merged: new WeakSet() };
  }
  const cache = cacheRef.current;

  const active = Boolean(enabled && client && organizationSlug && projectId && targetLocale);
  const unread = active
    ? rows.filter(
        (row) => row.origin === "machine" && !row.approved && !cache.needsCheck.has(checkKey(row)),
      )
    : [];
  const chunks: AiMarkRow[][] = [];
  for (let start = 0; start < unread.length; start += AI_MARKS_CHUNK_SIZE) {
    chunks.push(unread.slice(start, start + AI_MARKS_CHUNK_SIZE));
  }

  const results = useQueries({
    queries: chunks.map((chunk) => ({
      queryKey: [
        "content-editor-ai-marks",
        organizationSlug ?? "",
        projectId ?? "",
        targetLocale ?? "",
        chunk.map(checkKey),
      ] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        client!.cat.howTranslatedList(
          organizationSlug!,
          projectId!,
          {
            targetLocales: [targetLocale!],
            segments: chunk.map((row) => ({
              externalStringId: row.segmentId,
              sourcePath: row.sourcePath,
            })),
          },
          { signal },
        ),
      // The sign is a hint: the panel says what is wrong when it can't be read.
      retry: false,
      staleTime: 60_000,
    })),
  });

  // Move each answered chunk into the per-string cache once per response. The next render leaves
  // those strings out, so their chunk's query is dropped.
  results.forEach((result, index) => {
    const data: CatHowTranslatedListResponse | undefined = result.data;
    if (!data || cache.merged.has(data)) return;
    cache.merged.add(data);
    const toCheck = new Set(
      data.strings.filter(({ checks }) => checks.length > 0).map((row) => row.externalStringId),
    );
    for (const row of chunks[index] ?? []) {
      cache.needsCheck.set(checkKey(row), toCheck.has(row.segmentId));
    }
  });

  // Rows are drawn again only when a mark changes, not on every key press.
  const marks = active
    ? rows.flatMap((row): [string, AiMarkState][] => {
        if (row.origin === "machine_post_edited") return [[row.segmentId, "edited"]];
        if (row.origin !== "machine") return [];
        const check = !row.approved && cache.needsCheck.get(checkKey(row)) === true;
        return [[row.segmentId, check ? "check" : "plain"]];
      })
    : [];
  const signature = JSON.stringify(marks);
  return useMemo(() => new Map(JSON.parse(signature) as [string, AiMarkState][]), [signature]);
}
