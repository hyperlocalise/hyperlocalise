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

import { cn } from "@/lib/primitives/cn";

type ElementProps<Tag extends keyof React.JSX.IntrinsicElements> = Omit<
  React.ComponentPropsWithRef<Tag>,
  "className" | "style"
>;

/*
 * Each item is a subgrid or a flex row inside the list's grid. The list sets how its items are
 * laid out through these selectors, so an item needs no props or context of its own.
 */
const LAYOUT_CLASS_NAMES = {
  // Labels in one column, values in the next, all lined up.
  inline:
    "grid gap-x-6 gap-y-2 [&>div]:col-span-full [&>div]:grid [&>div]:grid-cols-subgrid [&>div]:items-baseline",
  // The label above its value.
  stacked: "grid gap-x-6 gap-y-4 [&>div]:flex [&>div]:flex-col [&>div]:gap-1",
  // The label at the start and the value at the end.
  spread:
    "flex flex-col [&>div]:flex [&>div]:items-center [&>div]:justify-between [&>div]:gap-4 [&>div>dd]:text-end",
} as const;

const LABEL_WIDTH_CLASS_NAMES = {
  content: "sm:grid-cols-[max-content_minmax(0,1fr)]",
  narrow: "sm:grid-cols-[8rem_minmax(0,1fr)]",
  wide: "sm:grid-cols-[10rem_minmax(0,1fr)]",
} as const;

const COLUMNS_CLASS_NAMES = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-3",
  4: "grid-cols-2 sm:grid-cols-4",
} as const;

const FRAME_CLASS_NAMES = {
  none: undefined,
  outline: "rounded-xl border border-border px-4 py-3",
  muted: "rounded-xl bg-muted-faint px-4 py-3",
} as const;

type InlineProps = {
  /** `inline` puts the label beside its value, and above it on narrow screens. */
  layout?: "inline";
  labelWidth?: keyof typeof LABEL_WIDTH_CLASS_NAMES;
  /** A line between items, for facts that people look up one at a time. */
  divided?: boolean;
  columns?: never;
};

type StackedProps = {
  layout: "stacked";
  columns?: keyof typeof COLUMNS_CLASS_NAMES;
  labelWidth?: never;
  divided?: never;
};

type SpreadProps = {
  layout: "spread";
  /** A line between items. */
  divided?: boolean;
  labelWidth?: never;
  columns?: never;
};

export type DescriptionListProps = ElementProps<"dl"> &
  (InlineProps | StackedProps | SpreadProps) & {
    frame?: keyof typeof FRAME_CLASS_NAMES;
    /** `content` suits labels that people read first, such as an action beside its shortcut. */
    labelTone?: "subtle" | "content";
  };

/** Labels with their values, for the facts about one thing. For many things, use `Table`. */
function DescriptionList({
  layout = "inline",
  labelWidth = "content",
  columns = 1,
  divided = false,
  frame = "none",
  labelTone = "subtle",
  ...props
}: DescriptionListProps) {
  return (
    <dl
      {...props}
      data-slot="description-list"
      data-layout={layout}
      className={cn(
        "min-w-0 text-sm",
        LAYOUT_CLASS_NAMES[layout],
        layout === "inline" && LABEL_WIDTH_CLASS_NAMES[labelWidth],
        layout === "inline" &&
          divided &&
          "gap-y-0 divide-y divide-border [&>div]:py-2 [&>div:first-child]:pt-0",
        layout === "stacked" && COLUMNS_CLASS_NAMES[columns],
        layout === "spread" && (divided ? "divide-y divide-border [&>div]:py-2.5" : "gap-2"),
        FRAME_CLASS_NAMES[frame],
        labelTone === "subtle" ? "[&>div>dt]:text-muted-foreground" : "[&>div>dt]:text-foreground",
      )}
    />
  );
}

export type DescriptionItemProps = Omit<ElementProps<"div">, "children"> & {
  label: React.ReactNode;
  /** The value. */
  children: React.ReactNode;
  /** Gives every digit the same width. */
  numeric?: boolean;
  /** Monospaced text that can break anywhere, for keys, paths and codes. */
  mono?: boolean;
};

function DescriptionItem({
  label,
  children,
  numeric = false,
  mono = false,
  ...props
}: DescriptionItemProps) {
  return (
    <div {...props} data-slot="description-item">
      <dt data-slot="description-label" className="min-w-0">
        {label}
      </dt>
      <dd
        data-slot="description-value"
        className={cn(
          "min-w-0 break-words",
          numeric && "tabular-nums",
          mono && "font-mono text-xs leading-5 wrap-anywhere",
        )}
      >
        {children}
      </dd>
    </div>
  );
}

export { DescriptionItem, DescriptionList };
