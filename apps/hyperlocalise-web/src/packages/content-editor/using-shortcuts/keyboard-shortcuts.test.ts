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
import { describe, expect, it } from "vite-plus/test";

import {
  CONTENT_EDITOR_SHORTCUT_GROUPS,
  CONTENT_EDITOR_SHORTCUTS,
  getCatShortcutAriaKeys,
  getCatShortcutBinding,
  getCatShortcutDialogRows,
  getCatShortcutKeys,
  getCatShortcutLabel,
  getModKeyLabel,
} from "./keyboard-shortcuts";

describe("cat keyboard shortcuts", () => {
  it("uses command key labels on macOS", () => {
    expect(getModKeyLabel(true)).toBe("⌘");
    expect(getCatShortcutKeys(true, "approve")).toEqual(["⌘", "↵"]);
    expect(getCatShortcutKeys(true, "findContext")).toEqual(["⌘", "K"]);
    expect(getCatShortcutKeys(true, "previous")).toEqual(["⌘", "←"]);
    expect(getCatShortcutKeys(true, "next")).toEqual(["⌘", "→"]);
    expect(getCatShortcutLabel(true, "approve")).toBe("⌘↵");
    expect(getCatShortcutLabel(true, "previous")).toBe("⌘←");
    expect(getCatShortcutLabel(true, "next")).toBe("⌘→");
  });

  it("uses control key labels on Windows", () => {
    expect(getModKeyLabel(false)).toBe("Ctrl");
    expect(getCatShortcutKeys(false, "approve")).toEqual(["Ctrl", "Enter"]);
    expect(getCatShortcutKeys(false, "findContext")).toEqual(["Ctrl", "K"]);
    expect(getCatShortcutKeys(false, "previous")).toEqual(["Ctrl", "←"]);
    expect(getCatShortcutKeys(false, "next")).toEqual(["Ctrl", "→"]);
    expect(getCatShortcutLabel(false, "approve")).toBe("Ctrl+Enter");
    expect(getCatShortcutLabel(false, "previous")).toBe("Ctrl+←");
    expect(getCatShortcutLabel(false, "next")).toBe("Ctrl+→");
  });

  it("formats aria-keyshortcuts values per platform", () => {
    expect(getCatShortcutAriaKeys(true, "toggleDetailsPanel")).toBe("Meta+Alt+B");
    expect(getCatShortcutAriaKeys(false, "clearTarget")).toBe("Control+Shift+Backspace");
  });

  it("collapses translation memory shortcuts into one dialog row", () => {
    const rows = getCatShortcutDialogRows(true, "editing");
    const ids = rows.map((row) => row.id);

    expect(ids).toContain("useSuggestion1");
    expect(ids).not.toContain("useSuggestion2");
    expect(ids).not.toContain("useSuggestion3");
    expect(rows.find((row) => row.id === "useSuggestion1")?.keys).toEqual(["⌥", "1–3"]);
  });

  it("shows easier keys for the letter case on macOS, where F3 is a system key", () => {
    expect(getCatShortcutLabel(true, "switchLetterCase")).toBe("⌘⇧U");
    expect(getCatShortcutLabel(false, "switchLetterCase")).toBe("Shift+F3");
    expect(getCatShortcutAriaKeys(true, "switchLetterCase")).toBe("Meta+Shift+U");
    const keys = (isMac: boolean) =>
      getCatShortcutDialogRows(isMac, "editing").find((row) => row.id === "switchLetterCase")?.keys;
    expect(keys(true)).toEqual(["⌘", "⇧", "U"]);
    expect(keys(false)).toEqual(["Shift", "F3"]);
  });

  it("shows a key for inserting a tag that works without Fn on macOS", () => {
    expect(getCatShortcutLabel(false, "insertNextTag")).toBe("F8");
    expect(getCatShortcutLabel(true, "insertNextTag")).toBe("⌥⇧T");
    expect(getCatShortcutBinding(true, "insertNextTag")).toBe("alt+shift+T");
    expect(getCatShortcutLabel(false, "removeAllTags")).toBe("Ctrl+F8");
  });

  it("uses each key for one thing only", () => {
    const keys = Object.values(CONTENT_EDITOR_SHORTCUTS).flatMap(({ hotkey }) =>
      hotkey.split(", "),
    );
    expect(keys.filter((key, index) => keys.indexOf(key) !== index)).toEqual([]);
  });

  it("lists the translation memory search shortcut in the editing group", () => {
    const row = getCatShortcutDialogRows(true, "editing").find(
      (candidate) => candidate.id === "searchTranslationMemory",
    );
    expect(row?.keys).toEqual(["⌘", "⇧", "F"]);
    expect(getCatShortcutKeys(false, "searchTranslationMemory")).toEqual(["Ctrl", "Shift", "F"]);
  });

  it("binds no hotkey twice", () => {
    const hotkeys = Object.values(CONTENT_EDITOR_SHORTCUTS).flatMap((shortcut) =>
      shortcut.hotkey.split(",").map((binding) => binding.trim()),
    );
    expect(new Set(hotkeys).size).toBe(hotkeys.length);
  });

  it("lists every shortcut in exactly one dialog group", () => {
    const ids = CONTENT_EDITOR_SHORTCUT_GROUPS.flatMap((group) =>
      getCatShortcutDialogRows(false, group).map((row) => row.id),
    );

    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expect.arrayContaining(["saveDraft", "searchStrings"]));
    // The app lists its own shortcut list, so the editor doesn't repeat it.
    expect(ids).not.toContain("openShortcuts");
  });

  it("lists layout shortcuts only for the dockable workspace", () => {
    const ids = (isDocked: boolean) =>
      getCatShortcutDialogRows(false, "workspace", { isDocked }).map((row) => row.id);
    expect(ids(false)).not.toContain("resetLayout");
    expect(ids(true)).toEqual(
      expect.arrayContaining(["focusPanel", "toggleBottomPanel", "maximizeCenter", "resetLayout"]),
    );
    expect(
      getCatShortcutDialogRows(false, "workspace", { isDocked: true }).find(
        (row) => row.id === "focusPanel",
      )?.keys,
    ).toEqual(["Ctrl", "Alt", "1–9"]);
  });
});
