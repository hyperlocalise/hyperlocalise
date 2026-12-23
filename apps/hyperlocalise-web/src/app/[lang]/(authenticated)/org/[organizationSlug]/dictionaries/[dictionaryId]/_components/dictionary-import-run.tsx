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
import { FormattedMessage, useIntl } from "react-intl";

import { OperationProgress } from "@/components/ui/operation-progress";
import { useBulkRun } from "@/hooks/use-bulk-run";

import type { DictionaryImportSummary } from "../store/dictionary-detail-store";
import { dictionaryImportMessages as messages } from "./dictionary-import.messages";
import {
  mergeImportResults,
  type DictionaryImportChunk,
  type DictionaryImportChunkResult,
} from "./dictionary-word-input";

/** Sends one chunk of words. */
export type DictionaryImportRunner = (
  chunk: DictionaryImportChunk,
  options: { dryRun: boolean },
) => Promise<DictionaryImportChunkResult>;

function countWords(chunks: readonly DictionaryImportChunk[]) {
  return chunks.reduce((sum, chunk) => sum + chunk.lines.length, 0);
}

/**
 * Saves pasted or uploaded words chunk by chunk, counting words rather than requests. Words saved
 * before a failure or a stop stay in the dictionary, and the server skips them the next time.
 */
export function useDictionaryImportRun() {
  const intl = useIntl();
  const importRun = useBulkRun<"import">();

  const save = async (
    chunks: readonly DictionaryImportChunk[],
    run: DictionaryImportRunner,
    fallbackMessage: string,
  ): Promise<{
    summary: DictionaryImportSummary;
    /** Null when every word was sent. A stop is not an error. */
    unfinished: { message: string; isError: boolean } | null;
  }> => {
    const results: Parameters<typeof mergeImportResults>[0][number][] = [];
    const outcome = await importRun.run("import", {
      items: chunks,
      run: async ([chunk]) => {
        results.push({ chunk, result: await run(chunk, { dryRun: false }) });
      },
    });
    const summary = mergeImportResults(results);
    const count = summary.imported;
    if (outcome.failed.length > 0) {
      const error =
        outcome.firstError instanceof Error ? outcome.firstError.message : fallbackMessage;
      return {
        summary,
        unfinished: {
          isError: true,
          message:
            outcome.succeeded.length === 0
              ? error
              : intl.formatMessage(messages.importPartial, { count, error }),
        },
      };
    }
    return {
      summary,
      unfinished:
        outcome.skipped.length > 0
          ? { isError: false, message: intl.formatMessage(messages.importStopped, { count }) }
          : null,
    };
  };

  return { save, importRun };
}

export function DictionaryImportProgress({
  chunks,
  importRun,
}: {
  chunks: readonly DictionaryImportChunk[];
  importRun: ReturnType<typeof useDictionaryImportRun>["importRun"];
}) {
  if (!importRun.progress) return null;
  const total = countWords(chunks);
  return (
    <OperationProgress
      label={<FormattedMessage {...messages.addingWords} values={{ count: total }} />}
      // One request has no steps to count. Chunks run in order, so the first ones are the done ones.
      {...(chunks.length > 1
        ? {
            completed: countWords(chunks.slice(0, importRun.progress.completed)),
            total,
            onStop: importRun.stop,
            isStopping: importRun.isStopping,
          }
        : {})}
    />
  );
}
