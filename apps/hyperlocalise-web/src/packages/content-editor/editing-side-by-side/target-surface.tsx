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

import { SIDE_BY_SIDE_TARGET_AREA_CLASS_NAME } from "./columns";

/**
 * What lies under the translation in Compact rows, from the row's top line to its bottom line and
 * to its end. The source and the columns before it are on grey, which people only read, and the
 * translation is on white, which they write. Put it before the translation in the row: it takes the
 * same grid area, so it adds no height, and needs no z-index.
 */
export function TargetSurface({
  place,
  locked = false,
}: {
  place: "row" | "header";
  /** Nobody can change this translation now, so it stays on the grey of its row. */
  locked?: boolean;
}) {
  return (
    // oxlint-disable-next-line hyperlocalise/no-raw-html -- its place is a named grid area
    <div
      aria-hidden
      data-slot="target-surface"
      className={cn(
        SIDE_BY_SIDE_TARGET_AREA_CLASS_NAME,
        "pointer-events-none -me-(--editor-cell-px) self-stretch border-s border-border",
        place === "row" ? "-my-(--editor-row-py)" : "-my-(--editor-header-py)",
        !locked && "bg-background",
      )}
    />
  );
}
