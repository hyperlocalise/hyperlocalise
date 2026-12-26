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
import { useEffect, type RefObject } from "react";

/*
 * A drag only starts once the pointer has moved 6px from where a tab was pressed, so a
 * quick click on a tab never moves it.
 *
 * `Workspace` starts its pointer drags after 5px and has no option for it, so until the
 * pointer is 6px away its moves are held back from the workspace. Mouse drags between
 * windows (while a popout is open) are the browser's own drag and drop, which starts at
 * the browser's threshold.
 */

export const CONTENT_EDITOR_DRAG_THRESHOLD_PX = 6;

/** Elements that start a drag when pressed: tabs, rail icons and tabset drag handles. */
const DRAGGABLE_SELECTOR = "[data-tab], [data-tabset-drag-handle]";

type Press = { pointerId: number; x: number; y: number };

/** True while a move from `press` to (`x`, `y`) is still too short to start a drag. */
export function isWithinDragThreshold(press: Press, x: number, y: number) {
  return Math.hypot(x - press.x, y - press.y) < CONTENT_EDITOR_DRAG_THRESHOLD_PX;
}

/** Holds pointer moves back from the workspace in `containerRef` until a press moves 6px. */
export function useContentEditorDragThreshold(containerRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const container = containerRef.current;
    const view = container?.ownerDocument.defaultView;
    if (!container || !view) {
      return;
    }
    let press: Press | null = null;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const draggable = target?.closest(DRAGGABLE_SELECTOR);
      press =
        event.isPrimary && event.button === 0 && draggable && container.contains(draggable)
          ? { pointerId: event.pointerId, x: event.clientX, y: event.clientY }
          : null;
    };
    // Window capture runs before the workspace's own listeners on the document.
    const onPointerMove = (event: PointerEvent) => {
      if (!press || event.pointerId !== press.pointerId) {
        return;
      }
      if (isWithinDragThreshold(press, event.clientX, event.clientY)) {
        event.stopImmediatePropagation();
        return;
      }
      press = null;
    };
    const onPointerEnd = () => {
      press = null;
    };

    view.addEventListener("pointerdown", onPointerDown, true);
    view.addEventListener("pointermove", onPointerMove, true);
    view.addEventListener("pointerup", onPointerEnd, true);
    view.addEventListener("pointercancel", onPointerEnd, true);
    return () => {
      view.removeEventListener("pointerdown", onPointerDown, true);
      view.removeEventListener("pointermove", onPointerMove, true);
      view.removeEventListener("pointerup", onPointerEnd, true);
      view.removeEventListener("pointercancel", onPointerEnd, true);
    };
  }, [containerRef]);
}
