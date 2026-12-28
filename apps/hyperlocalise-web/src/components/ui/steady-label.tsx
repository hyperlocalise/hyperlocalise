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
import { Children, type ReactNode } from "react";

import { cn } from "@/lib/primitives/cn";

/**
 * The label of a button whose words change, such as "Show source" and "Hide source". Pass everything
 * it can say: it keeps the width of the longest, so the buttons beside it stay where they are.
 */
export function SteadyLabel({ children, shown }: { children: ReactNode; shown: number }) {
  return (
    <span data-slot="steady-label" className="grid text-start *:[grid-area:1/1]">
      {Children.map(children, (label, index) => (
        <span
          aria-hidden={index !== shown || undefined}
          className={cn(index !== shown && "invisible")}
        >
          {label}
        </span>
      ))}
    </span>
  );
}
