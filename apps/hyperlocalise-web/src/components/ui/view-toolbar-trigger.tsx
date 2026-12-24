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
import type { ReactNode } from "react";

import { Shortcut } from "@/components/ui/shortcuts/shortcut";

/** Icon-only toolbar triggers: round, 32px, with 18px glyphs. */
export const VIEW_TOOLBAR_TRIGGER_CLASS = "rounded-full [&_svg:not([class*='size-'])]:size-[18px]";

/** A control's name in its tooltip, with its shortcut. */
export function ViewToolbarTooltipBody({
  label,
  shortcut,
}: {
  label: ReactNode;
  shortcut?: string | null;
}) {
  return (
    <>
      <span>{label}</span>
      {shortcut ? <Shortcut keys={shortcut} /> : null}
    </>
  );
}
