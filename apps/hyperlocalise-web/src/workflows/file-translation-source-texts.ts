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

/** Guideline retrieval is capped; glossary matching uses the full source. */
export const FILE_GUIDELINE_SOURCE_MAX_CHARS = 500_000;

/**
 * The source is a file's text or its bytes. A workflow hands bytes to its steps as a plain
 * `Uint8Array`, also when they were a `Buffer`, so they are decoded here and not with `toString`.
 */
export function resolveFileTranslationSourceTexts(content: string | Uint8Array) {
  const source = typeof content === "string" ? content : new TextDecoder().decode(content);
  return {
    glossarySourceText: source,
    guidelineSourceText: source.slice(0, FILE_GUIDELINE_SOURCE_MAX_CHARS),
  };
}

/**
 * What the agent is told about the job. People write the description as the job's context in New
 * job, and callers of the API can add `metadata.context`.
 */
export function fileTranslationJobContext(
  metadata: Readonly<Record<string, string>> | undefined,
): string | null {
  const parts = new Set(
    [metadata?.description, metadata?.context].flatMap((part) => part?.trim() || []),
  );
  return parts.size > 0 ? [...parts].join("\n\n") : null;
}
