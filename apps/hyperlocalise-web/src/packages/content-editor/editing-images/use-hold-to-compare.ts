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
import { useEffect, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { isComposing } from "@ui-sdk/core";

import { isTypingTarget } from "@/components/ui/shortcuts/shortcut-keys";
import { shortcutStore } from "@/components/ui/shortcuts/shortcut-store";

export const HOLD_TO_COMPARE_KEY = "s";

/**
 * True while S or the pointer is held down, to see the original in place of the localised image.
 * Spread `buttonProps` on the button for it. Only for a picture on the page: S is left alone in
 * fields, in dialogs, and when people have turned single key shortcuts off.
 */
export function useHoldToCompare(enabled: boolean) {
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const release = () => setHeld(false);
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== HOLD_TO_COMPARE_KEY ||
        event.defaultPrevented ||
        event.repeat ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        !shortcutStore.singleKeysEnabled ||
        isComposing(event) ||
        isTypingTarget(event.target) ||
        document.querySelector('[role="dialog"], [role="alertdialog"]')
      )
        return;
      setHeld(true);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === HOLD_TO_COMPARE_KEY) release();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("blur", release);
      release();
    };
  }, [enabled]);

  return {
    held: enabled && held,
    buttonProps: {
      onPointerDown: () => setHeld(true),
      // Space and Enter hold it too, for people who can't use a pointer.
      onKeyDown: (event: ReactKeyboardEvent) => {
        if (event.key === " " || event.key === "Enter") setHeld(true);
      },
      onKeyUp: () => setHeld(false),
      onBlur: () => setHeld(false),
    },
  };
}
