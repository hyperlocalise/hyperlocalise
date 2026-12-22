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
import type { CatGroupOccurrence, CatGroupVariant } from "@/lib/go-svc/go-svc-cat-groups.types";

/** Copies of a merged row that share one context note. */
export type ContentEditorCopyNoteGroup = {
  /** The trimmed note, or `null` for copies without one. */
  note: string | null;
  copies: CatGroupOccurrence[];
};

/** Every copy behind a merged row, ordered by file then key. */
export function flattenCatGroupCopies(variants: readonly CatGroupVariant[]): CatGroupOccurrence[] {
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
  copies: readonly CatGroupOccurrence[],
): ContentEditorCopyNoteGroup[] {
  const groups = new Map<string | null, CatGroupOccurrence[]>();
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
export function copyCharacterLimit(copy: CatGroupOccurrence): number | undefined {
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
