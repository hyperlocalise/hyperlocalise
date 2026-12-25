/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */

/** One of the identical strings that a merged row stands for. */
export type StringCopy = {
  id: string;
  key: string;
  sourcePath: string;
  isLocked: boolean;
  /** Set when the string has a character limit; missing or not positive means none. */
  maxLength?: number | null;
  /** The string's context note. Copies of one source text can carry different notes. */
  context?: string | null;
};

/** One translation, and the copies that have it. */
export type CopiesTranslation = {
  text: string;
  isApproved: boolean;
  occurrences: StringCopy[];
};

/** Copies of a merged row that share one context note. */
export type ContentEditorCopyNoteGroup = {
  /** The trimmed note, or `null` for copies without one. */
  note: string | null;
  copies: StringCopy[];
};

/** Every copy behind a merged row, ordered by file then key. */
export function flattenStringCopies(variants: readonly CopiesTranslation[]): StringCopy[] {
  return variants
    .flatMap((variant) => variant.occurrences)
    .sort(
      (a, b) =>
        a.sourcePath.localeCompare(b.sourcePath) ||
        a.key.localeCompare(b.key) ||
        a.id.localeCompare(b.id),
    );
}

/**
 * Groups copies by context note, so copies with the same note show it once. Notes keep the
 * order their first copy appears in; copies without a note come last.
 */
export function groupCopiesByContextNote(
  copies: readonly StringCopy[],
): ContentEditorCopyNoteGroup[] {
  const groups = new Map<string | null, StringCopy[]>();
  for (const copy of copies) {
    const note = copy.context?.trim() || null;
    const group = groups.get(note);
    if (group) {
      group.push(copy);
    } else {
      groups.set(note, [copy]);
    }
  }
  const result = [...groups].map(([note, members]) => ({ note, copies: members }));
  return [
    ...result.filter((group) => group.note !== null),
    ...result.filter((group) => group.note === null),
  ];
}

/** A copy's character limit, when it has one. */
export function copyCharacterLimit(copy: StringCopy): number | undefined {
  return copy.maxLength != null && copy.maxLength > 0 ? copy.maxLength : undefined;
}

/**
 * The limit a merged row is checked against: the strictest of its own string's limit and the
 * limits of the other copies a save writes. Missing and non-positive limits mean none.
 */
export function strictestMaxLength(
  ...limits: readonly (number | null | undefined)[]
): number | undefined {
  const set = limits.filter((limit): limit is number => limit != null && limit > 0);
  return set.length > 0 ? Math.min(...set) : undefined;
}
