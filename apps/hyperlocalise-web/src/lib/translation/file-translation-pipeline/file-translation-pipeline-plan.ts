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
import { sourceContainsTerm } from "@/lib/glossary/validate-glossary-terms-in-translation";
import { glossaryTermsForTargetLocale } from "@/lib/glossary/validate-glossary-terms-in-translation";
import type { SandboxTranslationContext } from "@/lib/translation/domain";

/**
 * Pure planning rules for the queued file translation pipeline. See the "Architecture: file
 * translation at scale" document in Linear.
 */

/** Strings one chunk asks the model for. One Lambda invocation translates one chunk. */
export const FILE_TRANSLATION_PIPELINE_CHUNK_SIZE = 40;
/** Chunks a job keeps in the queue at once. Each settling chunk sends the next. */
export const FILE_TRANSLATION_PIPELINE_WINDOW = 8;
/** Progress events a job writes at most, across its languages. */
export const FILE_TRANSLATION_PIPELINE_PROGRESS_EVENTS = 300;
/**
 * A chunk sent this long ago without settling is sent again. Longer than the queue's 12-minute
 * visibility timeout, so a chunk waiting for its next delivery is not sent twice.
 */
export const FILE_TRANSLATION_PIPELINE_RESEND_AFTER_MS = 15 * 60_000;
/**
 * A round that settles no chunk for this long fails what is left. Three deliveries 12 minutes
 * apart take about 30 minutes, so this leaves room for a chunk's last delivery.
 */
export const FILE_TRANSLATION_PIPELINE_STALL_LIMIT_MS = 45 * 60_000;
/** How often the workflow wakes to check a round without being called. */
export const FILE_TRANSLATION_PIPELINE_CHECK_INTERVAL = "2m";
/** Rounds of model answers: the first, then one retry with feedback for answers sent back. */
export const FILE_TRANSLATION_PIPELINE_ROUNDS = 2;
/** Segments one review or persist step reads at once. */
export const FILE_TRANSLATION_PIPELINE_BATCH_SIZE = 500;
/** Feedback lines kept per language for the retry round's prompt. */
export const FILE_TRANSLATION_PIPELINE_MAX_FEEDBACK_LINES = 20;

/**
 * Key-value formats whose strings stand alone: the pipeline translates them string by string and
 * `hl run` writes the file from the answers. Documents, Office files, PDFs and media keep the
 * sandbox path, where the CLI segments and reassembles them.
 */
const PIPELINE_FILE_FORMATS = new Set([
  "json",
  "jsonc",
  "yaml",
  "arb",
  "xliff",
  "po",
  "qt-ts",
  "strings",
  "stringsdict",
  "xcstrings",
  "csv",
  "tsv",
  "toml",
  "ini",
  "xml",
  "resx",
  "resw",
  "properties",
  "php",
  "ftl",
  "javascript",
]);

export function isFileTranslationPipelineFormat(fileFormat: string): boolean {
  return PIPELINE_FILE_FORMATS.has(fileFormat);
}

/**
 * How many strings a language moves between progress events, so a job writes about
 * {@link FILE_TRANSLATION_PIPELINE_PROGRESS_EVENTS} of them whatever its size.
 */
export function fileTranslationPipelineProgressStep(
  stringCount: number,
  localeCount: number,
): number {
  return Math.max(
    1,
    Math.ceil((stringCount * Math.max(1, localeCount)) / FILE_TRANSLATION_PIPELINE_PROGRESS_EVENTS),
  );
}

/** Splits a language's pending keys, in file order, into chunks. */
export function planFileTranslationChunks<T>(
  pending: readonly T[],
  size = FILE_TRANSLATION_PIPELINE_CHUNK_SIZE,
): T[][] {
  const chunks: T[][] = [];
  for (let offset = 0; offset < pending.length; offset += size) {
    chunks.push(pending.slice(offset, offset + size));
  }
  return chunks;
}

/**
 * The context one chunk's prompt carries: only the glossary terms its own strings use, for its
 * language. A whole file's terms would repeat in every prompt.
 */
export function fileTranslationChunkContext(
  context: SandboxTranslationContext,
  locale: string,
  sourceTexts: readonly string[],
): SandboxTranslationContext {
  if (!context.glossaryTerms) return context;
  const terms = glossaryTermsForTargetLocale(context.glossaryTerms, locale).filter((term) =>
    sourceTexts.some((text) =>
      sourceContainsTerm(text, { ...term, caseSensitive: Boolean(term.caseSensitive) }),
    ),
  );
  return { ...context, glossaryTerms: terms };
}

/** Unique feedback lines, capped so a retry prompt stays small. */
export function capFeedback(lines: Iterable<string>): string[] {
  return [...new Set(lines)].slice(0, FILE_TRANSLATION_PIPELINE_MAX_FEEDBACK_LINES);
}
