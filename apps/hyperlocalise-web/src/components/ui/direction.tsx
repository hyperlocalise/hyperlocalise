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
import {
  DirectionProvider as BaseDirectionProvider,
  useDirection,
  type TextDirection,
} from "@base-ui/react/direction-provider";
import type { ReactNode } from "react";

/**
 * The page's reading direction, for components that need it in JavaScript: arrow keys, scroll
 * offsets, libraries with a direction option. Styles should use start/end classes instead.
 *
 * Base UI components read it from here. ui-sdk components read `dir` from the page.
 */
export function DirectionProvider({
  direction,
  children,
}: {
  direction: TextDirection;
  children: ReactNode;
}) {
  return <BaseDirectionProvider direction={direction}>{children}</BaseDirectionProvider>;
}

export { useDirection, type TextDirection };
