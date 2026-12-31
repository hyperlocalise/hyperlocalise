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

import { cn } from "@/lib/primitives/cn";

/**
 * Marks the letters after a character limit. The line keeps the mark visible for people who don't
 * see the red, and it isn't crossed out, which is how removed text looks.
 */
export const overLimitMarkClassName =
  "box-decoration-clone bg-destructive-muted text-destructive shadow-[inset_0_-1.5px_0_var(--destructive)]";

export function OverLimitMark({
  children,
  hideText = false,
}: {
  children: ReactNode;
  /** For a mark that lies behind a text box, which draws the text itself. */
  hideText?: boolean;
}) {
  return (
    <mark data-over-limit="" className={cn(overLimitMarkClassName, hideText && "text-transparent")}>
      {children}
    </mark>
  );
}
