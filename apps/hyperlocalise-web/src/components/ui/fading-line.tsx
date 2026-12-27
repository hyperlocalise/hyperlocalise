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
import { useState, type ReactNode } from "react";

import { cn } from "@/lib/primitives/cn";

/**
 * One line that says what the agent does now. A new line fades in over the old one's place, and the
 * first one is just there. Put `Shimmer` inside it, never around it: a moving part inside
 * `Shimmer` turns its text invisible.
 */
export function FadingLine({ lineKey, children }: { lineKey: string; children: ReactNode }) {
  const [firstKey] = useState(lineKey);

  return (
    <span key={lineKey} className={cn("block truncate", lineKey !== firstKey && "agent-line-in")}>
      {children}
    </span>
  );
}
