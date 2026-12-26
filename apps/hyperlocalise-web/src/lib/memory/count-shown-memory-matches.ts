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
import type { ContentEditorTranslationMemoryMatch } from "@/packages/strings/describing-strings/string-types";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import type { MemorySuggestions } from "@/lib/go-svc/go-svc-memory-api";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import { createLogger } from "@/lib/log";

const logger = createLogger("memory-suggestions");

const COUNT_TIMEOUT_MS = 5_000;

/**
 * Counts the memory entries the content editor lists for a string, for the memory's Used column.
 * go-svc groups the counts and writes them about a minute later. It never fails the lookup, and
 * matches of a connected TMS have no entry here to count.
 */
export function countShownMemoryMatches(
  shownTo: Omit<MemorySuggestions, "entryIds">,
  matches: readonly Pick<ContentEditorTranslationMemoryMatch, "segmentRef">[],
  defer: (task: () => Promise<unknown>) => void = (task) => void task(),
) {
  const entryIds = matches.flatMap(({ segmentRef }) =>
    segmentRef?.kind === "native" ? [segmentRef.entryId] : [],
  );
  if (entryIds.length === 0) return;

  defer(async () => {
    try {
      await createGoSvcServerClient().memory.countSuggestions(
        { ...shownTo, entryIds },
        { signal: AbortSignal.timeout(COUNT_TIMEOUT_MS) },
      );
    } catch (error) {
      logger.warn(
        {
          projectId: shownTo.projectId,
          entries: entryIds.length,
          status: error instanceof GoSvcClientError ? error.status : null,
        },
        "memory suggestions not counted",
      );
    }
  });
}
