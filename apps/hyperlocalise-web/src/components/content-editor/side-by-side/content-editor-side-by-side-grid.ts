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
 * Column template shared by the side-by-side header and every row. Keep it in step with
 * SIDE_BY_SIDE_SELECTION_GRID_CLASS_NAME (Tailwind needs both written out in full). Requires an
 * `@container` ancestor: narrow editor panes stack status above source on the
 * left with the translation spanning the right. The status column width and the
 * column gap come from the density tokens (`--editor-status-w`, `--editor-cell-px`).
 */
export const SIDE_BY_SIDE_GRID_CLASS_NAME =
  "grid grid-cols-2 grid-rows-[auto_1fr] gap-x-(--editor-cell-px) [grid-template-areas:'status_target'_'source_target'] @3xl:grid-cols-[var(--editor-status-w)_minmax(0,1fr)_minmax(0,1fr)] @3xl:grid-rows-1 @3xl:[grid-template-areas:'status_source_target']";

/** The same template with a leading tick-box column, used in Select mode; change both together. */
export const SIDE_BY_SIDE_SELECTION_GRID_CLASS_NAME =
  "grid grid-cols-[1rem_minmax(0,1fr)_minmax(0,1fr)] grid-rows-[auto_1fr] gap-x-(--editor-cell-px) [grid-template-areas:'check_status_target'_'check_source_target'] @3xl:grid-cols-[1rem_var(--editor-status-w)_minmax(0,1fr)_minmax(0,1fr)] @3xl:grid-rows-1 @3xl:[grid-template-areas:'check_status_source_target']";

/**
 * Compact keeps status, source and translation on one line at every width: its status
 * column is a dot wide, so stacking it above the source would only add a line per row.
 */
export const SIDE_BY_SIDE_COMPACT_GRID_CLASS_NAME =
  "grid grid-cols-[var(--editor-status-w)_minmax(0,1fr)_minmax(0,1fr)] gap-x-(--editor-cell-px) [grid-template-areas:'status_source_target']";

/** The Compact template with the Select mode tick-box column; change both together. */
export const SIDE_BY_SIDE_COMPACT_SELECTION_GRID_CLASS_NAME =
  "grid grid-cols-[1rem_var(--editor-status-w)_minmax(0,1fr)_minmax(0,1fr)] gap-x-(--editor-cell-px) [grid-template-areas:'check_status_source_target']";

/*
 * The four templates again with the # (segment number) column before Status. It shows from
 * `@3xl` only: narrow panes leave it out and the cell hides (`SIDE_BY_SIDE_INDEX_AREA_CLASS_NAME`).
 * Its width comes from the `--editor-index-w` density token. Change each with its pair above.
 */
export const SIDE_BY_SIDE_INDEX_GRID_CLASS_NAME =
  "grid grid-cols-2 grid-rows-[auto_1fr] gap-x-(--editor-cell-px) [grid-template-areas:'status_target'_'source_target'] @3xl:grid-cols-[var(--editor-index-w)_var(--editor-status-w)_minmax(0,1fr)_minmax(0,1fr)] @3xl:grid-rows-1 @3xl:[grid-template-areas:'index_status_source_target']";

export const SIDE_BY_SIDE_INDEX_SELECTION_GRID_CLASS_NAME =
  "grid grid-cols-[1rem_minmax(0,1fr)_minmax(0,1fr)] grid-rows-[auto_1fr] gap-x-(--editor-cell-px) [grid-template-areas:'check_status_target'_'check_source_target'] @3xl:grid-cols-[1rem_var(--editor-index-w)_var(--editor-status-w)_minmax(0,1fr)_minmax(0,1fr)] @3xl:grid-rows-1 @3xl:[grid-template-areas:'check_index_status_source_target']";

export const SIDE_BY_SIDE_COMPACT_INDEX_GRID_CLASS_NAME =
  "grid grid-cols-[var(--editor-status-w)_minmax(0,1fr)_minmax(0,1fr)] gap-x-(--editor-cell-px) [grid-template-areas:'status_source_target'] @3xl:grid-cols-[var(--editor-index-w)_var(--editor-status-w)_minmax(0,1fr)_minmax(0,1fr)] @3xl:[grid-template-areas:'index_status_source_target']";

export const SIDE_BY_SIDE_COMPACT_INDEX_SELECTION_GRID_CLASS_NAME =
  "grid grid-cols-[1rem_var(--editor-status-w)_minmax(0,1fr)_minmax(0,1fr)] gap-x-(--editor-cell-px) [grid-template-areas:'check_status_source_target'] @3xl:grid-cols-[1rem_var(--editor-index-w)_var(--editor-status-w)_minmax(0,1fr)_minmax(0,1fr)] @3xl:[grid-template-areas:'check_index_status_source_target']";

/**
 * The header and row template for a density, with or without the tick-box column and
 * the # column.
 */
export function sideBySideGridClassName({
  compact,
  selection,
  index = false,
}: {
  compact: boolean;
  selection: boolean;
  index?: boolean;
}) {
  if (index) {
    if (compact) {
      return selection
        ? SIDE_BY_SIDE_COMPACT_INDEX_SELECTION_GRID_CLASS_NAME
        : SIDE_BY_SIDE_COMPACT_INDEX_GRID_CLASS_NAME;
    }
    return selection
      ? SIDE_BY_SIDE_INDEX_SELECTION_GRID_CLASS_NAME
      : SIDE_BY_SIDE_INDEX_GRID_CLASS_NAME;
  }
  if (compact) {
    return selection
      ? SIDE_BY_SIDE_COMPACT_SELECTION_GRID_CLASS_NAME
      : SIDE_BY_SIDE_COMPACT_GRID_CLASS_NAME;
  }
  return selection ? SIDE_BY_SIDE_SELECTION_GRID_CLASS_NAME : SIDE_BY_SIDE_GRID_CLASS_NAME;
}

export const SIDE_BY_SIDE_CHECK_AREA_CLASS_NAME = "[grid-area:check]";
/** Hidden below `@3xl`, where the templates have no # column. */
export const SIDE_BY_SIDE_INDEX_AREA_CLASS_NAME = "hidden min-w-0 @3xl:block [grid-area:index]";
export const SIDE_BY_SIDE_STATUS_AREA_CLASS_NAME = "min-w-0 [grid-area:status]";
export const SIDE_BY_SIDE_SOURCE_AREA_CLASS_NAME = "min-w-0 self-start [grid-area:source]";
export const SIDE_BY_SIDE_TARGET_AREA_CLASS_NAME = "min-w-0 self-start [grid-area:target]";
