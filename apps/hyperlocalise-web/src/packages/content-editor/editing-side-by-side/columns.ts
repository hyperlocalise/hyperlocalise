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

import type { CSSProperties } from "react";

/** The columns that people or the app can add to status, source and translation. */
type SideBySideColumns = {
  compact: boolean;
  /** Select mode's tick boxes. */
  selection: boolean;
  /** The # column. Only where the list is wide (`@3xl`). */
  index?: boolean;
  /** Match %. Comfortable shows it only where the list is wide. */
  match?: boolean;
  /** A small screenshot of each string, at every width. */
  screenshot?: boolean;
};

type Column = readonly [area: string, width: string];

const CHECK: Column = ["check", "1rem"];
const INDEX: Column = ["index", "var(--editor-index-w)"];
const STATUS: Column = ["status", "var(--editor-status-w)"];
const MATCH: Column = ["match", "var(--editor-match-w)"];
const SCREENSHOT: Column = ["screenshot", "var(--editor-screenshot-w)"];
const SOURCE: Column = ["source", "minmax(0, 1fr)"];
const TARGET: Column = ["target", "minmax(0, 1fr)"];

const areas = (columns: readonly Column[]) => `"${columns.map(([area]) => area).join(" ")}"`;
const widths = (columns: readonly Column[]) => columns.map(([, width]) => width).join(" ");

const GRID_CLASS_NAME =
  "grid grid-cols-(--row-columns) gap-x-(--editor-cell-px) [grid-template-areas:var(--row-areas)] @3xl:grid-cols-(--row-columns-wide) @3xl:[grid-template-areas:var(--row-areas-wide)]";

/**
 * The columns that the header and every row share. Both must pass the same options. Requires an
 * `@container` ancestor. Compact keeps everything on one line at every width: its status is a dot.
 * Where Comfortable is narrow, status goes above both texts, so that the source and the translation
 * always start on the same line. Fixed widths come from the density tokens in `globals.css`.
 */
export function sideBySideGrid({
  compact,
  selection,
  index = false,
  match = false,
  screenshot = false,
}: SideBySideColumns): { className: string; style: CSSProperties } {
  const start = selection ? [CHECK] : [];
  const picture = screenshot ? [SCREENSHOT] : [];
  const score = match ? [MATCH] : [];
  const texts = [SOURCE, TARGET];
  const wide = [...start, ...(index ? [INDEX] : []), STATUS, ...score, ...picture, ...texts];
  const narrow = compact
    ? [...start, STATUS, ...score, ...picture, ...texts]
    : [...start, ...picture, ...texts];
  const narrowAreas = compact
    ? areas(narrow)
    : `${areas([...start, ...picture, STATUS, STATUS])} ${areas(narrow)}`;
  const style = {
    "--row-columns": widths(narrow),
    "--row-areas": narrowAreas,
    "--row-columns-wide": widths(wide),
    "--row-areas-wide": areas(wide),
  } as CSSProperties;
  return {
    className: compact
      ? GRID_CLASS_NAME
      : `${GRID_CLASS_NAME} grid-rows-[auto_1fr] @3xl:grid-rows-1`,
    style,
  };
}

export const SIDE_BY_SIDE_CHECK_AREA_CLASS_NAME = "[grid-area:check]";
/** Hidden below `@3xl`, where the templates have no # column. */
export const SIDE_BY_SIDE_INDEX_AREA_CLASS_NAME = "hidden min-w-0 @3xl:block [grid-area:index]";
/** The match % cell: Comfortable shows it only where the grid is wide enough for the column. */
export function sideBySideMatchAreaClassName(compact: boolean): string {
  return compact
    ? "flex min-w-0 self-start [grid-area:match]"
    : "hidden min-w-0 self-start [grid-area:match] @3xl:flex";
}
export const SIDE_BY_SIDE_SCREENSHOT_AREA_CLASS_NAME = "min-w-0 [grid-area:screenshot]";
export const SIDE_BY_SIDE_STATUS_AREA_CLASS_NAME = "min-w-0 [grid-area:status]";
export const SIDE_BY_SIDE_SOURCE_AREA_CLASS_NAME = "min-w-0 self-start [grid-area:source]";
export const SIDE_BY_SIDE_TARGET_AREA_CLASS_NAME = "min-w-0 self-start [grid-area:target]";
