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
// A square icon button uses the full box for pointer input and keyboard focus.
// Its glyph size is independent of that box, including the legacy compact icon.
const CONTROL_ICONS = {
  xs: "[&_svg:not([class*='size-'])]:size-3",
  compact: "[&_svg:not([class*='size-'])]:size-3.5",
  default: "[&_svg:not([class*='size-'])]:size-4",
} as const;

const CONTROL_SIZES = {
  xs: { height: "h-6", square: "size-6", padding: "px-2.5", gap: "gap-1", icon: CONTROL_ICONS.xs },
  compact: {
    height: "h-7",
    square: "size-7",
    padding: "px-2.5",
    gap: "gap-1",
    icon: CONTROL_ICONS.compact,
  },
  sm: {
    height: "h-8",
    square: "size-8",
    padding: "px-3",
    gap: "gap-1",
    icon: CONTROL_ICONS.default,
  },
  default: {
    height: "h-9",
    square: "size-9",
    padding: "px-3",
    gap: "gap-1.5",
    icon: CONTROL_ICONS.default,
  },
  lg: {
    height: "h-10",
    square: "size-10",
    padding: "px-4",
    gap: "gap-1.5",
    icon: CONTROL_ICONS.default,
  },
} as const;

type FieldControlSize = Exclude<keyof typeof CONTROL_SIZES, "xs">;

export { CONTROL_ICONS, CONTROL_SIZES, type FieldControlSize };
