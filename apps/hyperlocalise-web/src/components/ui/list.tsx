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
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/primitives/cn";

type ListElementProps<Tag extends keyof React.JSX.IntrinsicElements> = Omit<
  React.ComponentPropsWithRef<Tag>,
  "className" | "style"
>;

const FRAME_CLASS_NAMES = {
  none: undefined,
  outline: "rounded-xl border border-border",
  card: "rounded-xl border border-border bg-card",
} as const;

const SIZE_CLASS_NAMES = {
  inherit: undefined,
  small: "text-sm",
  xsmall: "text-xs",
} as const;

const TONE_CLASS_NAMES = {
  inherit: undefined,
  content: "text-foreground",
  subtle: "text-muted-foreground",
} as const;

const MARKER_CLASS_NAMES = {
  none: "list-none",
  disc: "list-disc ps-5",
  decimal: "list-decimal ps-5",
} as const;

// Items read their padding from the list. Every list sets both variables, so a list nested in
// an item starts from its own padding.
const ITEM_PADDING_CLASS_NAMES = {
  none: "[--list-item-px:0px] [--list-item-py:0px]",
  compact: "[--list-item-py:--spacing(2)]",
  default: "[--list-item-py:--spacing(3)]",
} as const;

type ListSharedProps = {
  size?: keyof typeof SIZE_CLASS_NAMES;
  tone?: keyof typeof TONE_CLASS_NAMES;
  /** The list scrolls inside this height, and blurs at an edge that has more items past it. */
  maxHeight?: React.ComponentProps<typeof ScrollArea>["maxHeight"];
};

type PlainListProps = {
  variant?: "plain";
  /** Space between items. */
  spacing?: LayoutSpace;
  /** `row` puts short items, such as chips, side by side and wraps them onto more lines. */
  direction?: "column" | "row";
  marker?: keyof typeof MARKER_CLASS_NAMES;
  density?: never;
  frame?: never;
  itemHover?: never;
};

type DividedListProps = {
  /** A line between items. */
  variant: "divided";
  density?: "compact" | "default";
  /** Border and background around the list. A framed list also pads its items at the sides. */
  frame?: keyof typeof FRAME_CLASS_NAMES;
  /**
   * Highlights the item under the pointer, for items that open something. Each item is
   * positioned, so a link can stretch over it with `after:absolute after:inset-0`.
   */
  itemHover?: boolean;
  spacing?: never;
  direction?: never;
  marker?: never;
};

type RowsListProps = {
  /**
   * Rounded rows with room inside and no lines, for panels and popovers. A row with a link shows a
   * highlight under the pointer, and is positioned, so the link can stretch over it with
   * `after:absolute after:inset-0`.
   */
  variant: "rows";
  spacing?: never;
  direction?: never;
  marker?: never;
  density?: never;
  frame?: never;
  itemHover?: never;
};

export type ListProps = ListSharedProps &
  (PlainListProps | DividedListProps | RowsListProps) &
  (
    | ({ ordered?: false } & ListElementProps<"ul">)
    | ({ /** Use when the order carries meaning. */ ordered: true } & ListElementProps<"ol">)
  );

/**
 * Things of one kind that people read as a list. For rows with several values to compare, use
 * `Table`. For labels with their values, use `DescriptionList`.
 */
function List({
  variant = "plain",
  spacing = "1u",
  direction = "column",
  marker = "none",
  density = "default",
  frame = "none",
  itemHover = false,
  size = "inherit",
  tone = "inherit",
  maxHeight = "none",
  ordered = false,
  ...props
}: ListProps) {
  const divided = variant === "divided";
  const scrolls = maxHeight !== "none";
  const frameClassName = divided ? FRAME_CLASS_NAMES[frame] : undefined;

  const list = React.createElement(ordered ? "ol" : "ul", {
    // Safari drops list semantics when `list-style` is none.
    role: "list",
    ...props,
    "data-slot": "list",
    "data-variant": variant,
    className: cn(
      "flex min-w-0",
      direction === "row" ? "flex-wrap" : "flex-col",
      divided
        ? cn(
            "list-none divide-y divide-border",
            ITEM_PADDING_CLASS_NAMES[density],
            frame === "none" ? "[--list-item-px:0px]" : "[--list-item-px:--spacing(4)]",
            // Around a list that scrolls, the frame stays put.
            !scrolls && frameClassName,
            itemHover && "[&>li]:relative [&>li]:hover:bg-accent-muted",
            itemHover &&
              frame !== "none" &&
              "[&>li:first-child]:rounded-t-xl [&>li:last-child]:rounded-b-xl",
          )
        : variant === "rows"
          ? "list-none [--list-item-px:--spacing(3)] [--list-item-py:--spacing(2.5)] [&>li]:relative [&>li]:rounded-lg [&>li]:transition-colors [&>li]:duration-feedback [&>li:has(a)]:hover:bg-accent-muted"
          : cn(ITEM_PADDING_CLASS_NAMES.none, gapClassNames[spacing], MARKER_CLASS_NAMES[marker]),
      SIZE_CLASS_NAMES[size],
      TONE_CLASS_NAMES[tone],
    ),
  });

  if (!scrolls) return list;
  return (
    <ScrollArea maxHeight={maxHeight} frame={divided ? frame : "none"}>
      {list}
    </ScrollArea>
  );
}

export type ListItemProps = ListElementProps<"li"> & {
  /** Flashes once to point out the item, such as one just created. For a divided list. */
  flash?: boolean;
};

function ListItem({ flash = false, ...props }: ListItemProps) {
  return (
    <li
      {...props}
      data-slot="list-item"
      className={cn(
        "min-w-0 px-(--list-item-px) py-(--list-item-py)",
        flash && "animate-suggestion-flash motion-reduce:animate-none",
      )}
    />
  );
}

export { List, ListItem };
