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
import type { DependencyList } from "react";
import { isComposing } from "@ui-sdk/core";
import { matchesShortcut } from "@ui-sdk/core/shortcuts";
import { activeKeys } from "@/components/ui/shortcuts/shortcut-keys";
import { shortcutStore } from "@/components/ui/shortcuts/shortcut-store";
import { useHotkeys as useAnyKey, type HotkeyCallback, type Options } from "react-hotkeys-hook";

type HotkeyOptions = Omit<Options, "ignoreEventWhen" | "useKey"> & {
  ignoreEventWhen?: (event: KeyboardEvent) => boolean;
};

/** Key names our bindings use, in the form ui-sdk reads. */
const KEY_ALIASES: Record<string, string> = {
  slash: "/",
  period: ".",
  comma: ",",
  colon: ":",
  semicolon: ";",
};

/** Turns `"mod+arrowleft, mod+slash"` into ui-sdk's `"mod+arrowleft mod+/"`. */
function toShortcut(hotkeys: string): string {
  return hotkeys
    .split(",")
    .map((hotkey) =>
      hotkey
        .trim()
        .split("+")
        .map((key) => KEY_ALIASES[key] ?? key)
        .join("+"),
    )
    .join(" ");
}

/** A dialog or sheet already has the keyboard; page shortcuts wait. */
export function hasOpenShortcutModal(root: ParentNode = document): boolean {
  return root.querySelector('[role="dialog"], [role="alertdialog"]') !== null;
}

/** Read on each press, so the result never goes stale. */
function isApplePlatform() {
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform);
}

/**
 * `useHotkeys` from `react-hotkeys-hook`, matching the character a key types instead of its place
 * on a US keyboard. The library's own matching runs Redo for Ctrl+Z on a German keyboard, and never
 * matches `?`, which needs Shift. Letters outside the Latin alphabet still match by position.
 */
export function useHotkeys(
  hotkeys: string,
  callback: HotkeyCallback,
  { ignoreEventWhen, ...options }: HotkeyOptions = {},
  dependencies?: DependencyList,
) {
  const shortcut = toShortcut(hotkeys);
  return useAnyKey(
    "*",
    callback,
    {
      ...options,
      ignoreEventWhen: (event) =>
        // The key belongs to the word an input method is composing, such as a Japanese one.
        isComposing(event) ||
        !matchesShortcut(
          event,
          activeKeys(shortcut, shortcutStore.singleKeysEnabled),
          isApplePlatform(),
        ) ||
        (ignoreEventWhen?.(event) ?? false),
    },
    dependencies,
  );
}
