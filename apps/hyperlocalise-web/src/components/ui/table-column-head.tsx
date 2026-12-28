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
import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  ArrowsHorizontalIcon,
  CaretDownIcon,
  CaretUpDownIcon,
  EyeSlashIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";

import {
  moveColumn,
  nextSort,
  sortsDescendingFirst,
  TABLE_COLUMN_KEY_STEP,
  TABLE_COLUMN_MAX_FIT,
  TABLE_COLUMN_MIN_WIDTH,
  TABLE_COLUMN_REM,
  showColumn,
  visibleColumns,
  type tableColumnWidths,
  type ArrangedColumn,
  type TableColumnKind,
  type TableColumnLayout,
  type TableSort,
} from "./table-column-layout";
import { tableColumnsMessages as messages } from "./table-columns.messages";

/** A column that people can sort, resize, move and hide. */
export type TableControlledColumn = ArrangedColumn & {
  label: ReactNode;
  /** The label as plain text, for menus and screen readers. Needed when `label` isn't a string. */
  name?: string;
  /** What the figures mean, for a heading that needs a sentence. Shows on hover and focus. */
  help?: string;
  /** A decorative icon before the label. */
  icon?: ReactNode;
  /** Shows figures at the end of the column. */
  numeric?: boolean;
  kind?: TableColumnKind;
  /** For a column that another menu of the list shows and hides, such as one for each language. */
  onHide?: () => void;
};

/** The words of each kind for a menu: from the start, then the other way round. */
const SORT_MESSAGES: Record<TableColumnKind, readonly [MessageDescriptor, MessageDescriptor]> = {
  text: [messages.textUp, messages.textDown],
  number: [messages.numberUp, messages.numberDown],
  date: [messages.dateUp, messages.dateDown],
  status: [messages.statusUp, messages.statusDown],
  choice: [messages.choiceUp, messages.choiceDown],
  "yes-no": [messages.yesNoUp, messages.yesNoDown],
};

export function tableColumnName({ id, label, name }: TableControlledColumn) {
  return name ?? (typeof label === "string" ? label : id);
}

/** The arrow and the menu that appear beside a label. */
const HEADING_CONTROLS_WIDTH = 40;

type DropPlace = { id: string; to: string; after: boolean };

export type TableColumnControls = Omit<ReturnType<typeof useTableColumnControls>, "shown">;

/**
 * What the headings of one list share: resizing, moving, hiding and sorting its columns. A list in
 * several groups has a table for each, and they all use the same controls.
 */
export function useTableColumnControls<C extends TableControlledColumn>({
  columns,
  layout,
  onLayoutChange,
  sort,
  onSortChange,
}: {
  columns: readonly C[];
  layout: TableColumnLayout;
  onLayoutChange: (change: Partial<TableColumnLayout>) => void;
  sort: TableSort | null;
  onSortChange: (sort: TableSort | null) => void;
}) {
  const intl = useIntl();
  /** Around every table of the list. */
  const root = useRef<HTMLDivElement>(null);
  const [resizingId, setResizingId] = useState<string>();
  const [drop, setDrop] = useState<DropPlace>();
  const [announcement, setAnnouncement] = useState("");
  const shown = visibleColumns(columns, layout);

  const indexOf = ({ id }: TableControlledColumn) => shown.findIndex((column) => column.id === id);

  const isRtl = () => getComputedStyle(root.current!).direction === "rtl";
  const measure = (id: string) =>
    Math.round(
      root.current!.querySelector(`th[data-column="${CSS.escape(id)}"]`)?.getBoundingClientRect()
        .width ?? TABLE_COLUMN_MIN_WIDTH,
    );

  /**
   * The widths of now. The name fills the room that is left until somebody resizes a column. From
   * then on it keeps its width, or it would grow and shrink on the other side of the pointer.
   */
  const widthsNow = () => {
    const name = columns.find((column) => column.primary);
    return name && layout.widths[name.id] === undefined
      ? { ...layout.widths, [name.id]: measure(name.id) }
      : layout.widths;
  };

  const setWidth = (column: TableControlledColumn, pixels: number, widths = widthsNow()) => {
    const width = Math.max(TABLE_COLUMN_MIN_WIDTH, Math.round(pixels));
    onLayoutChange({ widths: { ...widths, [column.id]: width } });
    setAnnouncement(intl.formatMessage(messages.resized, { name: tableColumnName(column), width }));
  };

  const fit = (column: TableControlledColumn) => {
    let widest = TABLE_COLUMN_MIN_WIDTH;
    const cells = root.current!.querySelectorAll<HTMLElement>(
      `[data-column-content="${CSS.escape(column.id)}"]`,
    );
    for (const cell of cells) {
      const style = cell.style.cssText;
      cell.style.width = "max-content";
      cell.style.maxWidth = "none";
      const room = getComputedStyle(cell.closest("th, td")!);
      const isHeading = cell.closest("th[data-column]") !== null;
      const padding =
        Number.parseFloat(room.paddingLeft) +
        Number.parseFloat(room.paddingRight) +
        (isHeading ? HEADING_CONTROLS_WIDTH : 0);
      widest = Math.max(widest, Math.ceil(cell.getBoundingClientRect().width + padding) + 1);
      cell.style.cssText = style;
    }
    setWidth(column, Math.min(TABLE_COLUMN_MAX_FIT, widest));
  };

  const move = (place: DropPlace) => {
    const order = moveColumn(columns, layout, place);
    onLayoutChange({ order });
    const next = visibleColumns(columns, { ...layout, order });
    const column = next.find(({ id }) => id === place.id);
    if (!column) return;
    setAnnouncement(
      intl.formatMessage(messages.moved, {
        name: tableColumnName(column),
        position: next.indexOf(column) + 1,
        total: next.length,
      }),
    );
  };

  const hide = (column: TableControlledColumn) => {
    if (column.onHide) column.onHide();
    else onLayoutChange(showColumn(column, layout, false));
    setAnnouncement(intl.formatMessage(messages.hiddenColumn, { name: tableColumnName(column) }));
  };

  const startResizing = (event: ReactPointerEvent<HTMLElement>, column: TableControlledColumn) => {
    if (event.button !== 0) return;
    event.preventDefault();
    // Or the heading starts to move.
    event.stopPropagation();
    const handle = event.currentTarget;
    const from = event.clientX;
    const start = measure(column.id);
    const direction = isRtl() ? -1 : 1;
    const widths = widthsNow();
    handle.setPointerCapture(event.pointerId);
    setResizingId(column.id);
    const drag = ({ clientX }: PointerEvent) =>
      setWidth(column, start + (clientX - from) * direction, widths);
    handle.addEventListener("pointermove", drag);
    handle.addEventListener(
      "lostpointercapture",
      () => {
        handle.removeEventListener("pointermove", drag);
        setResizingId(undefined);
      },
      { once: true },
    );
  };

  const startMoving = (event: ReactPointerEvent<HTMLElement>, column: TableControlledColumn) => {
    // A finger scrolls the table here. The menu moves columns too.
    if (event.button !== 0 || event.pointerType === "touch" || column.primary) return;
    const from = event.clientX;
    const headings =
      event.currentTarget.parentElement!.querySelectorAll<HTMLElement>("th[data-column]");
    const rtl = isRtl();
    let place: DropPlace | undefined;
    const drag = ({ clientX }: PointerEvent) => {
      // A press that shakes a little still sorts.
      if (!place && Math.abs(clientX - from) < 6) return;
      for (const heading of headings) {
        const { left, right, width } = heading.getBoundingClientRect();
        if (clientX < left || clientX > right) continue;
        const to = heading.dataset.column!;
        const inSecondHalf = clientX > left + width / 2 !== rtl;
        const isName = columns.some(({ id, primary }) => id === to && primary);
        place = { id: column.id, to, after: isName || inSecondHalf };
        setDrop(place);
        // The first match is the one in view: the name stays above the columns that slide under it.
        break;
      }
    };
    const stop = () => {
      removeEventListener("pointermove", drag);
      removeEventListener("pointerup", finish);
      removeEventListener("pointercancel", stop);
      setDrop(undefined);
    };
    const finish = () => {
      stop();
      if (!place) return;
      if (place.id !== place.to) move(place);
      // The press that moved a column doesn't sort it too.
      const swallow = (click: MouseEvent) => {
        click.stopPropagation();
        click.preventDefault();
      };
      addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => removeEventListener("click", swallow, { capture: true }));
    };
    addEventListener("pointermove", drag);
    addEventListener("pointerup", finish);
    addEventListener("pointercancel", stop);
  };

  return {
    root,
    shown,
    sort,
    announcement,
    resizingId,
    drop,
    canMove: (column: TableControlledColumn, forward: boolean) => {
      const next = shown[indexOf(column) + (forward ? 1 : -1)];
      return !column.primary && next !== undefined && !next.primary && !next.actions;
    },
    moveBy: (column: TableControlledColumn, forward: boolean) => {
      const next = shown[indexOf(column) + (forward ? 1 : -1)];
      if (next) move({ id: column.id, to: next.id, after: forward });
    },
    pressSort: (column: TableControlledColumn) =>
      onSortChange(nextSort(sort, column.id, sortsDescendingFirst(column.kind))),
    sortBy: (column: TableControlledColumn, descending: boolean) =>
      onSortChange({ columnId: column.id, descending }),
    resizeBy: (column: TableControlledColumn, pixels: number) =>
      setWidth(column, measure(column.id) + pixels),
    isRtl,
    fit,
    hide,
    startResizing,
    startMoving,
  };
}

/** The widths of the columns, as the first child of a `Table` with a fixed layout. */
export function TableColumnWidths({
  widths,
  hasCheckbox = false,
  stacks = false,
}: {
  widths: ReturnType<typeof tableColumnWidths>;
  /** A column of checkboxes comes before the others. */
  hasCheckbox?: boolean;
  /** The table has `stackBelow="small"`. */
  stacks?: boolean;
}) {
  return (
    <colgroup className={stacks ? "max-sm:hidden" : undefined}>
      {hasCheckbox ? <col style={{ width: `${TABLE_COLUMN_REM.icon}rem` }} /> : null}
      {widths.columns.map(({ id, width }) => (
        <col key={id} style={width === undefined ? undefined : { width }} />
      ))}
      {widths.needsFiller ? <col /> : null}
    </colgroup>
  );
}

/** The heading of a column that people can sort, resize, move and hide. */
export function TableColumnHead({
  column,
  controls,
  sortable,
  menuItems,
}: {
  column: TableControlledColumn;
  controls: TableColumnControls;
  sortable: boolean;
  /** More `DropdownMenuItem`s for the menu of this column. */
  menuItems?: ReactNode;
}) {
  const intl = useIntl();
  const { sort, drop } = controls;
  const kind = column.kind ?? "text";
  const isEnd = column.numeric === true;
  const name = tableColumnName(column);
  const direction =
    sort?.columnId === column.id ? (sort.descending ? "descending" : "ascending") : undefined;
  const Arrow = direction === "descending" ? ArrowDownIcon : ArrowUpIcon;
  const [upMessage, downMessage] = SORT_MESSAGES[kind];
  const canMoveBack = controls.canMove(column, false);
  const canMoveForward = controls.canMove(column, true);
  const label = (
    <>
      {column.icon ? (
        <span aria-hidden className="shrink-0 [&_svg]:size-3.5">
          {column.icon}
        </span>
      ) : null}
      <Tooltip whenTruncated={!column.help}>
        <TooltipTrigger render={<span className="min-w-0 truncate" />}>
          {column.label}
        </TooltipTrigger>
        <TooltipContent>{column.help ?? column.label}</TooltipContent>
      </Tooltip>
    </>
  );
  const isDropPlace = drop?.to === column.id && drop.id !== column.id;

  return (
    <th
      scope="col"
      data-slot="table-head"
      data-column={column.id}
      aria-sort={sortable ? (direction ?? "none") : undefined}
      onPointerDown={(event) => controls.startMoving(event, column)}
      onKeyDown={(event) => {
        const isArrow = event.key === "ArrowLeft" || event.key === "ArrowRight";
        // Not for keys in the open menu, which is outside of the heading.
        if (!event.altKey || !isArrow || !event.currentTarget.contains(event.target as Node))
          return;
        event.preventDefault();
        const isWider = (event.key === "ArrowRight") !== controls.isRtl();
        controls.resizeBy(column, isWider ? TABLE_COLUMN_KEY_STEP : -TABLE_COLUMN_KEY_STEP);
      }}
      className={cn(
        "group/head relative h-8 px-(--table-cell-px) py-0 align-middle text-xs font-medium whitespace-nowrap text-muted-foreground select-none",
        isEnd ? "text-end" : "text-start",
        drop?.id === column.id && "opacity-50",
      )}
    >
      <span
        data-column-content={column.id}
        className={cn("flex min-w-0 items-center gap-1", isEnd && "flex-row-reverse")}
      >
        {sortable ? (
          <button
            type="button"
            onClick={() => controls.pressSort(column)}
            className={cn(
              "relative inline-flex min-w-0 items-center gap-1 rounded-sm outline-none after:absolute after:-inset-x-1 after:-inset-y-2 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
              isEnd && "flex-row-reverse",
              direction && "text-primary hover:text-primary",
            )}
          >
            {label}
            {direction ? <Arrow aria-hidden weight="bold" className="size-3.5 shrink-0" /> : null}
          </button>
        ) : (
          label
        )}
        {/*
         * Over the end of the label, so a label has the whole column until somebody points at it.
         * On a touch screen they always show, beside the label.
         */}
        <span
          className={cn(
            "absolute inset-y-0 flex items-center gap-1 bg-card bg-linear-to-r from-(--table-row-tint,transparent) to-(--table-row-tint,transparent) px-1",
            "opacity-0 group-focus-within/head:opacity-100 group-hover/head:opacity-100 has-[[aria-expanded=true]]:opacity-100",
            "pointer-coarse:static pointer-coarse:px-0 pointer-coarse:opacity-100",
            isEnd ? "start-1 flex-row-reverse" : "end-2",
          )}
          // Neither the button nor the menu it opens moves the column.
          onPointerDown={(event) => event.stopPropagation()}
        >
          {sortable && !direction ? (
            <CaretUpDownIcon aria-hidden className="size-3.5 shrink-0 opacity-60" />
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="quiet"
                  size="icon-2xs"
                  aria-label={intl.formatMessage(messages.columnMenu, { name })}
                />
              }
            >
              <CaretDownIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align={isEnd ? "end" : "start"}>
              {sortable ? (
                <>
                  <DropdownMenuItem onClick={() => controls.sortBy(column, false)}>
                    <ArrowUpIcon />
                    <FormattedMessage {...upMessage} />
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => controls.sortBy(column, true)}>
                    <ArrowDownIcon />
                    <FormattedMessage {...downMessage} />
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              ) : null}
              <DropdownMenuItem onClick={() => controls.fit(column)}>
                <ArrowsHorizontalIcon />
                <FormattedMessage {...messages.fit} />
              </DropdownMenuItem>
              {canMoveBack ? (
                <DropdownMenuItem onClick={() => controls.moveBy(column, false)}>
                  <ArrowLeftIcon className="rtl:-scale-x-100" />
                  <FormattedMessage {...messages.moveBack} />
                </DropdownMenuItem>
              ) : null}
              {canMoveForward ? (
                <DropdownMenuItem onClick={() => controls.moveBy(column, true)}>
                  <ArrowRightIcon className="rtl:-scale-x-100" />
                  <FormattedMessage {...messages.moveForward} />
                </DropdownMenuItem>
              ) : null}
              {column.primary ? null : (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => controls.hide(column)}>
                    <EyeSlashIcon />
                    <FormattedMessage {...messages.hide} />
                  </DropdownMenuItem>
                </>
              )}
              {menuItems ? (
                <>
                  <DropdownMenuSeparator />
                  {menuItems}
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </span>
      </span>
      {/* For a pointer. Alt with an arrow key, and the menu, do the same without one. */}
      <span
        aria-hidden
        data-slot="table-column-resize"
        onPointerDown={(event) => controls.startResizing(event, column)}
        onDoubleClick={() => controls.fit(column)}
        className={cn(
          "absolute inset-y-0 end-0 flex w-2 cursor-col-resize touch-none justify-end after:my-1.5 after:w-0.5 after:rounded-full pointer-coarse:w-4",
          controls.resizingId === column.id
            ? "after:bg-primary"
            : "group-hover/head:after:bg-border hover:after:bg-primary! pointer-coarse:after:bg-border",
        )}
      />
      {isDropPlace ? (
        <span
          aria-hidden
          className={cn("absolute inset-y-0 w-0.5 bg-primary", drop.after ? "end-0" : "start-0")}
        />
      ) : null}
    </th>
  );
}
