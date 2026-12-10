"use client";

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
import { useHotkeys } from "react-hotkeys-hook";

import { getCatShortcutHotkey } from "@/components/content-editor/editor/content-editor-keyboard-shortcuts";

import {
  findContentEditorWorkspaceElement,
  focusContentEditorLayoutTab,
  isRightToLeft,
} from "./content-editor-workspace-dom";
import type { ContentEditorWorkspaceOrchestrator } from "./content-editor-workspace-orchestrator";
import type { ContentEditorLayoutSlot } from "./views/content-editor-workspace-layout-model";
import { isDockingLayoutShown } from "./views/content-editor-workspace-view-model";

const STRING_SEARCH_SELECTOR = "[data-content-editor-string-search='true']";
const COMMENT_INPUT_SELECTOR = "[data-cat-comment-input='true']";

function focusFirstEnabled<T extends HTMLInputElement | HTMLTextAreaElement>(
  selector: string,
  options: { select?: boolean } = {},
) {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element) {
    return;
  }

  // A rich-text composer marks its wrapper; focus the editable surface inside it.
  if (!(element instanceof HTMLInputElement) && !(element instanceof HTMLTextAreaElement)) {
    const editable = element.querySelector<HTMLElement>("[contenteditable='true']");
    if (!editable) {
      return;
    }
    editable.scrollIntoView({ block: "nearest" });
    editable.focus();
    return;
  }

  const field = element as T;
  if (field.disabled) {
    return;
  }

  field.scrollIntoView({ block: "nearest" });
  field.focus();
  if (options.select) {
    field.select();
  }
}

/** Text the translator has selected on the page or inside a text field. */
export function readSelectedText(): string {
  const active = document.activeElement;
  if (
    (active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement) &&
    active.selectionStart !== null &&
    active.selectionEnd !== null
  ) {
    return active.value.slice(active.selectionStart, active.selectionEnd).trim();
  }
  return window.getSelection()?.toString().trim() ?? "";
}

/** The panel number from a Ctrl/⌘+Alt+digit press; Alt changes `key` on macOS, so read `code`. */
function panelNumberFromEvent(event: KeyboardEvent) {
  const match = /^(?:Digit|Numpad)([1-9])$/.exec(event.code) ?? /^([1-9])$/.exec(event.key);
  return match ? Number(match[1]) : null;
}

/** Shortcuts that act on the page chrome rather than the selected string. */
export function useContentEditorChromeHotkeys({
  workspace,
  hasFilesPanel,
}: {
  workspace: ContentEditorWorkspaceOrchestrator;
  hasFilesPanel: boolean;
}) {
  const ui = workspace.ui;
  const layout = workspace.layout;
  // Read while rendering, so an observer caller re-binds when the docking host comes or goes.
  const isDocked = isDockingLayoutShown(workspace);
  const toggleSlot = (slot: ContentEditorLayoutSlot) =>
    layout.toggleSlot(slot, { isRtl: isRightToLeft(findContentEditorWorkspaceElement()) });

  // With docking, the left and right areas of the layout; otherwise (or when the layout
  // has no such area) the files and Details panels, as before.
  useHotkeys(
    getCatShortcutHotkey("toggleFilesPanel"),
    () => {
      if (isDocked && toggleSlot("left")) {
        return;
      }
      if (hasFilesPanel) {
        ui.toggleFilesPanel();
      }
    },
    { enabled: hasFilesPanel || isDocked, enableOnFormTags: false, preventDefault: true },
    [hasFilesPanel, isDocked, layout, ui],
  );

  useHotkeys(
    getCatShortcutHotkey("toggleDetailsPanel"),
    () => {
      if (isDocked) {
        toggleSlot("right");
        return;
      }
      ui.toggleDetailsPanel();
    },
    { enableOnFormTags: false, preventDefault: true },
    [isDocked, layout, ui],
  );

  useHotkeys(
    getCatShortcutHotkey("toggleBottomPanel"),
    () => toggleSlot("bottom"),
    { enabled: isDocked, enableOnFormTags: false, preventDefault: true },
    [isDocked, layout],
  );

  useHotkeys(
    getCatShortcutHotkey("maximizeCenter"),
    () => layout.toggleCenterMaximized(),
    { enabled: isDocked, enableOnFormTags: false, preventDefault: true },
    [isDocked, layout],
  );

  useHotkeys(
    getCatShortcutHotkey("resetLayout"),
    () => layout.resetLayout(),
    { enabled: isDocked, enableOnFormTags: false, preventDefault: true },
    [isDocked, layout],
  );

  useHotkeys(
    getCatShortcutHotkey("focusPanel"),
    (event) => {
      const number = panelNumberFromEvent(event);
      const view = number ? layout.visibleViews[number - 1] : undefined;
      if (view) {
        focusContentEditorLayoutTab(view);
      }
    },
    { enabled: isDocked, enableOnFormTags: false, preventDefault: true },
    [isDocked, layout],
  );

  useHotkeys(
    getCatShortcutHotkey("searchStrings"),
    () => focusFirstEnabled<HTMLInputElement>(STRING_SEARCH_SELECTOR, { select: true }),
    { enableOnFormTags: false, preventDefault: true },
    [],
  );

  useHotkeys(
    getCatShortcutHotkey("searchTranslationMemory"),
    () => ui.requestTmSearch(readSelectedText()),
    { enableOnFormTags: true, enableOnContentEditable: true, preventDefault: true },
    [ui],
  );

  useHotkeys(
    getCatShortcutHotkey("addComment"),
    () => focusFirstEnabled<HTMLTextAreaElement>(COMMENT_INPUT_SELECTOR),
    { enableOnFormTags: true, enableOnContentEditable: true, preventDefault: true },
    [],
  );

  useHotkeys(
    getCatShortcutHotkey("openShortcuts"),
    () => ui.openChromeDialog("shortcuts"),
    { enableOnFormTags: true, enableOnContentEditable: true, preventDefault: true },
    [ui],
  );
}
