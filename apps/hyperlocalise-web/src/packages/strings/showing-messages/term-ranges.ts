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
const UNICODE_WORD_CHAR = String.raw`\p{L}\p{N}_`;

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function glossaryTermPattern(term: string, flags: string) {
  const normalizedTerm = term.trim();
  if (!normalizedTerm) {
    return null;
  }

  return new RegExp(
    `(?<![${UNICODE_WORD_CHAR}])${escapeRegExp(normalizedTerm)}(?![${UNICODE_WORD_CHAR}])`,
    flags,
  );
}

/** Where a term is in a text, as whole words in any script and any case. */
export function glossaryTermRanges(text: string, term: string) {
  const pattern = glossaryTermPattern(term, "giu");
  if (!pattern) {
    return [];
  }

  return Array.from(text.matchAll(pattern), (match) => {
    const start = match.index ?? 0;
    return { start, end: start + match[0].length };
  });
}

/** Whether a text has a term, as whole words in any script and any case. */
export function containsGlossaryTerm(text: string, term: string) {
  const pattern = glossaryTermPattern(term, "iu");
  return pattern ? pattern.test(text) : false;
}
