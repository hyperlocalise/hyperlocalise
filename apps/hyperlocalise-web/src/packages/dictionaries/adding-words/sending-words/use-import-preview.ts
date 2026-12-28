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
import { useEffect, useEffectEvent, useState } from "react";

import type { DictionaryImportSummary } from "../dictionary-import-summary";
import {
  mergeImportResults,
  type DictionaryImportChunk,
  type DictionaryImportRunner,
} from "../dictionary-word-input";

async function previewChunks(
  chunks: readonly DictionaryImportChunk[],
  run: DictionaryImportRunner,
): Promise<DictionaryImportSummary> {
  const results = [];
  for (const chunk of chunks) {
    results.push({ chunk, result: await run(chunk, { dryRun: true }) });
  }
  return mergeImportResults(results);
}

/** Finds out what adding these words would do, without adding them. */
export function useImportPreview(
  chunks: readonly DictionaryImportChunk[],
  run: DictionaryImportRunner,
) {
  const [attempt, setAttempt] = useState(0);
  const [checked, setChecked] = useState<{
    words: string;
    attempt: number;
    /** Null when the words couldn't be checked. */
    summary: DictionaryImportSummary | null;
  } | null>(null);
  const words = JSON.stringify(chunks.map((chunk) => [chunk.locale, chunk.content]));
  const isEmpty = chunks.length === 0;
  const check = useEffectEvent(() => previewChunks(chunks, run));

  useEffect(() => {
    if (isEmpty) return;
    let current = true;
    const show = (summary: DictionaryImportSummary | null) => {
      if (current) setChecked({ words, attempt, summary });
    };
    check().then(show, () => show(null));
    return () => {
      current = false;
    };
  }, [words, isEmpty, attempt]);

  const last = !isEmpty && checked?.words === words ? checked : null;
  return {
    isChecking: !isEmpty && last?.attempt !== attempt,
    /** What was found last, also while the same words are checked again. */
    summary: last?.summary ?? undefined,
    failed: last !== null && last.summary === null,
    checkAgain: () => setAttempt((count) => count + 1),
  };
}
