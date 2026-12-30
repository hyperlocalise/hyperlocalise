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
import type { MessageDescriptor } from "react-intl";

import { formatKeyCaps, joinKeyCaps } from "@/components/ui/shortcuts/shortcut-keys";
import { contentEditorShortcutsDialogMessages as messages } from "./keyboard-shortcuts.messages";

type ShortcutKeyToken =
  | "mod"
  | "shift"
  | "alt"
  | "enter"
  | "backspace"
  | "left"
  | "right"
  | "up"
  | "down"
  | "esc"
  | (string & {});

export type ContentEditorShortcutGroup = "editing" | "navigation" | "workspace";

type ContentEditorShortcutDefinition = {
  /** `useHotkeys` binding. Matches the character typed, whatever the keyboard layout. */
  hotkey: string;
  keys: readonly ShortcutKeyToken[];
  /** The keys shown on Apple keyboards, when others are easier there. */
  macKeys?: readonly ShortcutKeyToken[];
  label: MessageDescriptor;
  group: ContentEditorShortcutGroup;
  /** Keys shown in the dialog when one row stands for several bindings. */
  dialogKeys?: readonly ShortcutKeyToken[];
  /** Another binding for the same action, registered outside this registry. */
  alternateKeys?: readonly ShortcutKeyToken[];
  /** Covered by another row in the shortcuts dialog. */
  hiddenFromDialog?: boolean;
  /** Only works in the dockable workspace, so the dialog lists it only there. */
  dockingOnly?: boolean;
};

/** Ctrl/⌘+Alt+1 to 9: the panels on screen, in layout order. */
const FOCUS_PANEL_HOTKEYS = Array.from({ length: 9 }, (_, index) => `mod+alt+${index + 1}`);

export const CONTENT_EDITOR_SHORTCUTS = {
  approve: {
    hotkey: "mod+enter",
    keys: ["mod", "enter"],
    label: messages.approve,
    group: "editing",
  },
  saveDraft: {
    hotkey: "mod+s",
    keys: ["mod", "S"],
    label: messages.saveDraft,
    group: "editing",
  },
  copySource: {
    hotkey: "mod+shift+v",
    keys: ["mod", "shift", "V"],
    label: messages.copySource,
    group: "editing",
  },
  clearTarget: {
    hotkey: "mod+shift+backspace",
    keys: ["mod", "shift", "backspace"],
    label: messages.clearTarget,
    group: "editing",
  },
  // The keys of Word, Phrase and memoQ. On a Mac, F3 opens Mission Control unless you hold Fn.
  // Cmd, not Mod: Ctrl+Shift+U types a character by its code on Linux.
  switchLetterCase: {
    hotkey: "shift+f3, meta+shift+u",
    keys: ["shift", "F3"],
    macKeys: ["mod", "shift", "U"],
    label: messages.switchLetterCase,
    group: "editing",
  },
  // On a Mac, F8 is Play/Pause unless you hold Fn. Chrome on Windows moves to its
  // toolbar with Alt+Shift+T, so only Macs show it.
  insertNextTag: {
    hotkey: "f8, alt+shift+t",
    keys: ["F8"],
    macKeys: ["alt", "shift", "T"],
    label: messages.insertNextTag,
    group: "editing",
  },
  insertAllTags: {
    hotkey: "mod+shift+f8",
    keys: ["mod", "shift", "F8"],
    label: messages.insertAllTags,
    group: "editing",
  },
  removeAllTags: {
    hotkey: "mod+f8",
    keys: ["mod", "F8"],
    label: messages.removeAllTags,
    group: "editing",
  },
  // Alt+Shift: the browser keeps ⌘D for bookmarks.
  dictate: {
    hotkey: "alt+shift+d",
    keys: ["alt", "shift", "D"],
    label: messages.dictate,
    group: "editing",
  },
  useSuggestion1: {
    hotkey: "alt+1",
    keys: ["alt", "1"],
    label: messages.useSuggestion,
    group: "editing",
    dialogKeys: ["alt", "1–3"],
  },
  useSuggestion2: {
    hotkey: "alt+2",
    keys: ["alt", "2"],
    label: messages.useSuggestion,
    group: "editing",
    hiddenFromDialog: true,
  },
  useSuggestion3: {
    hotkey: "alt+3",
    keys: ["alt", "3"],
    label: messages.useSuggestion,
    group: "editing",
    hiddenFromDialog: true,
  },
  // Beside Alt+1 to 3, which use a match. Pressed once it asks, pressed again it uses the answer.
  aiSuggestion: {
    hotkey: "alt+0",
    keys: ["alt", "0"],
    label: messages.aiSuggestion,
    group: "editing",
  },
  findContext: {
    hotkey: "mod+k",
    keys: ["mod", "K"],
    label: messages.findContext,
    group: "editing",
  },
  searchTranslationMemory: {
    hotkey: "mod+shift+f",
    keys: ["mod", "shift", "F"],
    label: messages.searchTranslationMemory,
    group: "editing",
  },
  addComment: {
    hotkey: "mod+shift+m",
    keys: ["mod", "shift", "M"],
    label: messages.addComment,
    group: "editing",
  },
  // Alt+Shift: ⌘J opens the bottom panel, and the browser keeps ⌘⇧J and ⌘⌥J.
  splitSegment: {
    hotkey: "alt+shift+s",
    keys: ["alt", "shift", "S"],
    label: messages.splitSegment,
    group: "editing",
  },
  joinSegmentWithNext: {
    hotkey: "alt+shift+j",
    keys: ["alt", "shift", "J"],
    label: messages.joinSegmentWithNext,
    group: "editing",
  },
  previous: {
    hotkey: "mod+arrowleft, mod+arrowup",
    keys: ["mod", "left"],
    label: messages.previous,
    group: "navigation",
  },
  next: {
    hotkey: "mod+arrowright, mod+arrowdown",
    keys: ["mod", "right"],
    label: messages.next,
    group: "navigation",
  },
  previousUntranslated: {
    hotkey: "mod+shift+arrowup",
    keys: ["mod", "shift", "up"],
    label: messages.previousUntranslated,
    group: "navigation",
  },
  nextUntranslated: {
    hotkey: "mod+shift+arrowdown",
    keys: ["mod", "shift", "down"],
    label: messages.nextUntranslated,
    group: "navigation",
  },
  exitSelection: {
    hotkey: "escape",
    keys: ["esc"],
    label: messages.exitSelection,
    group: "navigation",
  },
  searchStrings: {
    hotkey: "slash",
    keys: ["/"],
    label: messages.searchStrings,
    group: "workspace",
  },
  // Not Ctrl+Shift+F, which searches translations.
  clearFilters: {
    hotkey: "alt+shift+f",
    keys: ["alt", "shift", "F"],
    label: messages.clearFilters,
    group: "workspace",
  },
  findReplace: {
    // Not Mod+H: Cmd+H hides the browser on macOS before the page sees it.
    hotkey: "mod+shift+h",
    keys: ["mod", "shift", "H"],
    label: messages.findReplace,
    group: "workspace",
  },
  toggleFilesPanel: {
    hotkey: "mod+b",
    keys: ["mod", "B"],
    label: messages.toggleFilesPanel,
    group: "workspace",
  },
  toggleDetailsPanel: {
    hotkey: "mod+alt+b",
    keys: ["mod", "alt", "B"],
    label: messages.toggleDetailsPanel,
    group: "workspace",
  },
  focusPanel: {
    hotkey: FOCUS_PANEL_HOTKEYS.join(", "),
    keys: ["mod", "alt", "1"],
    dialogKeys: ["mod", "alt", "1–9"],
    label: messages.focusPanel,
    group: "workspace",
    dockingOnly: true,
  },
  toggleBottomPanel: {
    hotkey: "mod+j",
    keys: ["mod", "J"],
    label: messages.toggleBottomPanel,
    group: "workspace",
    dockingOnly: true,
  },
  maximizeCenter: {
    hotkey: "mod+alt+enter",
    keys: ["mod", "alt", "enter"],
    label: messages.maximizeCenter,
    group: "workspace",
    dockingOnly: true,
  },
  resetLayout: {
    hotkey: "mod+alt+0",
    keys: ["mod", "alt", "0"],
    label: messages.resetLayout,
    group: "workspace",
    dockingOnly: true,
  },
  // As in Google Docs. Ctrl/⌘ with + and - stays the browser's zoom. A colon and a semicolon are
  // what Shift types on these two keys of a German or Nordic keyboard.
  largerText: {
    hotkey: "mod+shift+period, mod+shift+colon",
    keys: ["mod", "shift", "."],
    label: messages.largerText,
    group: "workspace",
  },
  smallerText: {
    hotkey: "mod+shift+comma, mod+shift+semicolon",
    keys: ["mod", "shift", ","],
    label: messages.smallerText,
    group: "workspace",
  },
  openShortcuts: {
    hotkey: "mod+slash",
    keys: ["mod", "/"],
    alternateKeys: ["?"],
    label: messages.openShortcuts,
    group: "workspace",
    // The app lists its own shortcut list, for every page.
    hiddenFromDialog: true,
  },
} as const satisfies Record<string, ContentEditorShortcutDefinition>;

export type ContentEditorShortcutId = keyof typeof CONTENT_EDITOR_SHORTCUTS;

export const CONTENT_EDITOR_SHORTCUT_GROUPS: readonly ContentEditorShortcutGroup[] = [
  "editing",
  "navigation",
  "workspace",
];

function shownKeys(definition: ContentEditorShortcutDefinition, isMac: boolean) {
  return (isMac && definition.macKeys) || definition.keys;
}

export function getModKeyLabel(isMac: boolean): string {
  return formatKeyCaps(["mod"], isMac)[0]!;
}

export function getCatShortcutKeys(isMac: boolean, shortcut: ContentEditorShortcutId): string[] {
  return formatKeyCaps(shownKeys(CONTENT_EDITOR_SHORTCUTS[shortcut], isMac), isMac);
}

export function getCatShortcutLabel(isMac: boolean, shortcut: ContentEditorShortcutId): string {
  const keys = getCatShortcutKeys(isMac, shortcut);
  return joinKeyCaps(keys, isMac);
}

/** The keys in the form the shared shortcut components read, such as `"mod+shift+V"`. */
export function getCatShortcutBinding(isMac: boolean, shortcut: ContentEditorShortcutId): string {
  return shownKeys(CONTENT_EDITOR_SHORTCUTS[shortcut], isMac).join("+");
}

const ARIA_KEY_NAMES: Record<string, string> = {
  shift: "Shift",
  alt: "Alt",
  enter: "Enter",
  backspace: "Backspace",
  esc: "Escape",
  left: "ArrowLeft",
  right: "ArrowRight",
  up: "ArrowUp",
  down: "ArrowDown",
};

/** Value for `aria-keyshortcuts`. */
export function getCatShortcutAriaKeys(isMac: boolean, shortcut: ContentEditorShortcutId): string {
  return shownKeys(CONTENT_EDITOR_SHORTCUTS[shortcut], isMac)
    .map((key) => (key === "mod" ? (isMac ? "Meta" : "Control") : (ARIA_KEY_NAMES[key] ?? key)))
    .join("+");
}

export function getCatShortcutHotkey(shortcut: ContentEditorShortcutId): string {
  return CONTENT_EDITOR_SHORTCUTS[shortcut].hotkey;
}

export type ContentEditorShortcutDialogRow = {
  id: ContentEditorShortcutId;
  label: MessageDescriptor;
  /** Every way to run it, in the form the shared shortcut list reads. */
  binding: string;
  keys: string[];
  alternateKeys?: string[];
};

export function getCatShortcutDialogRows(
  isMac: boolean,
  group: ContentEditorShortcutGroup,
  { isDocked = false }: { isDocked?: boolean } = {},
): ContentEditorShortcutDialogRow[] {
  return (Object.keys(CONTENT_EDITOR_SHORTCUTS) as ContentEditorShortcutId[]).flatMap((id) => {
    const definition: ContentEditorShortcutDefinition = CONTENT_EDITOR_SHORTCUTS[id];
    if (
      definition.group !== group ||
      definition.hiddenFromDialog ||
      (definition.dockingOnly && !isDocked)
    ) {
      return [];
    }

    return [
      {
        id,
        label: definition.label,
        binding: [
          definition.dialogKeys ?? shownKeys(definition, isMac),
          definition.alternateKeys ?? [],
        ]
          .filter((keys) => keys.length > 0)
          .map((keys) => keys.join("+"))
          .join(" "),
        keys: formatKeyCaps(definition.dialogKeys ?? shownKeys(definition, isMac), isMac),
        alternateKeys: definition.alternateKeys
          ? formatKeyCaps(definition.alternateKeys, isMac)
          : undefined,
      },
    ];
  });
}
