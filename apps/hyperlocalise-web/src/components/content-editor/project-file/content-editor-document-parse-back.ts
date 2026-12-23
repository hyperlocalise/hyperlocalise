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
import type {
  CatDocumentParseBackResponse,
  CatDocumentUnmapped,
} from "@/lib/go-svc/go-svc-cat-document.types";
import { ContentEditorStaleTranslationError } from "@/components/content-editor/shared/content-editor-stale-translation-error";
import {
  inferSupportedTranslationFileFormat,
  type SupportedTranslationFileFormat,
} from "@/lib/translation/file-formats";

const DOCUMENT_DRAFT_SAVE_CONCURRENCY = 4;

const PARSE_BACK_FORMATS: ReadonlySet<SupportedTranslationFileFormat> = new Set([
  "markdown",
  "mdx",
  "html",
  "txt",
]);

export function isParseBackDocumentPath(sourcePath: string) {
  const format = inferSupportedTranslationFileFormat(sourcePath);
  return format !== null && PARSE_BACK_FORMATS.has(format);
}

export type DocumentParseBackResult = {
  saved: number;
  failed: { key: string; message: string }[];
  unmapped: CatDocumentUnmapped[];
  /** Paragraphs not saved because someone else changed them. */
  conflicts: number;
};

/**
 * Saves each segment the edited document changed as a draft. A failed save, for example one
 * blocked by QA, is reported with the edits that did not map to a segment. One refused because
 * the string has a newer translation counts as a conflict.
 */
export async function saveDocumentParseBackDrafts(input: {
  parsed: CatDocumentParseBackResponse;
  saveDraft: (
    externalStringId: string,
    targetText: string,
    baseVersion?: number,
  ) => Promise<unknown>;
}): Promise<DocumentParseBackResult> {
  const { changes, unmapped, conflicts = [] } = input.parsed;
  const result: DocumentParseBackResult = {
    saved: 0,
    failed: [],
    unmapped,
    conflicts: conflicts.length,
  };
  for (let start = 0; start < changes.length; start += DOCUMENT_DRAFT_SAVE_CONCURRENCY) {
    const batch = changes.slice(start, start + DOCUMENT_DRAFT_SAVE_CONCURRENCY);
    const outcomes = await Promise.allSettled(
      batch.map((change) =>
        input.saveDraft(change.externalStringId, change.targetText, change.baseVersion),
      ),
    );
    outcomes.forEach((outcome, index) => {
      if (outcome.status === "fulfilled") {
        result.saved += 1;
        return;
      }
      if (outcome.reason instanceof ContentEditorStaleTranslationError) {
        result.conflicts += 1;
        return;
      }
      result.failed.push({
        key: batch[index]!.key,
        message: outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason),
      });
    });
  }
  return result;
}
