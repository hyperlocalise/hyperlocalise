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
import { CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID } from "@/packages/content-editor/arranging-panels/layout-slots";

export const CONTENT_EDITOR_WORKSPACE_ID = "content-editor-workspace";

/** The main window's workspace element, which lays out the docked panels. */
export function findContentEditorWorkspaceElement(doc: Document = document) {
  return doc.getElementById(CONTENT_EDITOR_WORKSPACE_ID);
}

function findContentEditorLayoutTab(view: string, doc: Document) {
  const workspace = findContentEditorWorkspaceElement(doc);
  return Array.from(workspace?.querySelectorAll<HTMLElement>("[data-tab]") ?? []).find(
    (element) => element.dataset.tabId === view,
  );
}

/**
 * Whether a panel shows a tab that can take focus. The centre hides its tab bar while it holds
 * one panel, and a panel that doesn't apply to the file shows no tab.
 */
export function hasFocusableContentEditorLayoutTab(view: string, doc: Document = document) {
  const tab = findContentEditorLayoutTab(view, doc);
  return Boolean(tab && tab.getClientRects().length > 0);
}

/** Focuses a panel's tab, so Ctrl+M (move) and the arrow keys act on it next. */
export function focusContentEditorLayoutTab(view: string, doc: Document = document) {
  const tab = findContentEditorLayoutTab(view, doc);
  if (!tab) {
    return false;
  }
  tab.focus();
  return true;
}

/** True when the element lays out right to left (an RTL page, or a `dir="rtl"` ancestor). */
export function isRightToLeft(element: Element | null | undefined) {
  const view = element?.ownerDocument.defaultView;
  return !!element && !!view && view.getComputedStyle(element).direction === "rtl";
}

/** Wide enough for a page of a PDF or a Word document, in rem. */
const READING_WIDTH = 27;
/** Reading a file never takes more of the strings than this leaves them, in rem. */
const CENTER_MIN_WIDTH = 36;

/**
 * How wide the area around a panel should be to read a file in it, in pixels. Null when it is wide
 * enough, or when the strings have no room to give.
 */
export function readingWidthForPanel(panel: HTMLElement): number | null {
  const area = panel.closest<HTMLElement>("[data-tabset-id]");
  const center = panel
    .closest(`#${CONTENT_EDITOR_WORKSPACE_ID}`)
    ?.querySelector<HTMLElement>(`[data-tabset-id="${CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID}"]`);
  if (!area || !center) return null;
  const rem = Number.parseFloat(getComputedStyle(panel.ownerDocument.documentElement).fontSize);
  const missing = READING_WIDTH * rem - panel.clientWidth;
  const room = center.clientWidth - CENTER_MIN_WIDTH * rem;
  const extra = Math.min(missing, room);
  // A few pixels aren't worth moving everything.
  return extra > 2 * rem ? area.offsetWidth + extra : null;
}
