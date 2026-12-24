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

/** Two lines of text. */
export const TREE_ROW_HEIGHT_PX = 40;

/**
 * Lays a row out as two lines: the name, and the status and folder below it.
 *
 * The tree has no option for this. It draws the row's own name in the "content" section, which is
 * hidden here, and the texts of `renderRowDecoration` in the "decoration" section: the start of the
 * name, its end, and the second line, in that order. Only the start of the name gets shorter, so the
 * end, which often tells two files apart, still shows. The menu button stays inside the row, on the
 * side where the row ends.
 */
export const TREE_CSS = `
[data-type="item"] { line-height: 18px; }
[data-item-section="content"] { gap: 0; }
[data-item-section="content"] > :first-child:not([data-item-section]) { display: none; }
[data-item-section="decoration"] { flex: 1 1 100%; justify-content: flex-start; text-align: start; color: var(--foreground); }
[data-item-section="decoration"] > span { position: relative; display: flex; width: 100%; height: 34px; align-items: flex-start; justify-content: flex-start; }
[data-item-section="decoration"] span span { min-width: 0; overflow: hidden; }
[data-item-section="decoration"] span span:nth-of-type(1) { flex: 0 1 auto; text-overflow: ellipsis; white-space: pre; }
[data-item-section="decoration"] span span:nth-of-type(2) { flex: 0 .001 auto; white-space: pre; }
[data-item-section="decoration"] span span:nth-of-type(3) { position: absolute; inset-inline: 0; bottom: 0; font-size: 12px; font-weight: 400; line-height: 16px; text-overflow: ellipsis; white-space: nowrap; unicode-bidi: plaintext; }
[data-item-section="decoration"] svg { position: absolute; inset-inline-start: 0; bottom: 1px; width: 14px; height: 14px; }
[data-item-section="decoration"] svg ~ span:nth-of-type(3) { inset-inline-start: 18px; }
[data-item-type="folder"] [data-item-section="decoration"] { font-weight: 500; }
[data-item-section="decoration"] span span:nth-of-type(-n+2) { direction: ltr; unicode-bidi: isolate; }
:host(:dir(rtl)) [data-item-section="decoration"] span span:nth-of-type(1) { order: 2; }
:host(:dir(rtl)) [data-item-section="decoration"] span span:nth-of-type(2) { order: 1; }
:host(:dir(rtl)) [data-item-section="decoration"] span span:nth-of-type(3) { text-align: right; }
[data-file-hidden] [data-item-section="icon"] { opacity: .45; }
[data-item-section="spacing-item"] { opacity: 1 !important; margin-inline-end: 0 !important; }
[data-item-section="spacing-item"] + [data-item-section="spacing-item"] { margin-inline-start: 17px !important; }
[data-item-section="spacing"] { margin-inline-end: -2px; }
[data-type="context-menu-anchor"] { right: auto; inset-inline-end: 22px; }
`;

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
