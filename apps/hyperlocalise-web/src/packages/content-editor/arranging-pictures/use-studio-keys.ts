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
import { isComposing } from "@ui-sdk/core";

import { isTypingTarget } from "@/components/ui/shortcuts/shortcut-keys";
import { shortcutStore } from "@/components/ui/shortcuts/shortcut-store";

export const WIDE_KEY = "f";
export const ONLY_PICTURE_KEY = "h";

/**
 * How much of the screen the picture takes: with everything around it, as large as it gets between
 * its floating panels, or alone.
 */
export type StudioView = "studio" | "wide" | "picture";

/** Who keeps the view: the app, because it also makes room around the studio. */
export type StudioViews = { view: StudioView; onViewChange: (view: StudioView) => void };

/** F for the wide view, H for only the picture. Not in fields, in dialogs, or while keys are off. */
export function useStudioKeys(views: StudioViews | undefined) {
  const view = views?.view;
  const onViewChange = views?.onViewChange;
  useEffect(() => {
    if (!view || !onViewChange) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const next = nextStudioView(view, key);
      if (
        !next ||
        event.defaultPrevented ||
        event.repeat ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        // Esc always leads out, also for people who turned the single keys off.
        (key !== "escape" && !shortcutStore.singleKeysEnabled) ||
        isComposing(event) ||
        isTypingTarget(event.target) ||
        document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')
      )
        return;
      event.preventDefault();
      onViewChange(next);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [view, onViewChange]);
}

export function nextStudioView(view: StudioView, key: string): StudioView | null {
  if (key === WIDE_KEY) return view === "wide" ? "studio" : "wide";
  // The picture alone is the wide view without its panels, so it goes back there.
  if (key === ONLY_PICTURE_KEY) return view === "picture" ? "wide" : "picture";
  if (key === "escape" && view === "picture") return "wide";
  return null;
}
