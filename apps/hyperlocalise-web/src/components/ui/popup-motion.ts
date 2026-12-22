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

/**
 * How anchored popups open and close. They grow out of their trigger, leave faster than they
 * arrive, and only fade under reduced motion. Transitions, so closing one that is still opening
 * turns it around instead of starting over.
 */
export const POPUP_MOTION_CLASS_NAME =
  "origin-(--transform-origin) transition-[opacity,scale] duration-enter ease-out-quint data-starting-style:opacity-0 data-ending-style:opacity-0 data-ending-style:duration-exit motion-safe:not-data-[presentation=sheet]:data-starting-style:scale-96 motion-safe:not-data-[presentation=sheet]:data-ending-style:scale-96";
