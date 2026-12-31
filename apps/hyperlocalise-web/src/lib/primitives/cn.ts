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
import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// tailwind-merge only knows Tailwind's own names. Without these, a call site's `shadow-none` or
// `z-50` would not replace a component's `shadow-raised` or `z-popover`: both classes would stay.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      shadow: ["resting", "raised", "floating"],
      ease: ["out-quint"],
      text: ["2xs"],
    },
    classGroups: {
      size: ["size-icon"],
      z: ["z-notice", "z-docked", "z-panel", "z-popover"],
      duration: [
        "duration-enter",
        "duration-exit",
        "duration-feedback",
        "duration-move",
        "duration-progress",
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
