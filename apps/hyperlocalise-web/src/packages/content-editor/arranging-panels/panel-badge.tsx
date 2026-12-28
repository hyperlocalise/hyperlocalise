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
import { cn } from "@/lib/primitives/cn";

/** How many things a panel holds, and how much they matter. */
export type ContentEditorPanelCount = {
  count: number;
  tone: "alert" | "warning" | "success" | "count";
};

/** Counts past this show as "99+" so the badge stays on the icon. */
const MAX_SHOWN_COUNT = 99;

const TONE_CLASS_NAMES: Record<ContentEditorPanelCount["tone"], string> = {
  alert: "bg-destructive-solid text-white",
  warning: "bg-warning-solid text-warning-foreground",
  success: "bg-success-solid text-success-foreground",
  count: "bg-foreground text-background",
};

/**
 * A panel's count, pinned to the top end of its rail icon or set after its tab name. The
 * tab's accessible name carries the count, so the badge itself is hidden from readers.
 */
export function ContentEditorViewBadge({
  badge,
  pinned = false,
}: {
  badge: ContentEditorPanelCount;
  /** Over the corner of a rail icon, rather than inline after a tab name. */
  pinned?: boolean;
}) {
  return (
    <span
      aria-hidden
      data-slot="view-badge"
      data-tone={badge.tone}
      className={cn(
        "min-w-4 rounded-full px-1 text-center text-2xs leading-4 font-medium tabular-nums",
        pinned && "pointer-events-none absolute -end-2 -top-1.5 ring-2 ring-muted-opaque",
        TONE_CLASS_NAMES[badge.tone],
      )}
    >
      {badge.count > MAX_SHOWN_COUNT ? `${MAX_SHOWN_COUNT}+` : badge.count}
    </span>
  );
}
