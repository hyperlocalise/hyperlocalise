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
 * Row size of the editor grid and tool lists. The workspace root carries it as
 * `data-density`, which sets the `--editor-*` tokens in `globals.css`.
 */
export type ContentEditorDensity = "comfortable" | "compact";

/** Height of a one-line side-by-side row, for the virtualizer's first estimate. */
export const SIDE_BY_SIDE_ROW_HEIGHT: Record<ContentEditorDensity, number> = {
  comfortable: 72,
  compact: 28,
};

/** Height of a queue list item with a one-line source, for the virtualizer's first estimate. */
export const QUEUE_ROW_HEIGHT: Record<ContentEditorDensity, number> = {
  comfortable: 88,
  compact: 54,
};

/**
 * The line under each cell that every row keeps: the key under the source and the character
 * count under the translation. Comfortable's row height already counts its key footer.
 */
const SIDE_BY_SIDE_META_LINE_HEIGHT: Record<ContentEditorDensity, number> = {
  comfortable: 24,
  compact: 16,
};

/** Height of one line of text at 100%, as `--editor-line-height` in `globals.css`. */
const TEXT_LINE_HEIGHT: Record<ContentEditorDensity, number> = {
  comfortable: 20,
  compact: 18,
};

/** A context note of one line, with the gap above it. Its text is 16px high at 100%. */
const CONTEXT_NOTE_LINE_HEIGHT = 16;
const CONTEXT_NOTE_GAP = 2;

/** What larger text (`textSize` in percent) adds to this many lines. */
function extraTextHeight(density: ContentEditorDensity, textSize: number, lines: number) {
  return (TEXT_LINE_HEIGHT[density] * lines * (textSize - 100)) / 100;
}

/** One extra line of text, the typical wrap for a string longer than one line. */
const SIDE_BY_SIDE_WRAPPED_LINE_ALLOWANCE: Record<ContentEditorDensity, number> = {
  comfortable: 20,
  compact: 18,
};

/**
 * First height estimate for a side-by-side row. With One line per segment on, every
 * row that isn't open is exactly one line, so the one-line height is exact; with it
 * off, long strings wrap and the virtualizer corrects the estimate as rows are measured.
 * Context notes count as if every string had one, so that rows without one correct it too.
 */
export function sideBySideRowEstimate(
  density: ContentEditorDensity,
  oneLine: boolean,
  textSize = 100,
  contextNotes = false,
) {
  const oneLineHeight =
    SIDE_BY_SIDE_ROW_HEIGHT[density] +
    extraTextHeight(density, textSize, oneLine ? 1 : 2) +
    (contextNotes ? CONTEXT_NOTE_GAP + (CONTEXT_NOTE_LINE_HEIGHT * textSize) / 100 : 0);
  return oneLine
    ? oneLineHeight
    : oneLineHeight +
        SIDE_BY_SIDE_META_LINE_HEIGHT[density] +
        SIDE_BY_SIDE_WRAPPED_LINE_ALLOWANCE[density];
}

/** First height estimate for a queue list item. */
export function queueRowEstimate(density: ContentEditorDensity, textSize = 100) {
  return QUEUE_ROW_HEIGHT[density] + extraTextHeight(density, textSize, 1);
}

export function isContentEditorDensity(
  value: string | null | undefined,
): value is ContentEditorDensity {
  return value === "comfortable" || value === "compact";
}
