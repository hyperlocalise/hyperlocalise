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
