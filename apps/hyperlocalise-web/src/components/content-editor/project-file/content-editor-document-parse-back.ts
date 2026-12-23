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

/** How often a copy is written again because someone saved while it was being stored. */
const MAX_COPY_REWRITES = 3;

/**
 * Stores the document's copy, then the strings it changes. The copy goes first: a string saved
 * after it is what makes the download use the strings.
 *
 * Someone may save a string between the comparison and the upload. Their text is then newer than
 * the comparison but older than the copy, and the download would show the copy. So the document
 * is compared again, and the copy is written again with their text.
 */
export async function saveDocumentCopyAndDrafts(input: {
  text: string;
  parsed: CatDocumentParseBackResponse;
  /** Compares the same text with the strings as they are now, without keeping the person's. */
  compareAgain?: () => Promise<CatDocumentParseBackResponse>;
  uploadCopy: (text: string) => Promise<unknown>;
  saveDraft: Parameters<typeof saveDocumentParseBackDrafts>[0]["saveDraft"];
}): Promise<DocumentParseBackResult> {
  let copy = input.parsed.content || input.text;
  await input.uploadCopy(copy);
  const result = await saveDocumentParseBackDrafts(input);
  for (let rewrites = 0; input.compareAgain && rewrites < MAX_COPY_REWRITES; rewrites += 1) {
    const latest = (await input.compareAgain()).content || input.text;
    if (latest === copy) break;
    copy = latest;
    await input.uploadCopy(copy);
  }
  return result;
}
