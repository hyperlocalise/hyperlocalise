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

/** Dims the page behind a dialog. The tone comes from the component. */
export const MODAL_BACKDROP_CLASS_NAME =
  "fixed inset-0 transition-opacity duration-enter ease-out-quint data-starting-style:opacity-0 data-ending-style:opacity-0 data-ending-style:duration-exit supports-backdrop-filter:backdrop-blur-xs";

/**
 * A panel in the middle of the screen. Dialogs belong to the page rather than to a trigger, so they
 * grow from their own center. They leave faster than they arrive, and only fade under reduced
 * motion. Auto margins center it, so the scale needs no translate beside it. `content-start` keeps the
 * panel as tall as its content in WebKit, which otherwise stretches a grid with `inset-0` over the
 * whole screen, whatever its height says.
 */
export const MODAL_PANEL_CLASS_NAME =
  "fixed inset-0 m-auto grid h-fit w-full content-start overflow-visible rounded-lg bg-surface-raised text-popover-foreground shadow-raised ring-1 ring-border outline-none transition-[opacity,scale] duration-enter ease-out-quint data-starting-style:opacity-0 data-ending-style:opacity-0 data-ending-style:duration-exit motion-safe:data-starting-style:scale-95 motion-safe:data-ending-style:scale-95";
