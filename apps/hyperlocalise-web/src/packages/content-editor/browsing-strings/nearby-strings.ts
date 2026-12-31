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
import type { ContentEditorSegmentStatus } from "@/packages/strings/describing-strings/string-types";

/** A string of the file that the filters leave out, shown for context beside one they keep. */
export type NearbyString = {
  id: string;
  key: string;
  sourceText: string;
  targetText: string;
  status: ContentEditorSegmentStatus;
  isHidden: boolean;
};

/** What is known of the strings before and after each string of the list, in the file's order. */
export type NearbyStrings = {
  strings: ReadonlyMap<string, NearbyString>;
  around: ReadonlyMap<string, { before: readonly string[]; after: readonly string[] }>;
  /** Opens a nearby string to work on it. Left out where the list can't open other strings. */
  linkTo?: (nearby: NearbyString) => string;
};

/** The strings to show above and below one row. */
export type NearbyStringsOfRow = { before: NearbyString[]; after: NearbyString[] };

const NOTHING_NEARBY: NearbyStringsOfRow = { before: [], after: [] };

/** One array, so that lists without nearby strings do no work. */
const NO_ROWS: readonly NearbyStringsOfRow[] = [];

/**
 * The strings to show around each row, where a row is the ids of its strings: several for the forms
 * of a plural. Rows close to each other in the file share neighbours. No string shows twice between
 * two rows, and a string that is the next row does not show as context as well.
 */
export function arrangeNearbyStrings(
  rows: readonly (readonly string[])[],
  nearby: NearbyStrings | undefined,
): readonly NearbyStringsOfRow[] {
  if (!nearby || nearby.around.size === 0) return NO_ROWS;
  const before = rows.map((ids) => {
    const own = ids.map((id) => nearby.around.get(id)?.before ?? []);
    // The forms of a plural follow each other, so the first form has the strings before them all.
    return own.find((list) => !list.some((id) => ids.includes(id))) ?? [];
  });
  const after = rows.map((ids) => {
    const own = ids.map((id) => nearby.around.get(id)?.after ?? []);
    return own.findLast((list) => !list.some((id) => ids.includes(id))) ?? [];
  });
  for (let index = 1; index < rows.length; index += 1) {
    const previous = rows[index - 1]!;
    const row = rows[index]!;
    const reached = after[index - 1]!.findIndex((id) => row.includes(id));
    if (reached >= 0) {
      after[index - 1] = after[index - 1]!.slice(0, reached);
      before[index] = [];
      continue;
    }
    const shown = new Set(after[index - 1]);
    const start = before[index]!.findLastIndex((id) => previous.includes(id)) + 1;
    before[index] = before[index]!.slice(start).filter((id) => !shown.has(id));
  }
  const known = (ids: readonly string[]) => ids.flatMap((id) => nearby.strings.get(id) ?? []);
  return rows.map((_, index) =>
    before[index]!.length + after[index]!.length === 0
      ? NOTHING_NEARBY
      : { before: known(before[index]!), after: known(after[index]!) },
  );
}
