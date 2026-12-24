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
import type { ElementType, ReactNode } from "react";

import { cn } from "@/lib/primitives/cn";

export interface TextShimmerProps {
  children: ReactNode;
  as?: ElementType;
  className?: string;
}

/** Text with a highlight sweeping through it while an agent works. Still under reduced motion. */
export function Shimmer({ children, as: Component = "p", className }: TextShimmerProps) {
  return <Component className={cn("agent-shimmer", className)}>{children}</Component>;
}
