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
import { NextIcon } from "@/components/ui/app-icons";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import * as React from "react";
import { ArrowDownIcon, ArrowUpIcon, CaretDownIcon } from "@phosphor-icons/react";

import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";

import { useTableRowSize } from "./use-table-layout";

/*
 * Tables stay native `<table>` markup: ui-sdk has no table primitive, and the browser already
 * gives rows, columns and headers their semantics. Styling goes through typed props, so none of
 * these parts accept `className` or `style`.
 */

type StyledProps = "className" | "style";
type TableElementProps<Tag extends keyof React.JSX.IntrinsicElements> = Omit<
  React.ComponentPropsWithRef<Tag>,
  StyledProps | "align" | "width" | "height" | "frame"
>;

export type TableDensity = "compact" | "default" | "comfortable" | "one-line" | "two-lines";
export type TableAlign = "start" | "center" | "end";
export type TableColumnWidth = keyof typeof COLUMN_WIDTH_CLASS_NAMES;
export type TableTone = keyof typeof TONE_CLASS_NAMES;
export type TableBreakpoint = keyof typeof HIDE_BELOW_CLASS_NAMES;
export type TableSortDirection = "ascending" | "descending" | "none";

// Cells read these variables, so a table sets its density once and memoized rows never re-render.
const DENSITY_CLASS_NAMES = {
  compact:
    "[--table-cell-px:--spacing(3)] [--table-cell-py:--spacing(1.5)] [--table-head-py:--spacing(1.5)] [--table-row-height:--spacing(9)]",
  default:
    "[--table-cell-px:--spacing(3)] [--table-cell-py:--spacing(2.5)] [--table-head-py:--spacing(2)] [--table-row-height:auto]",
  comfortable:
    "[--table-cell-px:--spacing(4)] [--table-cell-py:--spacing(3)] [--table-head-py:--spacing(2.5)] [--table-row-height:auto]",
  // For a list on a page: rows of 36px, or of 56px with a second line under the name.
  "one-line":
    "[--table-cell-px:--spacing(3)] [--table-cell-py:--spacing(0.5)] [--table-head-py:--spacing(0.5)] [--table-row-height:--spacing(9)]",
  "two-lines":
    "[--table-cell-px:--spacing(3)] [--table-cell-py:--spacing(1.5)] [--table-head-py:--spacing(0.5)] [--table-row-height:--spacing(14)]",
} as const satisfies Record<TableDensity, string>;

const MIN_WIDTH_CLASS_NAMES = {
  none: undefined,
  small: "min-w-96",
  medium: "min-w-[32rem]",
  large: "min-w-[40rem]",
  xlarge: "min-w-[48rem]",
} as const;

const MAX_HEIGHT_CLASS_NAMES = {
  none: undefined,
  small: "max-h-[min(16rem,40vh)]",
  medium: "max-h-[min(24rem,50vh)]",
  large: "max-h-[min(36rem,70vh)]",
  // As high as the container, which needs a height.
  container: "max-h-full",
} as const;

const FRAME_CLASS_NAMES = {
  none: undefined,
  outline: "rounded-xl border border-border",
  card: "rounded-xl border border-border bg-card",
} as const;

const COLUMN_WIDTH_CLASS_NAMES = {
  fill: undefined,
  icon: "w-12",
  narrow: "w-28",
  compact: "w-36",
  time: "w-40",
  medium: "w-48",
  wide: "w-56",
  text: "w-80",
  quarter: "w-1/4",
  third: "w-1/3",
  half: "w-1/2",
} as const;

const MAX_WIDTH_CLASS_NAMES = {
  small: "max-w-48",
  medium: "max-w-64",
  large: "max-w-80",
} as const;

const ALIGN_CLASS_NAMES = {
  start: "text-start",
  center: "text-center",
  end: "text-end",
} as const satisfies Record<TableAlign, string>;

const VERTICAL_ALIGN_CLASS_NAMES = {
  top: "align-top",
  middle: "align-middle",
  bottom: "align-bottom",
} as const;

const TONE_CLASS_NAMES = {
  content: "text-foreground",
  subtle: "text-muted-foreground",
  subtlest: "text-subtle-foreground",
  critical: "text-destructive",
} as const;

const WEIGHT_CLASS_NAMES = {
  regular: "font-normal",
  medium: "font-medium",
} as const;

const OVERFLOW_CLASS_NAMES = {
  wrap: "break-words",
  anywhere: "wrap-anywhere",
  nowrap: "whitespace-nowrap",
  preserve: "break-words whitespace-pre-wrap",
  truncate: "truncate",
} as const;

const HIDE_BELOW_CLASS_NAMES = {
  small: "hidden sm:table-cell",
  medium: "hidden md:table-cell",
  large: "hidden lg:table-cell",
} as const;

/*
 * Below the breakpoint each row becomes a block with its cells one under the other. The header
 * hides, so cells show their own `label`. Written out in full so Tailwind sees every class.
 */
const STACK_BELOW_CLASS_NAMES = {
  small: cn(
    "max-sm:block max-sm:min-w-0 max-sm:[--table-menu-cell-line:0px] max-sm:[--table-menu-row-line:2px]",
    "max-sm:[&>thead]:hidden",
    "max-sm:[&>tbody]:block",
    "max-sm:[&>tbody>tr]:grid max-sm:[&>tbody>tr]:grid-cols-[minmax(0,1fr)] max-sm:[&>tbody>tr]:gap-3 max-sm:[&>tbody>tr]:px-(--table-cell-px) max-sm:[&>tbody>tr]:py-3",
    "max-sm:[&>thead+tbody>tr:first-child]:border-t-0",
    "max-sm:[&>tbody>tr[data-slot=table-detail-row]]:p-0",
    "max-sm:[&>tbody>tr:has(>[data-stack-end])]:grid-cols-[minmax(0,1fr)_auto] max-sm:[&>tbody>tr>[data-stack-end]]:col-start-2 max-sm:[&>tbody>tr>[data-stack-end]]:row-start-1",
    "max-sm:[&>tbody>tr:has(>[data-stack-end])>:not(:first-child,[data-stack-end])]:col-span-full",
    "max-sm:[&>tbody>tr:has(>[data-stack-start])]:grid-cols-[auto_minmax(0,1fr)] max-sm:[&>tbody>tr:has(>[data-stack-start])>:not([data-stack-start])]:col-start-2",
    "max-sm:[&>tbody>tr>*]:h-auto max-sm:[&>tbody>tr>*]:w-auto max-sm:[&>tbody>tr>*]:max-w-none max-sm:[&>tbody>tr>*]:overflow-visible max-sm:[&>tbody>tr>*]:whitespace-normal",
    "max-sm:[&>tbody>tr>*:not([data-slot=table-state])]:p-0 max-sm:[&>tbody>tr>*:empty]:hidden",
    "max-sm:[&_[data-slot=table-cell-stack]]:flex max-sm:[&_[data-slot=table-cell-label]]:block max-sm:[&_[data-slot=table-cell-value]]:block",
    // Chips take the width they are given, so the value has to take what the label leaves.
    "max-sm:[&_[data-slot=table-cell-value]:has([data-slot=chip-stack])]:grow max-sm:[&_[data-slot=table-cell-value]_[data-slot=chip-stack]]:justify-end",
  ),
  medium: cn(
    "max-md:block max-md:min-w-0 max-md:[--table-menu-cell-line:0px] max-md:[--table-menu-row-line:2px]",
    "max-md:[&>thead]:hidden",
    "max-md:[&>tbody]:block",
    "max-md:[&>tbody>tr]:grid max-md:[&>tbody>tr]:grid-cols-[minmax(0,1fr)] max-md:[&>tbody>tr]:gap-3 max-md:[&>tbody>tr]:px-(--table-cell-px) max-md:[&>tbody>tr]:py-3",
    "max-md:[&>thead+tbody>tr:first-child]:border-t-0",
    "max-md:[&>tbody>tr[data-slot=table-detail-row]]:p-0",
    "max-md:[&>tbody>tr:has(>[data-stack-end])]:grid-cols-[minmax(0,1fr)_auto] max-md:[&>tbody>tr>[data-stack-end]]:col-start-2 max-md:[&>tbody>tr>[data-stack-end]]:row-start-1",
    "max-md:[&>tbody>tr:has(>[data-stack-end])>:not(:first-child,[data-stack-end])]:col-span-full",
    "max-md:[&>tbody>tr:has(>[data-stack-start])]:grid-cols-[auto_minmax(0,1fr)] max-md:[&>tbody>tr:has(>[data-stack-start])>:not([data-stack-start])]:col-start-2",
    "max-md:[&>tbody>tr>*]:h-auto max-md:[&>tbody>tr>*]:w-auto max-md:[&>tbody>tr>*]:max-w-none max-md:[&>tbody>tr>*]:overflow-visible max-md:[&>tbody>tr>*]:whitespace-normal",
    "max-md:[&>tbody>tr>*:not([data-slot=table-state])]:p-0 max-md:[&>tbody>tr>*:empty]:hidden",
    "max-md:[&_[data-slot=table-cell-stack]]:flex max-md:[&_[data-slot=table-cell-label]]:block max-md:[&_[data-slot=table-cell-value]]:block",
    // Chips take the width they are given, so the value has to take what the label leaves.
    "max-md:[&_[data-slot=table-cell-value]:has([data-slot=chip-stack])]:grow max-md:[&_[data-slot=table-cell-value]_[data-slot=chip-stack]]:justify-end",
  ),
} as const;

/*
 * Phones only. The first cells need a background of their own, because the other columns pass
 * behind them, and a line that isn't a border, because collapsed borders slide away. The far edge
 * fades while there is more to see.
 */
const STICKY_FIRST_COLUMN_CLASS_NAMES = {
  container: cn(
    "max-sm:ltr:data-more-end:mask-r-from-[calc(100%-2rem)]",
    "max-sm:rtl:data-more-end:mask-l-from-[calc(100%-2rem)]",
  ),
  table: cn(
    "max-sm:[&>*>tr>:first-child:not([colspan])]:sticky max-sm:[&>*>tr>:first-child:not([colspan])]:start-0 max-sm:[&>*>tr>:first-child:not([colspan])]:z-1",
    "max-sm:[&>*>tr>:first-child:not([colspan])]:min-w-28 max-sm:[&>*>tr>:first-child:not([colspan])]:max-w-[45vw] max-sm:[&>*>tr>:first-child:not([colspan])]:whitespace-normal max-sm:[&>*>tr>:first-child:not([colspan])]:wrap-break-word",
    "max-sm:[&>*>tr>:first-child:not([colspan])]:shadow-[1px_0_0_var(--border-faint)] rtl:max-sm:[&>*>tr>:first-child:not([colspan])]:shadow-[-1px_0_0_var(--border-faint)]",
    // The row's own tint, over the page's color.
    "max-sm:[&>*>tr>:first-child:not([colspan])]:bg-linear-to-r max-sm:[&>*>tr>:first-child:not([colspan])]:from-(--table-row-tint,transparent) max-sm:[&>*>tr>:first-child:not([colspan])]:to-(--table-row-tint,transparent)",
    "max-sm:[&_[data-slot=table-group-label]]:sticky max-sm:[&_[data-slot=table-group-label]]:start-(--table-cell-px) max-sm:[&_[data-slot=table-group-label]]:w-fit",
  ),
} as const;

const STICKY_CELL_BACKGROUND_CLASS_NAMES = {
  none: "max-sm:[&>*>tr>:first-child:not([colspan])]:bg-background",
  outline: "max-sm:[&>*>tr>:first-child:not([colspan])]:bg-background",
  card: "max-sm:[&>*>tr>:first-child:not([colspan])]:bg-card",
} as const;

/* The same for the second column, which names the row when the first one holds a checkbox. */
const STICKY_SECOND_COLUMN_CLASS_NAMES = cn(
  "max-sm:[&>*>tr>:nth-child(2):not([colspan])]:sticky max-sm:[&>*>tr>:nth-child(2):not([colspan])]:start-0 max-sm:[&>*>tr>:nth-child(2):not([colspan])]:z-1",
  "max-sm:[&>*>tr>:nth-child(2):not([colspan])]:min-w-28 max-sm:[&>*>tr>:nth-child(2):not([colspan])]:max-w-[45vw] max-sm:[&>*>tr>:nth-child(2):not([colspan])]:whitespace-normal max-sm:[&>*>tr>:nth-child(2):not([colspan])]:wrap-break-word",
  "max-sm:[&>*>tr>:nth-child(2):not([colspan])]:shadow-[1px_0_0_var(--border-faint)] rtl:max-sm:[&>*>tr>:nth-child(2):not([colspan])]:shadow-[-1px_0_0_var(--border-faint)]",
  // The row's own tint, over the page's color.
  "max-sm:[&>*>tr>:nth-child(2):not([colspan])]:bg-linear-to-r max-sm:[&>*>tr>:nth-child(2):not([colspan])]:from-(--table-row-tint,transparent) max-sm:[&>*>tr>:nth-child(2):not([colspan])]:to-(--table-row-tint,transparent)",
  "max-sm:[&_[data-slot=table-group-label]]:sticky max-sm:[&_[data-slot=table-group-label]]:start-(--table-cell-px) max-sm:[&_[data-slot=table-group-label]]:w-fit",
);

const STICKY_SECOND_CELL_BACKGROUND_CLASS_NAMES = {
  none: "max-sm:[&>*>tr>:nth-child(2):not([colspan])]:bg-background",
  outline: "max-sm:[&>*>tr>:nth-child(2):not([colspan])]:bg-background",
  card: "max-sm:[&>*>tr>:nth-child(2):not([colspan])]:bg-card",
} as const;

/*
 * The same at every width, for tables with more columns than fit on any screen. The row's hover
 * color needs to reach the cell that stays, because the cell covers the row.
 */
const STICKY_AT_EVERY_WIDTH_CLASS_NAMES = {
  container: cn(
    "ltr:data-more-end:mask-r-from-[calc(100%-2rem)]",
    "rtl:data-more-end:mask-l-from-[calc(100%-2rem)]",
  ),
  groupLabel:
    "[&_[data-slot=table-group-label]]:sticky [&_[data-slot=table-group-label]]:start-(--table-cell-px) [&_[data-slot=table-group-label]]:w-fit",
  first: cn(
    "[&>*>tr>:first-child:not([colspan])]:sticky [&>*>tr>:first-child:not([colspan])]:start-0 [&>*>tr>:first-child:not([colspan])]:z-1",
    "[&>*>tr>:first-child:not([colspan])]:shadow-[1px_0_0_var(--border-faint)] rtl:[&>*>tr>:first-child:not([colspan])]:shadow-[-1px_0_0_var(--border-faint)]",
    // The row's own tint, over the page's color.
    "[&>*>tr>:first-child:not([colspan])]:bg-linear-to-r [&>*>tr>:first-child:not([colspan])]:from-(--table-row-tint,transparent) [&>*>tr>:first-child:not([colspan])]:to-(--table-row-tint,transparent)",
    "[&>tbody>tr:hover>:first-child:not([colspan])]:from-(--table-row-tint,var(--table-row-hover)) [&>tbody>tr:hover>:first-child:not([colspan])]:to-(--table-row-tint,var(--table-row-hover))",
    "max-sm:[&>*>tr>:first-child:not([colspan])]:max-w-[45vw] max-sm:[&>*>tr>:first-child:not([colspan])]:w-[45vw]",
  ),
  second: cn(
    "[&>*>tr>:nth-child(2):not([colspan])]:sticky [&>*>tr>:nth-child(2):not([colspan])]:start-0 [&>*>tr>:nth-child(2):not([colspan])]:z-1",
    "[&>*>tr>:nth-child(2):not([colspan])]:shadow-[1px_0_0_var(--border-faint)] rtl:[&>*>tr>:nth-child(2):not([colspan])]:shadow-[-1px_0_0_var(--border-faint)]",
    // The row's own tint, over the page's color.
    "[&>*>tr>:nth-child(2):not([colspan])]:bg-linear-to-r [&>*>tr>:nth-child(2):not([colspan])]:from-(--table-row-tint,transparent) [&>*>tr>:nth-child(2):not([colspan])]:to-(--table-row-tint,transparent)",
    "[&>tbody>tr:hover>:nth-child(2):not([colspan])]:from-(--table-row-tint,var(--table-row-hover)) [&>tbody>tr:hover>:nth-child(2):not([colspan])]:to-(--table-row-tint,var(--table-row-hover))",
    "max-sm:[&>*>tr>:nth-child(2):not([colspan])]:max-w-[45vw] max-sm:[&>*>tr>:nth-child(2):not([colspan])]:w-[45vw]",
  ),
  background: {
    first: {
      none: "[&>*>tr>:first-child:not([colspan])]:bg-background",
      outline: "[&>*>tr>:first-child:not([colspan])]:bg-background",
      card: "[&>*>tr>:first-child:not([colspan])]:bg-card",
    },
    second: {
      none: "[&>*>tr>:nth-child(2):not([colspan])]:bg-background",
      outline: "[&>*>tr>:nth-child(2):not([colspan])]:bg-background",
      card: "[&>*>tr>:nth-child(2):not([colspan])]:bg-card",
    },
  },
} as const;

/* The same from 640px, for lists whose rows stack on phones. */
const STICKY_ABOVE_PHONES_CLASS_NAMES = {
  container: cn(
    "sm:ltr:data-more-end:mask-r-from-[calc(100%-2rem)]",
    "sm:rtl:data-more-end:mask-l-from-[calc(100%-2rem)]",
  ),
  first: cn(
    "sm:[&>*>tr>:first-child:not([colspan])]:sticky sm:[&>*>tr>:first-child:not([colspan])]:start-0 sm:[&>*>tr>:first-child:not([colspan])]:z-1",
    // The row's own tint, over the page's color.
    "sm:[&>*>tr>:first-child:not([colspan])]:bg-linear-to-r sm:[&>*>tr>:first-child:not([colspan])]:from-(--table-row-tint,transparent) sm:[&>*>tr>:first-child:not([colspan])]:to-(--table-row-tint,transparent)",
    "sm:[&>tbody>tr:hover>:first-child:not([colspan])]:from-(--table-row-tint,var(--table-row-hover)) sm:[&>tbody>tr:hover>:first-child:not([colspan])]:to-(--table-row-tint,var(--table-row-hover))",
  ),
  second: cn(
    "sm:[&>*>tr>:nth-child(2):not([colspan])]:sticky sm:[&>*>tr>:nth-child(2):not([colspan])]:start-0 sm:[&>*>tr>:nth-child(2):not([colspan])]:z-1",
    // The row's own tint, over the page's color.
    "sm:[&>*>tr>:nth-child(2):not([colspan])]:bg-linear-to-r sm:[&>*>tr>:nth-child(2):not([colspan])]:from-(--table-row-tint,transparent) sm:[&>*>tr>:nth-child(2):not([colspan])]:to-(--table-row-tint,transparent)",
    "sm:[&>tbody>tr:hover>:nth-child(2):not([colspan])]:from-(--table-row-tint,var(--table-row-hover)) sm:[&>tbody>tr:hover>:nth-child(2):not([colspan])]:to-(--table-row-tint,var(--table-row-hover))",
  ),
  background: {
    first: {
      page: "sm:[&>*>tr>:first-child:not([colspan])]:bg-background",
      card: "sm:[&>*>tr>:first-child:not([colspan])]:bg-card",
    },
    second: {
      page: "sm:[&>*>tr>:nth-child(2):not([colspan])]:bg-background",
      card: "sm:[&>*>tr>:nth-child(2):not([colspan])]:bg-card",
    },
  },
} as const;

/*
 * The last column stays in view too, from 640px, for the buttons of a row. The far edge then has no
 * fade, because it would fade the buttons.
 */
const STICKY_LAST_COLUMN_CLASS_NAMES = {
  // A line while columns wait behind it.
  container: cn(
    "sm:ltr:data-more-end:[&>table>*>tr>:last-child:not([colspan])]:shadow-[-1px_0_0_var(--border)]",
    "sm:rtl:data-more-end:[&>table>*>tr>:last-child:not([colspan])]:shadow-[1px_0_0_var(--border)]",
  ),
  table: cn(
    "sm:[&>*>tr>:last-child:not([colspan])]:sticky sm:[&>*>tr>:last-child:not([colspan])]:end-0 sm:[&>*>tr>:last-child:not([colspan])]:z-1",
    // The row's own tint, over the page's color.
    "sm:[&>*>tr>:last-child:not([colspan])]:bg-linear-to-r sm:[&>*>tr>:last-child:not([colspan])]:from-(--table-row-tint,transparent) sm:[&>*>tr>:last-child:not([colspan])]:to-(--table-row-tint,transparent)",
    "sm:[&>tbody>tr:hover>:last-child:not([colspan])]:from-(--table-row-tint,var(--table-row-hover)) sm:[&>tbody>tr:hover>:last-child:not([colspan])]:to-(--table-row-tint,var(--table-row-hover))",
  ),
  background: {
    page: "sm:[&>*>tr>:last-child:not([colspan])]:bg-background",
    card: "sm:[&>*>tr>:last-child:not([colspan])]:bg-card",
  },
} as const;

/*
 * Browsers drop the table semantics of `<table>`, `<tr>` and `<td>` once their `display` changes,
 * so the parts of a table that can stack state their roles.
 */
const TableStacksContext = React.createContext(false);

function useTableRole(role: React.AriaRole) {
  return React.useContext(TableStacksContext) ? role : undefined;
}

/**
 * True while content is wider or taller than its container. Only then does the container need a
 * tab stop, so keyboard users can scroll it without an extra stop on tables that fit.
 */
function useOverflows(ref: React.RefObject<HTMLElement | null>) {
  const [overflows, setOverflows] = React.useState(false);

  React.useEffect(() => {
    const container = ref.current;
    if (!container || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(() => {
      setOverflows(
        container.scrollWidth > container.clientWidth ||
          container.scrollHeight > container.clientHeight,
      );
    });
    observer.observe(container);
    if (container.firstElementChild) {
      observer.observe(container.firstElementChild);
    }
    return () => observer.disconnect();
  }, [ref]);

  return overflows;
}

/** Marks the container while columns wait past its far edge. Off for tables that don't need it. */
function useMoreAtEnd(ref: React.RefObject<HTMLElement | null>, enabled: boolean) {
  React.useEffect(() => {
    const container = ref.current;
    if (!enabled || !container || typeof ResizeObserver === "undefined") return;
    const update = () => {
      const { scrollLeft, scrollWidth, clientWidth } = container;
      // Counts down from zero in right-to-left languages.
      const hasMore = scrollWidth - clientWidth - Math.abs(scrollLeft) > 1;
      container.toggleAttribute("data-more-end", hasMore);
    };
    const observer = new ResizeObserver(update);
    observer.observe(container);
    if (container.firstElementChild) observer.observe(container.firstElementChild);
    container.addEventListener("scroll", update, { passive: true });
    return () => {
      observer.disconnect();
      container.removeEventListener("scroll", update);
    };
  }, [ref, enabled]);
}

export type TableProps = TableElementProps<"table"> & {
  /** Row height and cell padding. */
  density?: TableDensity;
  /** `fixed` keeps column widths steady whatever the cells hold. */
  layout?: "auto" | "fixed";
  /**
   * The table scrolls sideways below this width instead of squeezing its columns. `rem` is for a
   * table that adds up its columns, such as `GroupedTable`.
   */
  minWidth?: keyof typeof MIN_WIDTH_CLASS_NAMES | { rem: number };
  /**
   * Stacks each row's cells below this breakpoint, for phones. The header hides there, so give
   * every `TableCell` a `label`, except cells that need none, such as buttons.
   */
  stackBelow?: keyof typeof STACK_BELOW_CLASS_NAMES;
  /**
   * Keeps every column on phones, for numbers to compare. The first column stays in place while the
   * others slide. For a list of things use `stackBelow`. `after-checkbox` keeps the second column,
   * which names the row when the first one holds a checkbox.
   */
  stickyFirstColumn?: boolean | "after-checkbox";
  /**
   * Where `stickyFirstColumn` works: on phones, or at every width for a table with many columns.
   * `above-phones` goes with `stackBelow`.
   */
  stickyOn?: "phones" | "all" | "above-phones";
  /** Keeps the last column in view too, from 640px, for the buttons of a row. */
  stickyLastColumn?: boolean;
  /** What the table lies on, for the cells that stay in place. A `card` frame sets it. */
  surface?: "page" | "card";
  /** The table scrolls inside this height. Pair with `stickyHeader`. */
  maxHeight?: keyof typeof MAX_HEIGHT_CLASS_NAMES;
  /** The element that scrolls, for keeping its position or finding a row in it. */
  scrollRef?: React.RefObject<HTMLDivElement | null>;
  /** Keeps the header in view while the rows scroll inside `maxHeight`. */
  stickyHeader?: boolean;
  /** Border and background around the table. */
  frame?: keyof typeof FRAME_CLASS_NAMES;
  /** Tints the row under the pointer. */
  rowHover?: boolean;
  /** Set while rows load. */
  busy?: boolean;
};

const REFLOW_END_MS = 100;

/**
 * Marks the table while its width moves, such as while the menu glides open, so that parts that
 * come and go with the width can fade. A width that changes at once, as from the keyboard, is
 * already in place before the mark is, so nothing fades.
 */
function useReflowMark(ref: React.RefObject<HTMLDivElement | null>, isFluid: boolean) {
  React.useEffect(() => {
    const element = ref.current;
    if (!element || !isFluid || typeof ResizeObserver === "undefined") return;
    let width = element.offsetWidth;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new ResizeObserver(() => {
      if (element.offsetWidth === width) return;
      width = element.offsetWidth;
      element.dataset.reflowing = "";
      clearTimeout(timer);
      timer = setTimeout(() => delete element.dataset.reflowing, REFLOW_END_MS);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
      delete element.dataset.reflowing;
    };
  }, [ref, isFluid]);
}

/**
 * Rows of values under column names, for comparing. For records in groups that load on their own, use
 * `GroupedTable`. For rows with one or two values, use `List`.
 */
function Table({
  density = "default",
  layout = "auto",
  minWidth = "none",
  stackBelow,
  stickyFirstColumn = false,
  stickyOn = "phones",
  stickyLastColumn = false,
  surface = "page",
  maxHeight = "none",
  scrollRef,
  stickyHeader = false,
  frame = "none",
  rowHover = false,
  busy = false,
  ...props
}: TableProps) {
  const ownRef = React.useRef<HTMLDivElement>(null);
  const containerRef = scrollRef ?? ownRef;
  const overflows = useOverflows(containerRef);
  useMoreAtEnd(containerRef, stickyFirstColumn !== false);
  useReflowMark(containerRef, typeof minWidth !== "string");
  const stickyColumn = stickyFirstColumn === "after-checkbox" ? "second" : "first";
  const stickyEverywhere = stickyFirstColumn !== false && stickyOn === "all";
  const stickyAbovePhones = stickyFirstColumn !== false && stickyOn === "above-phones";
  const stickyOnPhones = stickyEverywhere || stickyAbovePhones ? false : stickyFirstColumn;
  const label = props["aria-label"];
  const labelledBy = props["aria-labelledby"];
  const named = Boolean(label || labelledBy);

  return (
    <TableStacksContext value={stackBelow !== undefined}>
      <div
        ref={containerRef}
        data-slot="table-container"
        tabIndex={overflows ? 0 : undefined}
        role={overflows && named ? "group" : undefined}
        aria-label={overflows ? label : undefined}
        aria-labelledby={overflows ? labelledBy : undefined}
        className={cn(
          "relative w-full overflow-auto outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
          FRAME_CLASS_NAMES[frame],
          MAX_HEIGHT_CLASS_NAMES[maxHeight],
          // Its columns follow its width: see `tableColumnWidths`.
          typeof minWidth !== "string" && "[container-type:inline-size]",
          stickyOnPhones && STICKY_FIRST_COLUMN_CLASS_NAMES.container,
          stickyEverywhere && STICKY_AT_EVERY_WIDTH_CLASS_NAMES.container,
          stickyLastColumn && STICKY_LAST_COLUMN_CLASS_NAMES.container,
          stickyAbovePhones && !stickyLastColumn && STICKY_ABOVE_PHONES_CLASS_NAMES.container,
        )}
      >
        <table
          role={stackBelow ? "table" : undefined}
          aria-busy={busy || undefined}
          {...props}
          data-slot="table"
          data-density={density}
          style={
            typeof minWidth === "string"
              ? undefined
              : ({ "--table-min-width": `${minWidth.rem}rem` } as React.CSSProperties)
          }
          className={cn(
            "w-full text-sm",
            DENSITY_CLASS_NAMES[density],
            layout === "fixed"
              ? "table-fixed [--table-head-white-space:normal]"
              : "[--table-head-white-space:nowrap]",
            typeof minWidth === "string"
              ? MIN_WIDTH_CLASS_NAMES[minWidth]
              : "min-w-(--table-min-width)",
            rowHover
              ? "[--table-row-hover:var(--accent-muted)]"
              : "[--table-row-hover:transparent]",
            // Collapsed borders scroll away with the rows, so a sticky header draws its own line.
            stickyHeader && [
              "[&>thead]:sticky [&>thead]:top-0 [&>thead]:z-10 [&>thead]:bg-background [&>thead]:shadow-[inset_0_-1px_0_var(--border)] [&>thead+tbody>tr:first-child]:border-t-0",
              // The cell that stays covers that line, so it draws its own.
              stickyFirstColumn === true &&
                "ltr:[&>thead>tr>:first-child:not([colspan])]:shadow-[inset_0_-1px_0_var(--border),1px_0_0_var(--border-faint)] rtl:[&>thead>tr>:first-child:not([colspan])]:shadow-[inset_0_-1px_0_var(--border),-1px_0_0_var(--border-faint)]",
            ],
            stackBelow && STACK_BELOW_CLASS_NAMES[stackBelow],
            stickyOnPhones === true && STICKY_FIRST_COLUMN_CLASS_NAMES.table,
            stickyOnPhones === true && STICKY_CELL_BACKGROUND_CLASS_NAMES[frame],
            stickyOnPhones === "after-checkbox" && STICKY_SECOND_COLUMN_CLASS_NAMES,
            stickyOnPhones === "after-checkbox" && STICKY_SECOND_CELL_BACKGROUND_CLASS_NAMES[frame],
            stickyAbovePhones && [
              STICKY_ABOVE_PHONES_CLASS_NAMES[stickyColumn],
              STICKY_ABOVE_PHONES_CLASS_NAMES.background[stickyColumn][
                frame === "card" ? "card" : surface
              ],
            ],
            stickyLastColumn && [
              STICKY_LAST_COLUMN_CLASS_NAMES.table,
              STICKY_LAST_COLUMN_CLASS_NAMES.background[frame === "card" ? "card" : surface],
            ],
            stickyEverywhere && [
              STICKY_AT_EVERY_WIDTH_CLASS_NAMES.groupLabel,
              STICKY_AT_EVERY_WIDTH_CLASS_NAMES[stickyColumn],
              STICKY_AT_EVERY_WIDTH_CLASS_NAMES.background[stickyColumn][frame],
            ],
          )}
        />
      </div>
    </TableStacksContext>
  );
}

function TableHeader({
  background = "none",
  ...props
}: TableElementProps<"thead"> & { background?: "none" | "muted" }) {
  const role = useTableRole("rowgroup");
  return (
    <thead
      role={role}
      {...props}
      data-slot="table-header"
      className={cn(
        "[--table-row-hover:transparent]",
        background === "muted" && "bg-muted-faint [--table-row-tint:var(--muted-faint)]",
      )}
    />
  );
}

function TableBody({
  fadeIn = false,
  ...props
}: TableElementProps<"tbody"> & {
  /** Fades the rows in when they mount, such as when they replace loading rows. */
  fadeIn?: boolean;
}) {
  const role = useTableRole("rowgroup");
  return (
    <tbody
      role={role}
      {...props}
      data-slot="table-body"
      className={cn(fadeIn && "fade-in-on-mount")}
    />
  );
}

const ROW_BACKGROUND_CLASS_NAMES = {
  none: "hover:bg-(--table-row-hover)",
  muted: "bg-muted-faint [--table-row-tint:var(--muted-faint)]",
  warning: "bg-warning-muted/40",
  positive: "bg-success-muted",
} as const;

export type TableRowProps = TableElementProps<"tr"> & {
  /** The row's current or checked state. */
  selected?: boolean;
  background?: keyof typeof ROW_BACKGROUND_CLASS_NAMES;
  /** `medium` suits total and subtotal rows. */
  weight?: keyof typeof WEIGHT_CLASS_NAMES;
  alignY?: keyof typeof VERTICAL_ALIGN_CLASS_NAMES;
  /** Flashes once to point out the row, such as one just created. */
  flash?: boolean;
};

/**
 * While its `RowMenu` is open, the row that the menu acts on stands out: the color of a selected row,
 * stronger, and a line at its start. The pointer has often left the row by then. A row that stacks
 * its cells has the line itself, not its first cell.
 */
const MENU_OPEN_ROW_CLASS_NAME = cn(
  "data-open:bg-(--table-row-tint) data-open:[--table-row-hover:var(--table-row-tint)] data-open:[--table-row-tint:color-mix(in_oklab,var(--primary-muted)_75%,transparent)]",
  "has-[[data-row-menu-button][data-open]]:bg-(--table-row-tint) has-[[data-row-menu-button][data-open]]:[--table-row-hover:var(--table-row-tint)] has-[[data-row-menu-button][data-open]]:[--table-row-tint:color-mix(in_oklab,var(--primary-muted)_75%,transparent)]",
  "data-open:[&>:first-child]:shadow-[inset_var(--table-menu-cell-line,2px)_0_var(--primary)] data-open:rtl:[&>:first-child]:shadow-[inset_calc(-1*var(--table-menu-cell-line,2px))_0_var(--primary)]",
  "data-open:shadow-[inset_var(--table-menu-row-line,0px)_0_var(--primary)] data-open:rtl:shadow-[inset_calc(-1*var(--table-menu-row-line,0px))_0_var(--primary)]",
  "has-[[data-row-menu-button][data-open]]:[&>:first-child]:shadow-[inset_var(--table-menu-cell-line,2px)_0_var(--primary)] has-[[data-row-menu-button][data-open]]:rtl:[&>:first-child]:shadow-[inset_calc(-1*var(--table-menu-cell-line,2px))_0_var(--primary)]",
  "has-[[data-row-menu-button][data-open]]:shadow-[inset_var(--table-menu-row-line,0px)_0_var(--primary)] has-[[data-row-menu-button][data-open]]:rtl:shadow-[inset_calc(-1*var(--table-menu-row-line,0px))_0_var(--primary)]",
);

function TableRow({
  selected = false,
  background = "none",
  weight,
  alignY = "middle",
  flash = false,
  ...props
}: TableRowProps) {
  const role = useTableRole("row");
  return (
    <tr
      role={role}
      {...props}
      data-slot="table-row"
      data-selected={selected || undefined}
      className={cn(
        // Lines sit above body rows, so there is none under the last row or above a first row
        // that has no header.
        "[tbody>&]:border-t [tbody>&]:border-border-faint [table>tbody:first-child>&:first-child]:border-t-0",
        selected
          ? "bg-primary-muted/40 [--table-row-tint:color-mix(in_oklab,var(--primary-muted)_40%,transparent)]"
          : ROW_BACKGROUND_CLASS_NAMES[background],
        props.onClick && "cursor-pointer",
        flash && "animate-suggestion-flash motion-reduce:animate-none",
        MENU_OPEN_ROW_CLASS_NAME,
        weight && WEIGHT_CLASS_NAMES[weight],
        VERTICAL_ALIGN_CLASS_NAMES[alignY],
      )}
    />
  );
}

type TableColumnProps = {
  /** Defaults to `end` for numeric columns and `start` otherwise. */
  align?: TableAlign;
  /** Aligns figures to the end and gives every digit the same width. */
  numeric?: boolean;
  width?: TableColumnWidth;
  /** Hides the column on narrow screens. Set it on the header and on every cell. */
  hideBelow?: TableBreakpoint;
};

function columnClassName({ align, numeric, width = "fill", hideBelow }: TableColumnProps) {
  return cn(
    ALIGN_CLASS_NAMES[align ?? (numeric ? "end" : "start")],
    COLUMN_WIDTH_CLASS_NAMES[width],
    hideBelow && HIDE_BELOW_CLASS_NAMES[hideBelow],
  );
}

export type TableHeadProps = TableElementProps<"th"> &
  TableColumnProps & {
    /** Keeps the column's name for screen readers only, such as over a column of buttons. */
    hideLabel?: boolean;
    /** Names sit at the bottom, unless some of them are buttons, which are taller. */
    alignY?: keyof typeof VERTICAL_ALIGN_CLASS_NAMES;
    /** The current sort. Setting it with `onSort` makes the header a button. */
    sort?: TableSortDirection;
    onSort?: () => void;
  };

function TableHead({
  align,
  numeric = false,
  width,
  hideBelow,
  alignY = "bottom",
  hideLabel = false,
  sort,
  onSort,
  children,
  ...props
}: TableHeadProps) {
  const resolvedAlign = align ?? (numeric ? "end" : "start");
  const role = useTableRole("columnheader");

  return (
    <th
      role={role}
      scope="col"
      aria-sort={sort}
      {...props}
      data-slot="table-head"
      className={cn(
        "px-(--table-cell-px) py-(--table-head-py) text-xs font-medium break-words hyphens-auto [white-space:var(--table-head-white-space)] text-muted-foreground",
        VERTICAL_ALIGN_CLASS_NAMES[alignY],
        columnClassName({ align: resolvedAlign, width, hideBelow }),
      )}
    >
      {onSort ? (
        <TableSortButton align={resolvedAlign} sort={sort ?? "none"} onSort={onSort}>
          {children}
        </TableSortButton>
      ) : hideLabel ? (
        <span className="sr-only">{children}</span>
      ) : (
        children
      )}
    </th>
  );
}

function TableSortButton({
  align,
  sort,
  onSort,
  children,
}: {
  align: TableAlign;
  sort: TableSortDirection;
  onSort: () => void;
  children: React.ReactNode;
}) {
  const Icon = sort === "descending" ? ArrowDownIcon : ArrowUpIcon;

  return (
    <button
      type="button"
      onClick={onSort}
      className={cn(
        // The arrow keeps its space when hidden, so sorting never moves the label. In
        // end-aligned columns it goes before the label, which stays lined up with the figures.
        "group/sort inline-flex max-w-full align-top items-center gap-1 rounded-sm text-start outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
        // A larger hit area than the text, without changing the header's height.
        "relative after:absolute after:-inset-x-1 after:-inset-y-2 pointer-coarse:after:-inset-y-3.5",
        align === "end" && "flex-row-reverse text-end",
        sort !== "none" && "text-foreground",
      )}
    >
      <span className="min-w-0">{children}</span>
      <Icon
        aria-hidden
        className={cn(
          "size-3.5 shrink-0",
          sort === "none" &&
            "opacity-0 group-hover/sort:opacity-50 group-focus-visible/sort:opacity-50",
        )}
      />
    </button>
  );
}

type TableCellStyleProps = TableColumnProps & {
  tone?: TableTone;
  weight?: keyof typeof WEIGHT_CLASS_NAMES;
  /** How the cell treats content wider than its column. `truncate` needs a width or `maxWidth`. */
  overflow?: keyof typeof OVERFLOW_CLASS_NAMES;
  maxWidth?: keyof typeof MAX_WIDTH_CLASS_NAMES;
  /** Highlights one cell, such as a value that a change adds or removes. */
  background?: "none" | "positive" | "critical";
  /** Shows the row as a child of the row above it. */
  indent?: boolean;
  /** Monospaced text, for keys and codes. */
  mono?: boolean;
  /** Holds a value to press, such as a `PropertyPill`. Its text lines up with the heading. */
  holdsPill?: boolean;
};

const CELL_BACKGROUND_CLASS_NAMES = {
  none: undefined,
  positive: "bg-success-muted",
  critical: "bg-destructive-muted",
} as const;

function cellClassName({
  tone,
  weight,
  overflow,
  maxWidth,
  background = "none",
  indent = false,
  mono = false,
  numeric = false,
  holdsPill = false,
  ...column
}: TableCellStyleProps) {
  return cn(
    "h-(--table-row-height) px-(--table-cell-px) py-(--table-cell-py)",
    holdsPill && "px-[calc(var(--table-cell-px)-var(--spacing)*2)]",
    columnClassName({ numeric, ...column }),
    numeric && "whitespace-nowrap tabular-nums",
    tone && TONE_CLASS_NAMES[tone],
    weight && WEIGHT_CLASS_NAMES[weight],
    overflow && OVERFLOW_CLASS_NAMES[overflow],
    maxWidth && MAX_WIDTH_CLASS_NAMES[maxWidth],
    CELL_BACKGROUND_CLASS_NAMES[background],
    indent && "ps-8",
    mono && "font-mono text-xs leading-5",
  );
}

export type TableCellProps = TableElementProps<"td"> &
  TableCellStyleProps & {
    /** The column's name, shown beside the value while the table is stacked. */
    label?: React.ReactNode;
    /**
     * Keeps this cell beside the others while the table is stacked, such as a checkbox. Only for
     * the first cell of a row.
     */
    stackAtStart?: boolean;
    /** Keeps the cell at the end of the first line when rows stack, such as a menu. */
    stackAtEnd?: boolean;
  };

function TableCell({
  align,
  numeric,
  width,
  hideBelow,
  tone,
  weight,
  overflow,
  maxWidth,
  background,
  indent,
  mono,
  holdsPill,
  label,
  stackAtStart = false,
  stackAtEnd = false,
  children,
  ...props
}: TableCellProps) {
  const role = useTableRole("cell");
  return (
    <td
      role={role}
      {...props}
      data-slot="table-cell"
      data-stack-start={stackAtStart || undefined}
      data-stack-end={stackAtEnd || undefined}
      className={cellClassName({
        align,
        numeric,
        width,
        hideBelow,
        tone,
        weight,
        overflow,
        maxWidth,
        background,
        indent,
        mono,
        holdsPill,
      })}
    >
      {label === undefined ? (
        children
      ) : (
        // Outside a stacked table these wrappers lay nothing out, so `truncate` still works.
        <div data-slot="table-cell-stack" className="contents items-baseline justify-between gap-3">
          <div
            data-slot="table-cell-label"
            className="hidden shrink-0 font-sans text-xs font-normal text-muted-foreground"
          >
            {label}
          </div>
          <div data-slot="table-cell-value" className="contents min-w-0">
            {children}
          </div>
        </div>
      )}
    </td>
  );
}

/** The cell that names its row. Screen readers read it with every other cell in the row. */
function TableRowHeader({
  align,
  numeric,
  width,
  hideBelow,
  tone,
  weight = "medium",
  overflow,
  maxWidth,
  background,
  indent,
  mono,
  ...props
}: TableElementProps<"th"> & TableCellStyleProps) {
  const role = useTableRole("rowheader");
  return (
    <th
      scope="row"
      role={role}
      {...props}
      data-slot="table-row-header"
      className={cellClassName({
        align,
        numeric,
        width,
        hideBelow,
        tone,
        weight,
        overflow,
        maxWidth,
        background,
        indent,
        mono,
      })}
    />
  );
}

/**
 * A header for a group of rows. Start each group in its own `TableBody`. Pass `onToggle` to make
 * the group collapsible.
 */
function TableGroupRow({
  colSpan,
  count,
  leading,
  collapsed = false,
  onToggle,
  children,
}: {
  colSpan: number;
  /** Before the label, such as a checkbox for every row of the group. */
  leading?: React.ReactNode;
  /** A quiet figure after the label, such as how many rows the group holds. */
  count?: React.ReactNode;
  collapsed?: boolean;
  onToggle?: () => void;
  children: React.ReactNode;
}) {
  const role = useTableRole("rowheader");
  const Caret = collapsed ? NextIcon : CaretDownIcon;
  const label = (
    <>
      <span className="min-w-0 break-words">{children}</span>
      {count !== undefined ? (
        <span className="shrink-0 font-normal text-muted-foreground tabular-nums">{count}</span>
      ) : null}
    </>
  );

  return (
    <TableRow background="muted">
      <th
        scope="rowgroup"
        role={role}
        colSpan={colSpan}
        data-slot="table-group-header"
        className="px-(--table-cell-px) py-2 text-start text-xs font-medium"
      >
        <div className="flex items-center gap-2">
          {leading}
          {onToggle ? (
            <button
              type="button"
              aria-expanded={!collapsed}
              onClick={onToggle}
              data-slot="table-group-label"
              className="touch-area relative flex max-w-full items-center gap-2 rounded-sm text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <Caret aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
              {label}
            </button>
          ) : (
            <span data-slot="table-group-label" className="flex items-baseline gap-2">
              {label}
            </span>
          )}
        </div>
      </th>
    </TableRow>
  );
}

/**
 * More about the row above it, which slides open. Put a button in that row with `aria-expanded`,
 * because the detail row has no control of its own.
 */
function TableDetailRow({
  colSpan,
  open,
  children,
}: {
  colSpan: number;
  open: boolean;
  children: React.ReactNode;
}) {
  const rowRole = useTableRole("row");
  const cellRole = useTableRole("cell");
  return (
    // Closed, the row is empty and takes no height, so screen readers skip it.
    <tr role={rowRole} data-slot="table-detail-row" aria-hidden={!open || undefined}>
      <td role={cellRole} colSpan={colSpan} className="p-0">
        <Collapsible open={open}>
          <CollapsibleContent>
            <div className="border-t border-border-faint bg-muted-faint px-(--table-cell-px) py-4">
              {children}
            </div>
          </CollapsibleContent>
        </Collapsible>
      </td>
    </tr>
  );
}

/** A full-width row that stands in for rows: first use, no results or an error. */
function TableStateRow({
  colSpan,
  title,
  description,
  action,
  tone = "content",
  align = "start",
  compact = false,
  children,
}: {
  colSpan: number;
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  /** Its own content instead of a title, such as `NothingFound`. */
  children?: React.ReactNode;
  tone?: "content" | "critical";
  align?: "start" | "center";
  /** Tighter padding for a row shown below existing rows. */
  compact?: boolean;
}) {
  const role = useTableRole("cell");
  if (children) {
    return (
      <TableRow>
        <td role={role} colSpan={colSpan} data-slot="table-state" className="p-0">
          {children}
        </td>
      </TableRow>
    );
  }
  return (
    <TableRow>
      <td
        role={role}
        colSpan={colSpan}
        data-slot="table-state"
        className={cn("px-4", compact ? "py-4" : align === "center" ? "py-12" : "py-6")}
      >
        <div
          className={cn(
            "flex flex-col gap-1",
            align === "center" ? "items-center text-center" : "items-start",
          )}
        >
          <TypographyP size="small" weight="medium" tone={tone}>
            {title}
          </TypographyP>
          {description ? (
            <TypographyP maxWidth="32rem" size="small" tone="subtle" wrapStyle="pretty">
              {description}
            </TypographyP>
          ) : null}
          {action ? <div className="mt-2">{action}</div> : null}
        </div>
      </td>
    </TableRow>
  );
}

export type TableLoadingColumn = Pick<
  TableColumnProps,
  "align" | "numeric" | "width" | "hideBelow"
> & {
  /** An icon tile beside a name and its description, as `ResourceIdentity` draws them. */
  loadingShape?: "identity";
};

/**
 * Placeholder rows that match the table's columns, so nothing moves when the rows arrive. Set
 * `busy` on the table too, because these rows are hidden from screen readers.
 */
function TableLoadingRows({
  columns,
  rows = 3,
}: {
  /** How many columns, or each column's alignment and width. */
  columns: number | readonly TableLoadingColumn[];
  rows?: number;
}) {
  const shapes: readonly TableLoadingColumn[] =
    typeof columns === "number" ? Array.from({ length: columns }, () => ({})) : columns;
  const isCompact = useTableRowSize() === "compact";

  return Array.from({ length: rows }, (_, rowIndex) => (
    <TableRow key={rowIndex} aria-hidden="true">
      {shapes.map(({ align, numeric, width, hideBelow, loadingShape }, columnIndex) => {
        const resolvedAlign = align ?? (numeric ? "end" : "start");
        return (
          <TableCell key={columnIndex} align={resolvedAlign} width={width} hideBelow={hideBelow}>
            {loadingShape === "identity" ? (
              <div className={cn("flex h-9 items-center gap-2", isCompact && "sm:h-6")}>
                <Skeleton shape="tile" height={isCompact ? 5 : 8} width={isCompact ? 5 : 8} />
                <Skeleton height={4} width={24} maxWidth="full" />
              </div>
            ) : (
              // As tall as a line of text, so a loaded row is the same height.
              <div className="py-0.5">
                <Skeleton height={4} width={24} maxWidth="full" align={resolvedAlign} />
              </div>
            )}
          </TableCell>
        );
      })}
    </TableRow>
  ));
}

export {
  Table,
  TableBody,
  TableCell,
  TableDetailRow,
  TableGroupRow,
  TableHead,
  TableHeader,
  TableLoadingRows,
  TableRow,
  TableRowHeader,
  TableStateRow,
};
