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

import type { ContentEditorSegment } from "@/components/content-editor/shared/types";
import { CLDR_PLURAL_CATEGORIES } from "@/components/content-editor/message-format/content-editor-plural-forms";

/**
 * A row of the side-by-side list: one segment, or the forms of a plural message stored as a
 * key per form (Android `<plurals>`), which share one row with a field per form.
 */
export type SideBySideListItem = {
  /** The segment the row stands for: the first form of a plural group. */
  segment: ContentEditorSegment;
  /** The group's forms in CLDR order, when the row is a plural group. */
  pluralForms?: ContentEditorSegment[];
};

const CATEGORY_ORDER = new Map<string, number>(
  CLDR_PLURAL_CATEGORIES.map((category, index) => [category, index]),
);

function pluralGroupKey(segment: ContentEditorSegment) {
  return segment.pluralBase && segment.pluralCategory
    ? JSON.stringify([segment.sourcePath ?? "", segment.targetLocale, segment.pluralBase])
    : null;
}

/**
 * Joins neighbouring forms of one key-per-form plural into a single row. Forms a filter or a
 * page break keeps apart stay in rows of their own; a lone form keeps an ordinary row.
 */
export function groupSideBySidePluralForms(
  segments: readonly ContentEditorSegment[],
): SideBySideListItem[] {
  const items: SideBySideListItem[] = [];
  let index = 0;
  while (index < segments.length) {
    const segment = segments[index];
    const key = pluralGroupKey(segment);
    let end = index + 1;
    while (key !== null && end < segments.length && pluralGroupKey(segments[end]) === key) {
      end += 1;
    }
    if (end - index < 2) {
      items.push({ segment });
    } else {
      const forms = segments
        .slice(index, end)
        .toSorted(
          (a, b) =>
            (CATEGORY_ORDER.get(a.pluralCategory ?? "") ?? CLDR_PLURAL_CATEGORIES.length) -
            (CATEGORY_ORDER.get(b.pluralCategory ?? "") ?? CLDR_PLURAL_CATEGORIES.length),
        );
      items.push({ segment: forms[0], pluralForms: forms });
    }
    index = end;
  }
  return items;
}

/** Every segment ID a row stands for. */
export function sideBySideListItemSegmentIds(item: SideBySideListItem) {
  return item.pluralForms ? item.pluralForms.map((form) => form.id) : [item.segment.id];
}
