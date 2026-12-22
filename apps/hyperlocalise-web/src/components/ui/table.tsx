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
import * as React from "react";
import { ArrowDownIcon, ArrowUpIcon, CaretDownIcon, CaretRightIcon } from "@phosphor-icons/react";

import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";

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

export type TableDensity = "compact" | "default" | "comfortable";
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
  medium: "w-48",
  wide: "w-56",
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

export type TableProps = TableElementProps<"table"> & {
  /** Row height and cell padding. */
  density?: TableDensity;
  /** `fixed` keeps column widths steady whatever the cells hold. */
  layout?: "auto" | "fixed";
  /** The table scrolls sideways below this width instead of squeezing its columns. */
  minWidth?: keyof typeof MIN_WIDTH_CLASS_NAMES;
  /** The table scrolls inside this height. Pair with `stickyHeader`. */
  maxHeight?: keyof typeof MAX_HEIGHT_CLASS_NAMES;
  /** Keeps the header in view while the rows scroll inside `maxHeight`. */
  stickyHeader?: boolean;
  /** Border and background around the table. */
  frame?: keyof typeof FRAME_CLASS_NAMES;
  /** Tints the row under the pointer. */
  rowHover?: boolean;
  /** Set while rows load. */
  busy?: boolean;
};

function Table({
  density = "default",
  layout = "auto",
  minWidth = "none",
  maxHeight = "none",
  stickyHeader = false,
  frame = "none",
  rowHover = false,
  busy = false,
  ...props
}: TableProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const overflows = useOverflows(containerRef);
  const label = props["aria-label"];
  const labelledBy = props["aria-labelledby"];
  const named = Boolean(label || labelledBy);

  return (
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
      )}
    >
      <table
        aria-busy={busy || undefined}
        {...props}
        data-slot="table"
        data-density={density}
        className={cn(
          "w-full text-sm",
          DENSITY_CLASS_NAMES[density],
          layout === "fixed"
            ? "table-fixed [--table-head-white-space:normal]"
            : "[--table-head-white-space:nowrap]",
          MIN_WIDTH_CLASS_NAMES[minWidth],
          rowHover
            ? "[--table-row-hover:color-mix(in_oklab,var(--muted)_40%,transparent)]"
            : "[--table-row-hover:transparent]",
          // Collapsed borders scroll away with the rows, so a sticky header draws its own line.
          stickyHeader &&
            "[&>thead]:sticky [&>thead]:top-0 [&>thead]:z-10 [&>thead]:bg-background [&>thead]:shadow-[inset_0_-1px_0_var(--border)] [&>thead+tbody>tr:first-child]:border-t-0",
        )}
      />
    </div>
  );
}

function TableHeader({
  background = "none",
  ...props
}: TableElementProps<"thead"> & { background?: "none" | "muted" }) {
  return (
    <thead
      {...props}
      data-slot="table-header"
      className={cn(background === "muted" && "bg-muted/50")}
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
  return <tbody {...props} data-slot="table-body" className={cn(fadeIn && "fade-in-on-mount")} />;
}

const ROW_BACKGROUND_CLASS_NAMES = {
  none: "hover:bg-(--table-row-hover)",
  muted: "bg-muted/40",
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

function TableRow({
  selected = false,
  background = "none",
  weight,
  alignY = "middle",
  flash = false,
  ...props
}: TableRowProps) {
  return (
    <tr
      {...props}
      data-slot="table-row"
      data-selected={selected || undefined}
      className={cn(
        // Lines sit above body rows, so there is none under the last row or above a first row
        // that has no header.
        "[tbody>&]:border-t [tbody>&]:border-border/60 [table>tbody:first-child>&:first-child]:border-t-0",
        selected ? "bg-primary-muted/40" : ROW_BACKGROUND_CLASS_NAMES[background],
        props.onClick && "cursor-pointer",
        flash && "animate-suggestion-flash motion-reduce:animate-none",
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
    /** The current sort. Setting it with `onSort` makes the header a button. */
    sort?: TableSortDirection;
    onSort?: () => void;
  };

function TableHead({
  align,
  numeric = false,
  width,
  hideBelow,
  hideLabel = false,
  sort,
  onSort,
  children,
  ...props
}: TableHeadProps) {
  const resolvedAlign = align ?? (numeric ? "end" : "start");

  return (
    <th
      scope="col"
      aria-sort={sort}
      {...props}
      data-slot="table-head"
      className={cn(
        "px-(--table-cell-px) py-(--table-head-py) align-bottom text-xs font-medium break-words hyphens-auto [white-space:var(--table-head-white-space)] text-muted-foreground",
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
        "relative after:absolute after:-inset-x-1 after:-inset-y-2",
        align === "end" && "flex-row-reverse text-end",
        sort !== "none" && "text-foreground",
      )}
    >
      <span className="min-w-0">{children}</span>
      <Icon
        aria-hidden
        className={cn(
          "size-3 shrink-0",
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
  ...column
}: TableCellStyleProps) {
  return cn(
    "h-(--table-row-height) px-(--table-cell-px) py-(--table-cell-py)",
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

export type TableCellProps = TableElementProps<"td"> & TableCellStyleProps;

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
  ...props
}: TableCellProps) {
  return (
    <td
      {...props}
      data-slot="table-cell"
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
  return (
    <th
      scope="row"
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
  collapsed = false,
  onToggle,
  children,
}: {
  colSpan: number;
  /** A quiet figure after the label, such as how many rows the group holds. */
  count?: React.ReactNode;
  collapsed?: boolean;
  onToggle?: () => void;
  children: React.ReactNode;
}) {
  const Caret = collapsed ? CaretRightIcon : CaretDownIcon;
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
        colSpan={colSpan}
        data-slot="table-group-header"
        className="px-(--table-cell-px) py-2 text-start text-xs font-medium"
      >
        {onToggle ? (
          <button
            type="button"
            aria-expanded={!collapsed}
            onClick={onToggle}
            className="flex max-w-full items-center gap-2 rounded-sm text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <Caret
              aria-hidden
              className={cn("size-3 shrink-0 text-muted-foreground", collapsed && "rtl:rotate-180")}
            />
            {label}
          </button>
        ) : (
          <span className="flex items-baseline gap-2">{label}</span>
        )}
      </th>
    </TableRow>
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
}: {
  colSpan: number;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  tone?: "content" | "critical";
  align?: "start" | "center";
  /** Tighter padding for a row shown below existing rows. */
  compact?: boolean;
}) {
  return (
    <TableRow>
      <td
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
            <TypographyP size="small" tone="subtle" wrapStyle="pretty" className="max-w-lg">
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
>;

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

  return Array.from({ length: rows }, (_, rowIndex) => (
    <TableRow key={rowIndex} aria-hidden="true">
      {shapes.map(({ align, numeric, width, hideBelow }, columnIndex) => {
        const resolvedAlign = align ?? (numeric ? "end" : "start");
        return (
          <TableCell key={columnIndex} align={resolvedAlign} width={width} hideBelow={hideBelow}>
            {/* As tall as a line of text, so a loaded row is the same height. */}
            <div className="py-0.5">
              <Skeleton height={4} width={24} maxWidth="full" align={resolvedAlign} />
            </div>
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
  TableGroupRow,
  TableHead,
  TableHeader,
  TableLoadingRows,
  TableRow,
  TableRowHeader,
  TableStateRow,
};
