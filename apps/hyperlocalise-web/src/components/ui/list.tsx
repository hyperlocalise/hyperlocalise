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

import { type LayoutSpace, gapClassNames } from "@/components/ui/layout/tokens";
import { cn } from "@/lib/primitives/cn";

type ListElementProps<Tag extends keyof React.JSX.IntrinsicElements> = Omit<
  React.ComponentPropsWithRef<Tag>,
  "className" | "style"
>;

const frameClassNames = {
  none: undefined,
  outline: "rounded-xl border border-border",
  card: "rounded-xl border border-border bg-card",
} as const;

const sizeClassNames = {
  inherit: undefined,
  small: "text-sm",
  xsmall: "text-xs",
} as const;

const toneClassNames = {
  inherit: undefined,
  content: "text-foreground",
  subtle: "text-muted-foreground",
} as const;

const maxHeightClassNames = {
  none: undefined,
  small: "max-h-40 overflow-y-auto",
  medium: "max-h-64 overflow-y-auto",
  large: "max-h-96 overflow-y-auto",
} as const;

const markerClassNames = {
  none: "list-none",
  disc: "list-disc ps-5",
  decimal: "list-decimal ps-5",
} as const;

// Items read their padding from the list. Every list sets both variables, so a list nested in
// an item starts from its own padding.
const itemPaddingClassNames = {
  none: "[--list-item-px:0px] [--list-item-py:0px]",
  compact: "[--list-item-py:--spacing(2)]",
  default: "[--list-item-py:--spacing(3)]",
} as const;

type ListSharedProps = {
  size?: keyof typeof sizeClassNames;
  tone?: keyof typeof toneClassNames;
  /** The list scrolls inside this height. */
  maxHeight?: keyof typeof maxHeightClassNames;
};

type PlainListProps = {
  variant?: "plain";
  /** Space between items. */
  spacing?: LayoutSpace;
  marker?: keyof typeof markerClassNames;
  density?: never;
  frame?: never;
};

type DividedListProps = {
  /** A line between items. */
  variant: "divided";
  density?: "compact" | "default";
  /** Border and background around the list. A framed list also pads its items at the sides. */
  frame?: keyof typeof frameClassNames;
  spacing?: never;
  marker?: never;
};

export type ListProps = ListSharedProps &
  (PlainListProps | DividedListProps) &
  (
    | ({ ordered?: false } & ListElementProps<"ul">)
    | ({ /** Use when the order carries meaning. */ ordered: true } & ListElementProps<"ol">)
  );

function List({
  variant = "plain",
  spacing = "1u",
  marker = "none",
  density = "default",
  frame = "none",
  size = "inherit",
  tone = "inherit",
  maxHeight = "none",
  ordered = false,
  ...props
}: ListProps) {
  const divided = variant === "divided";

  return React.createElement(ordered ? "ol" : "ul", {
    // Safari drops list semantics when `list-style` is none.
    role: "list",
    ...props,
    "data-slot": "list",
    "data-variant": variant,
    className: cn(
      "flex min-w-0 flex-col",
      divided
        ? cn(
            "list-none divide-y divide-border",
            itemPaddingClassNames[density],
            frame === "none" ? "[--list-item-px:0px]" : "[--list-item-px:--spacing(4)]",
            frameClassNames[frame],
          )
        : cn(itemPaddingClassNames.none, gapClassNames[spacing], markerClassNames[marker]),
      sizeClassNames[size],
      toneClassNames[tone],
      maxHeightClassNames[maxHeight],
    ),
  });
}

function ListItem(props: ListElementProps<"li">) {
  return (
    <li
      {...props}
      data-slot="list-item"
      className="min-w-0 px-(--list-item-px) py-(--list-item-py)"
    />
  );
}

export { List, ListItem };
