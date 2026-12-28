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

/**
 * How many identical strings a row stands for. Grouped rows save to all of their occurrences;
 * individual rows only show how often their source repeats in scope. Zero when it does not.
 */
export function contentEditorRepeatCount(segment: {
  occurrenceCount?: number;
  repetitionCount?: number;
}): number {
  if ((segment.occurrenceCount ?? 0) > 1) {
    return segment.occurrenceCount!;
  }
  return (segment.repetitionCount ?? 0) > 1 ? segment.repetitionCount! : 0;
}

/** What a row knows about the identical strings it stands for. */
export type GroupedSegment = { occurrenceCount?: number; divergentLocales?: string[] };

/** True when the copies behind a grouped row do not share one translation in `locale`. */
export function isGroupTranslationDivergent(segment: GroupedSegment, locale: string) {
  return (segment.occurrenceCount ?? 0) > 1 && Boolean(segment.divergentLocales?.includes(locale));
}
