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
/**
 * Splits a file's distinct source texts into `chunkCount` parts of about equal size, the same
 * parts every time for the same texts. On its own, with no Node modules, so the workflow can
 * import it: the workflow bundler refuses Node modules in workflow code.
 */
export function fileLocaleMemoryChunks(
  sourceEntries: Record<string, string>,
  chunkCount: number,
): string[][] {
  const texts = [...new Set(Object.values(sourceEntries))].sort();
  const size = Math.ceil(texts.length / Math.max(1, chunkCount));
  const chunks: string[][] = [];
  for (let start = 0; start < texts.length; start += size) {
    chunks.push(texts.slice(start, start + size));
  }
  return chunks;
}
