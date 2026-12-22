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
import { useCallback } from "react";

type OpenChangeDetails = {
  reason: string;
  event: Event;
  cancel: () => void;
  allowPropagation: () => void;
};

/**
 * Base UI doesn't know about ui-sdk popups, so Escape in a menu would also close the dialog
 * around it. This lets the menu take the key first. Remove it once dialogs use ui-sdk (HL-1801).
 */
export function useEscapeAfterNestedPopup<Details extends OpenChangeDetails>(
  onOpenChange: ((open: boolean, details: Details) => void) | undefined,
) {
  return useCallback(
    (open: boolean, details: Details) => {
      const target = details.event.target as Element | null;
      // The event's target, not the focused element: the popup may already have closed.
      // No `instanceof Element`: a popout window has its own Element class.
      const fromPopup = Boolean(target?.closest?.("[popover]"));
      if (!open && details.reason === "escape-key" && fromPopup) {
        details.cancel();
        details.allowPropagation();
        return;
      }
      onOpenChange?.(open, details);
    },
    [onOpenChange],
  );
}
