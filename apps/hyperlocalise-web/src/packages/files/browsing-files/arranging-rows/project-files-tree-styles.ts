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

/**
 * `lines`: the status and folder below the name, for a narrow panel. `phone`: the same in rows for a
 * finger, on a page that scrolls. `columns`: a table of files.
 */
export type ProjectFilesTreeLayout = "lines" | "phone" | "columns";

/** What a search found, in the look of `SearchMatch`. */
export const SEARCH_HIGHLIGHT = "files-tree-search-match";

export const TREE_ROW_HEIGHT_PX: Record<ProjectFilesTreeLayout, number> = {
  lines: 40,
  phone: 48,
  columns: 40,
};

/** The columns after the name, from the start of a row to its end. */
export const TREE_COLUMNS = [
  { id: "status", width: 144, align: "start" },
  { id: "translated", width: 148, align: "end" },
  { id: "strings", width: 76, align: "end" },
  { id: "words", width: 84, align: "end" },
  { id: "updated", width: 120, align: "end" },
] as const;

export const TREE_COLUMNS_WIDTH_PX = TREE_COLUMNS.reduce((sum, { width }) => sum + width, 0);

/** The bar in front of the translated share. */
const BAR_WIDTH_PX = 88;

/** The circle of a status, and the space after it. */
export const TREE_STATUS_MARK_PX = 20;

/** The space after the last column, for the scrollbar and, where rows have a menu, its button. */
export const TREE_END_SPACE_PX = { withMenu: 53, withoutMenu: 23 } as const;

/** The parts of a row before its columns: the start of the name, its end, the folder and the note. */
const PARTS_BEFORE_COLUMNS = 4;

/**
 * The tree has no option for these layouts. It draws the row's own name in the "content" section,
 * which is hidden here, and the texts of `renderRowDecoration` in the "decoration" section, known by
 * their order. Only the start of the name gets shorter, so the end, which often tells two files
 * apart, still shows. The menu button stays inside the row, on the side where the row ends.
 */
const SHARED_CSS = `
::highlight(${SEARCH_HIGHLIGHT}) { background-color: var(--search-match); color: var(--search-match-foreground); }
[data-item-section="content"] { gap: 0; }
[data-item-section="content"] > :first-child:not([data-item-section]) { display: none; }
[data-item-section="decoration"] { flex: 1 1 100%; justify-content: flex-start; text-align: start; color: var(--foreground); }
[data-item-section="decoration"] span span { min-width: 0; overflow: hidden; }
[data-item-section="decoration"] span span:nth-of-type(1) { flex: 0 1 auto; text-overflow: ellipsis; white-space: pre; }
[data-item-section="decoration"] span span:nth-of-type(2) { flex: 0 .001 auto; white-space: pre; }
[data-item-type="folder"] [data-item-section="decoration"] { font-weight: 500; }
[data-item-section="decoration"] span span:nth-of-type(-n+2) { direction: ltr; unicode-bidi: isolate; }
:host(:dir(rtl)) [data-item-section="decoration"] span span:nth-of-type(1) { order: 2; }
:host(:dir(rtl)) [data-item-section="decoration"] span span:nth-of-type(2) { order: 1; }
[data-file-hidden] [data-item-section="icon"] { opacity: .45; }
[data-item-section="spacing-item"] { opacity: 1 !important; margin-inline-end: 0 !important; }
[data-item-section="spacing-item"] + [data-item-section="spacing-item"] { margin-inline-start: 17px !important; }
[data-item-section="spacing"] { margin-inline-end: -2px; }
[data-type="context-menu-anchor"] { right: auto; inset-inline-end: 22px; }
`;

/**
 * A row answers as soon as it is pressed. On a touch screen a tap leaves the hover color behind, so
 * there only the press shows.
 */
const PRESS_CSS = `
@media (hover: none) { [data-type="item"]:hover:not([data-item-selected="true"], [data-item-context-hover="true"]) { background-color: var(--row-background, transparent); } }
[data-type="item"]:active:not([data-item-selected="true"]) { background-color: var(--accent); }
`;

/** The attributes of a row whose bar shows this much, in whole percent. */
export function treeBarAttributes(share: { translated: number; approved: number } | null) {
  return share
    ? { "data-bar-translated": `${share.translated}`, "data-bar-approved": `${share.approved}` }
    : {};
}

/**
 * The bar of a row: approved, then translated, then what is left. A row of the tree takes no style
 * of ours, only attributes, so there is a rule for each whole percent.
 */
const BAR_CSS = [
  ...Array.from({ length: 101 }, (_, percent) =>
    [
      `[data-bar-translated="${percent}"] { --translated: ${percent}%; }`,
      `[data-bar-approved="${percent}"] { --approved: ${percent}%; }`,
    ].join(" "),
  ),
  `[data-bar-translated] [data-item-section="decoration"] span span:nth-of-type(${PARTS_BEFORE_COLUMNS + 2})::before { content: ""; position: absolute; inset-block: 0; inset-inline-start: 12px; margin-block: auto; width: ${BAR_WIDTH_PX}px; height: 6px; border-radius: 3px; background: linear-gradient(to var(--bar-end, right), var(--success-solid) var(--approved), var(--warning-solid) var(--approved) var(--translated), var(--accent) var(--translated)); }`,
  ":host(:dir(rtl)) { --bar-end: left; }",
].join("\n");

/** The third text is the second line: the status and folder. */
const LINES_CSS = `
[data-type="item"] { line-height: 18px; }
[data-item-section="decoration"] > span { position: relative; display: flex; width: 100%; height: 34px; align-items: flex-start; justify-content: flex-start; }
[data-item-section="decoration"] span span:nth-of-type(3) { position: absolute; inset-inline: 0; bottom: 0; font-size: 12px; font-weight: 400; line-height: 16px; text-overflow: ellipsis; white-space: nowrap; unicode-bidi: plaintext; }
[data-item-section="decoration"] svg { position: absolute; inset-inline-start: 0; bottom: 1px; width: 14px; height: 14px; }
[data-item-section="decoration"] svg ~ span:nth-of-type(3) { inset-inline-start: 18px; }
:host(:dir(rtl)) [data-item-section="decoration"] span span:nth-of-type(3) { text-align: right; }
`;

/** The three dots take the end of the row, wide enough for a finger. Folders have no menu. */
const PHONE_CSS = `
[data-item-section="action"] { align-self: stretch; width: 44px; margin-inline-end: -6px; pointer-events: auto; }
[data-item-type="folder"] [data-item-section="action"] { visibility: hidden; }
[data-type="context-menu-anchor"] { opacity: 0; pointer-events: none; }
`;

function columnsCss() {
  let end = TREE_COLUMNS_WIDTH_PX;
  const columns = TREE_COLUMNS.map(({ id, width, align }, index) => {
    end -= width;
    const markWidth = id === "status" ? TREE_STATUS_MARK_PX : 0;
    const part = `[data-item-section="decoration"] span span:nth-of-type(${PARTS_BEFORE_COLUMNS + 1 + index})`;
    // The text sets its own direction, so the side to align to has to be said for each one.
    return `${part} { inset-inline-end: ${end}px; width: ${width - markWidth}px; text-align: ${align === "start" ? "left" : "right"}; }
:host(:dir(rtl)) ${part} { text-align: ${align === "start" ? "right" : "left"}; }`;
  });
  const markEnd = TREE_COLUMNS_WIDTH_PX - 14;
  return `
[data-item-section="decoration"] > span { position: relative; display: flex; width: 100%; height: 100%; align-items: center; justify-content: flex-start; padding-inline-end: ${TREE_COLUMNS_WIDTH_PX + 16}px; }
[data-item-section="decoration"] span span:nth-of-type(n+3) { font-size: 12px; font-weight: 400; text-overflow: ellipsis; white-space: nowrap; unicode-bidi: plaintext; }
[data-item-section="decoration"] span span:nth-of-type(3):not(:empty), [data-item-section="decoration"] span span:nth-of-type(4):not(:empty) { flex: 0 10000 auto; margin-inline-start: 8px; order: 3; }
[data-item-section="decoration"] span span:nth-of-type(n+${PARTS_BEFORE_COLUMNS + 1}) { position: absolute; box-sizing: border-box; padding-inline-start: 4px; font-variant-numeric: tabular-nums; }
[data-item-section="decoration"] svg { position: absolute; inset-inline-end: ${markEnd}px; width: 14px; height: 14px; }
${columns.join("\n")}
[data-item-type="folder"] { --row-background: var(--muted-faint); }
[data-item-type="folder"]:not(:hover, [data-item-context-hover="true"]) { background-color: var(--row-background); }
[data-type="item"]:is(:hover, [data-item-context-hover="true"]):not([data-item-selected="true"]) { background-color: var(--accent-muted); }
${BAR_CSS}
`;
}

export const TREE_CSS: Record<ProjectFilesTreeLayout, string> = {
  lines: SHARED_CSS + LINES_CSS + PRESS_CSS,
  phone: SHARED_CSS + LINES_CSS + PRESS_CSS + PHONE_CSS,
  columns: SHARED_CSS + columnsCss() + PRESS_CSS,
};

export const TREE_STYLE = {
  width: "100%",
  minWidth: "100%",
  height: "100%",
  minHeight: 0,
  backgroundColor: "transparent",
  color: "var(--foreground)",
  borderColor: "var(--border)",
  "--trees-bg-override": "transparent",
  "--trees-bg-muted-override": "var(--muted-opaque)",
  "--trees-border-color-override": "var(--border)",
  "--trees-fg-override": "var(--foreground)",
  "--trees-fg-muted-override": "var(--muted-foreground)",
  "--trees-focus-ring-color-override": "var(--ring)",
  "--trees-selected-bg-override": "var(--primary-muted)",
  "--trees-selected-fg-override": "var(--foreground)",
  "--trees-selected-focused-border-color-override": "var(--ring)",
  "--trees-font-family-override": "inherit",
  "--trees-font-size-override": "14px",
  "--trees-git-lane-width-override": "0px",
  "--trees-icon-width-override": "20px",
  "--trees-item-padding-x-override": "6px",
  "--trees-item-row-gap-override": "8px",
  "--trees-level-gap-override": "8px",
  "--trees-padding-inline-override": "4px",
} as CSSProperties;
