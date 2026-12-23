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
import { useEffect } from "react";
import { useIntl } from "react-intl";

import { useIsMac } from "@/hooks/use-is-mac";

import { SHORTCUT_PRIORITY, shortcutStore } from "./shortcut-store";
import { HELP_SHORTCUT, ShortcutsDialog } from "./shortcuts-dialog";
import { shortcutsMessages as messages } from "./shortcuts.messages";
import { useShortcutGroup } from "./use-shortcut-group";

export const SHORTCUT_HINT_HOLD_MS = 1000;

/** Opens the shortcut list on its keys, and shows key hints while Ctrl or Cmd is held. Mount once. */
export function ShortcutHost() {
  const intl = useIntl();
  useRevealWhileHeld();
  useEffect(() => {
    shortcutStore.loadPreferences();
    return () => shortcutStore.setHelpOpen(false);
  }, []);
  useShortcutGroup({
    id: "everywhere",
    label: intl.formatMessage(messages.everywhere),
    priority: SHORTCUT_PRIORITY.everywhere,
    shortcuts: [
      {
        id: "shortcut-list",
        label: intl.formatMessage(messages.openList),
        keys: HELP_SHORTCUT,
        run: () => shortcutStore.setHelpOpen(true),
      },
    ],
  });
  return <ShortcutsDialog />;
}

/** Any other key cancels, so an ordinary shortcut never flashes the hints. */
function useRevealWhileHeld() {
  const isMac = useIsMac();
  useEffect(() => {
    const modifierKey = isMac ? "Meta" : "Control";
    let timer: number | undefined;
    const hide = () => {
      window.clearTimeout(timer);
      shortcutStore.setRevealed(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === modifierKey && event.repeat) {
        return;
      }
      hide();
      const otherModifier =
        event.shiftKey || event.altKey || (isMac ? event.ctrlKey : event.metaKey);
      if (event.key === modifierKey && !otherModifier) {
        timer = window.setTimeout(() => shortcutStore.setRevealed(true), SHORTCUT_HINT_HOLD_MS);
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === modifierKey) {
        hide();
      }
    };
    // ⌘-Tab and similar leave the page without a keyup.
    const onVisibilityChange = () => {
      if (document.hidden) {
        hide();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("blur", hide);
    window.addEventListener("pointerdown", hide, true);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      hide();
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("blur", hide);
      window.removeEventListener("pointerdown", hide, true);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [isMac]);
}
