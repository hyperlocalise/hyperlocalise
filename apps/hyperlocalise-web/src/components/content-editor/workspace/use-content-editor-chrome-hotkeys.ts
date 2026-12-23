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
import { useIntl, type MessageDescriptor } from "react-intl";

import { useHotkeys } from "@/hooks/use-hotkeys";

import {
  CONTENT_EDITOR_SHORTCUT_GROUPS,
  getCatShortcutDialogRows,
  getCatShortcutHotkey,
  type ContentEditorShortcutGroup,
} from "@/components/content-editor/editor/content-editor-keyboard-shortcuts";
import { contentEditorShortcutsDialogMessages as messages } from "@/components/content-editor/shared/content-editor-chrome.messages";
import { SHORTCUT_PRIORITY } from "@/components/ui/shortcuts/shortcut-store";
import { useShortcutGroup } from "@/components/ui/shortcuts/use-shortcut-group";

import {
  focusContentEditorLayoutTab,
  hasFocusableContentEditorLayoutTab,
} from "./content-editor-workspace-dom";
import type { ContentEditorWorkspaceOrchestrator } from "./content-editor-workspace-orchestrator";

const GROUP_LABELS: Record<ContentEditorShortcutGroup, MessageDescriptor> = {
  editing: messages.groupEditing,
  navigation: messages.groupNavigation,
  workspace: messages.groupWorkspace,
};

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
  // Layout shortcuts work while the docking host is on screen. The files toggle follows it
  // too: the UI store routes it to the docked sidebar. The Details toggle opens or tucks
  // the right sidebar, where the Details tools dock.
  const isDocked = layout.hostMounted;

  useHotkeys(
    getCatShortcutHotkey("toggleFilesPanel"),
    () => ui.toggleFilesPanel(),
    { enabled: hasFilesPanel, enableOnFormTags: false, preventDefault: true },
    [hasFilesPanel, ui],
  );

  useHotkeys(
    getCatShortcutHotkey("toggleDetailsPanel"),
    () => layout.toggleSlot("right"),
    { enabled: isDocked, enableOnFormTags: false, preventDefault: true },
    [isDocked, layout],
  );

  useHotkeys(
    getCatShortcutHotkey("toggleBottomPanel"),
    () => layout.toggleSlot("bottom"),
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
      // Numbered among the panels whose tab is on screen: a hidden tab can't take focus, so
      // counting it would leave its number doing nothing.
      const view = number
        ? layout.visibleViews.filter((id) => hasFocusableContentEditorLayoutTab(id))[number - 1]
        : undefined;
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

  const intl = useIntl();
  const groups = CONTENT_EDITOR_SHORTCUT_GROUPS.map((group) => ({
    id: `content-editor-${group}`,
    label: intl.formatMessage(GROUP_LABELS[group]),
    priority: SHORTCUT_PRIORITY.page,
    shortcuts: getCatShortcutDialogRows(false, group, { isDocked }).map((row) => ({
      id: row.id,
      label: intl.formatMessage(row.label),
      keys: row.binding,
    })),
  }));
  useShortcutGroup(groups[0]!);
  useShortcutGroup(groups[1]!);
  useShortcutGroup({
    ...groups[2]!,
    settings: [
      {
        id: "content-editor-hint-bar",
        label: intl.formatMessage(messages.showHintBar),
        checked: !ui.shortcutHintsHidden,
        onCheckedChange: (checked) => ui.setShortcutHintsHidden(!checked),
      },
    ],
  });
}
