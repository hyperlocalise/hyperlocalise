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
import * as React from "react";

import type { LayoutBreakpoint } from "./layout/tokens";

export type VisuallyHiddenTagName = "span" | "div" | "p" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6";

export type VisuallyHiddenProps = Omit<React.HTMLAttributes<HTMLElement>, "className" | "style"> & {
  tagName?: VisuallyHiddenTagName;
  /** Hides the text only in narrower windows, such as the label of a button that keeps its icon. */
  below?: LayoutBreakpoint;
  /**
   * Hides the text only where a table has little room for its columns, such as the word of a badge
   * whose icon stays. On phones, where a row is a card, the text shows.
   */
  inNarrowTable?: boolean;
};

const belowClassNames = {
  small: "max-sm:sr-only",
  medium: "max-md:sr-only",
  large: "max-lg:sr-only",
} as const satisfies Record<LayoutBreakpoint, string>;

/** Text for screen readers only, such as a label for an icon or a heading for a region. */
function VisuallyHidden({
  tagName: Tag = "span",
  below,
  inNarrowTable,
  ...props
}: VisuallyHiddenProps) {
  return (
    <Tag
      data-slot="visually-hidden"
      {...props}
      className={inNarrowTable ? "sm:@max-6xl:sr-only" : below ? belowClassNames[below] : "sr-only"}
    />
  );
}

export { VisuallyHidden };
