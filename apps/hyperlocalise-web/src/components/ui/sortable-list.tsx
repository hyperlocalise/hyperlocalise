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
  ArrowDownIcon,
  ArrowLineDownIcon,
  ArrowLineUpIcon,
  ArrowUpIcon,
  DotsSixVerticalIcon,
} from "@phosphor-icons/react";
import { usePart, usePrimitive } from "@ui-sdk/react/primitive";
import {
  Component,
  createContext,
  use,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { flushSync } from "react-dom";
import { useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";

import { Button } from "./button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "./dropdown-menu";
import { List, ListItem, type ListProps } from "./list";
import { Shortcut } from "./shortcuts/shortcut";
import { sortable } from "./sortable-list-primitive";
import { sortableListMessages as messages } from "./sortable-list.messages";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

/** Same as `--duration-move`, `--duration-enter` and `--ease-out-quint`. */
const MOVE_MS = 200;
const FADE_MS = 160;
const EASING = "cubic-bezier(0.23, 1, 0.32, 1)";

const SHORTCUTS = {
  up: "alt+ArrowUp",
  down: "alt+ArrowDown",
  top: "alt+shift+ArrowUp",
  bottom: "alt+shift+ArrowDown",
} as const;

/** Alt with an arrow does something else in these: opens their choices, or moves the caret. */
const OWN_ALT_ARROWS = "select, textarea, [contenteditable], [role=combobox], [role=listbox]";

const PLACE = "[data-sort-place]";

type RowContext = {
  name: string;
  /** From 0, among the rows that can move. */
  index: number;
  total: number;
  canMove: boolean;
  disabled: boolean;
  numbered: boolean;
  dragging: boolean;
  folded: boolean;
  startDrag: (event: PointerEvent<HTMLElement>) => void;
  /** With `atOnce` for a key press, whose result never slides. */
  moveTo: (index: number, atOnce?: boolean) => void;
};

const SortableRowContext = createContext<RowContext | null>(null);

function useSortableRow() {
  const row = use(SortableRowContext);
  if (!row) throw new Error("Use it inside a row of a SortableList.");
  return row;
}

type Glide = {
  /** The order the keyboard asked for, which shows at once. */
  still: string | null;
  /** Where the copy under the pointer was when it was let go. */
  dropped: { key: string; left: number; top: number } | null;
};

type RowsProps = {
  list: RefObject<HTMLElement | null>;
  glide: RefObject<Glide>;
  order: string;
  draggedKey: string | null;
  children: ReactNode;
};

const rowsOf = (list: HTMLElement | null) =>
  new Map(
    [...(list?.children ?? [])].flatMap((row) =>
      row instanceof HTMLElement && row.dataset.sortKey !== undefined
        ? [[row.dataset.sortKey, row] as const]
        : [],
    ),
  );

/**
 * Slides rows from where they were to where they are. A class, because only
 * `getSnapshotBeforeUpdate` sees the rows right before React moves them, whoever changed the order:
 * a drag, a button, or a save that failed.
 */
class SortableRows extends Component<RowsProps> {
  getSnapshotBeforeUpdate(previous: RowsProps) {
    const { list, order, draggedKey } = this.props;
    if (previous.order === order && previous.draggedKey === draggedKey) return null;
    const listTop = list.current?.getBoundingClientRect().top ?? 0;
    return {
      // From the top of the list, so that scrolling meanwhile doesn't count as a move.
      tops: new Map(
        [...rowsOf(list.current)].map(([key, row]) => [
          key,
          row.getBoundingClientRect().top - listTop,
        ]),
      ),
      height: list.current?.offsetHeight ?? 0,
    };
  }

  componentDidUpdate(
    previous: RowsProps,
    _state: unknown,
    before: { tops: Map<string, number>; height: number } | null,
  ) {
    const list = this.props.list.current;
    if (!before || !list) return;
    const { draggedKey, order } = this.props;
    const rows = rowsOf(list);
    const glide = this.props.glide.current;

    if (draggedKey !== previous.draggedKey) {
      list.style.marginTop = "";
      list.style.marginBottom = "";
      const dragged = draggedKey === null ? undefined : rows.get(draggedKey);
      const folded = before.height - list.offsetHeight;
      if (dragged && folded > 0) {
        // Tall rows just folded. Keeps the row under the pointer, and the page as long as it was.
        const top = dragged.getBoundingClientRect().top - list.getBoundingClientRect().top;
        const shift = Math.min(folded, Math.max(0, (before.tops.get(draggedKey!) ?? top) - top));
        list.style.marginTop = `${shift}px`;
        list.style.marginBottom = `${folded - shift}px`;
        return;
      }
    }

    // The copy under the pointer is not React's, so its number would stay the old one.
    const place = draggedKey === null ? null : rows.get(draggedKey)?.querySelector(PLACE);
    const copied = place && document.querySelector(`[data-drag-preview] ${PLACE}`);
    if (copied) copied.textContent = place.textContent;

    const isStill = glide.still === order;
    if (previous.order !== order) glide.still = null;
    const { dropped } = glide;
    glide.dropped = null;
    if (isStill) return;

    const lessMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Where every row is another height than before, only the dropped one glides.
    const unfolded = previous.draggedKey !== null && list.offsetHeight !== before.height;
    for (const row of rows.values()) {
      for (const animation of row.getAnimations?.() ?? []) {
        if (animation.id === "sortable-glide") animation.cancel();
      }
    }
    const listTop = list.getBoundingClientRect().top;
    const moves = [...rows].flatMap(([key, row]) => {
      if (key === draggedKey) return [];
      const now = row.getBoundingClientRect();
      if (dropped?.key === key) {
        return [{ row, x: dropped.left - now.left, y: dropped.top - now.top }];
      }
      const top = before.tops.get(key);
      return top === undefined || unfolded ? [] : [{ row, x: 0, y: top - (now.top - listTop) }];
    });
    for (const { row, x, y } of moves) {
      if (Math.abs(x) < 1 && Math.abs(y) < 1) continue;
      row.animate?.(
        lessMotion ? { opacity: [0.4, 1] } : { transform: [`translate(${x}px, ${y}px)`, "none"] },
        { id: "sortable-glide", duration: lessMotion ? FADE_MS : MOVE_MS, easing: EASING },
      );
    }
  }

  render() {
    return this.props.children;
  }
}

export type SortableListProps<T> = Omit<ListProps, "ordered" | "ref" | "children" | "direction"> & {
  items: readonly T[];
  keyOf: (item: T) => string;
  /** What people call the item, for its buttons and for screen readers. */
  nameOf: (item: T, index: number) => string;
  /** Gets the items in their new order, without the fixed ones, and the one that moved. */
  onReorder: (items: T[], moved: T) => void;
  /** One row. Put `SortableHandle` at its start and `SortableArrows` before its other buttons. */
  children: (item: T, index: number) => ReactNode;
  /** Shows each row's place after its handle, where the order decides something. */
  numbered?: boolean;
  /** For people who can't change the order: no handles and no arrows. The numbers stay. */
  readOnly?: boolean;
  /** The order can't change for a moment, such as while the form is being saved. */
  disabled?: boolean;
  /** Rows that keep their place and can't move, such as one that was just removed. */
  isFixed?: (item: T) => boolean;
  /**
   * For tall rows. While one is dragged, every row hides what is in its `SortableDetails` and shows
   * its `SortableSummary`.
   */
  folds?: boolean;
  /** A row after the others that always stays last. */
  end?: ReactNode;
};

/**
 * A list in an order that people can change. They drag a row by its handle, press the handle for a
 * menu, use the arrows in the row, or press Alt with an arrow key anywhere in the row.
 */
export function SortableList<T>({
  items,
  keyOf,
  nameOf,
  onReorder,
  children,
  numbered = false,
  readOnly = false,
  disabled = false,
  isFixed,
  folds = false,
  end,
  ...listProps
}: SortableListProps<T>) {
  const intl = useIntl();
  const list = useRef<HTMLOListElement>(null);
  const glide = useRef<Glide>({ still: null, dropped: null });
  const movedKey = useRef("");
  const byKey = new Map(items.map((item) => [keyOf(item), item]));
  const fixed = new Set(isFixed ? items.filter(isFixed).map(keyOf) : []);
  const names = new Map(items.map((item, index) => [keyOf(item), nameOf(item, index)]));

  const handle = usePrimitive(sortable, {
    order: items.map(keyOf),
    onOrderChange: (order) => {
      const moved = byKey.get(movedKey.current);
      if (moved === undefined) return;
      onReorder(
        order.flatMap((key) => (byKey.has(key) && !fixed.has(key) ? [byKey.get(key)!] : [])),
        moved,
      );
    },
    labelOf: (key) => names.get(key) ?? key,
    messageOf: ({ type, label, position, total }) =>
      intl.formatMessage(
        type === "grab"
          ? messages.pickedUp
          : type === "cancel"
            ? messages.putBack
            : messages.movedTo,
        { name: label, position, total },
      ),
    isFixed: (key) => fixed.has(key),
    step: (commit) => {
      const copy = document.querySelector("[data-drag-preview]")?.getBoundingClientRect();
      glide.current.dropped = copy
        ? { key: movedKey.current, left: copy.left, top: copy.top }
        : null;
      // At once, so that the copy is made from the row as it looks while it is dragged.
      flushSync(commit);
    },
  });

  function rows({ order, draggedKey }: { order: string[]; draggedKey: string | null }) {
    // An item can be new, or gone, a moment before the order knows.
    const shown = [...new Set([...order, ...byKey.keys()])].filter((key) => byKey.has(key));
    const movable = shown.filter((key) => !fixed.has(key));
    const canMove = !readOnly && movable.length > 1;

    return (
      <SortableRows list={list} glide={glide} order={shown.join("\n")} draggedKey={draggedKey}>
        {shown.map((key) => {
          const item = byKey.get(key)!;
          const index = movable.indexOf(key);
          const isMovable = canMove && index >= 0;
          const moveTo = (target: number, atOnce = false) => {
            const place = movable[Math.max(0, Math.min(movable.length - 1, target))]!;
            if (place === key || disabled) return;
            movedKey.current = key;
            const next = shown.filter((other) => other !== key);
            const to = shown.indexOf(place);
            glide.current.still = atOnce ? next.toSpliced(to, 0, key).join("\n") : null;
            handle.api.move(key, to);
          };
          const onKeyDownCapture = (event: KeyboardEvent<HTMLElement>) => {
            const { target, currentTarget } = event;
            if (
              !event.altKey ||
              event.ctrlKey ||
              event.metaKey ||
              (event.key !== "ArrowUp" && event.key !== "ArrowDown") ||
              // Not from a menu or dialog that a button in the row opened.
              !(target instanceof Element && currentTarget.contains(target)) ||
              target.closest(OWN_ALT_ARROWS)
            ) {
              return;
            }
            event.preventDefault();
            event.stopPropagation();
            const isUp = event.key === "ArrowUp";
            moveTo(
              event.shiftKey ? (isUp ? 0 : movable.length - 1) : index + (isUp ? -1 : 1),
              true,
            );
          };
          return (
            <SortableItem
              key={key}
              itemKey={key}
              handle={handle}
              onKeyDownCapture={isMovable ? onKeyDownCapture : undefined}
            >
              <SortableRowContext
                value={{
                  name: names.get(key)!,
                  index,
                  total: movable.length,
                  canMove: isMovable,
                  disabled,
                  numbered,
                  dragging: draggedKey !== null,
                  folded: folds && draggedKey !== null,
                  startDrag: (event) => {
                    if (disabled) return;
                    movedKey.current = key;
                    handle.api.pointerdown(event.nativeEvent, key);
                  },
                  moveTo,
                }}
              >
                {children(item, index)}
              </SortableRowContext>
            </SortableItem>
          );
        })}
        {end === undefined || end === null ? null : <ListItem>{end}</ListItem>}
      </SortableRows>
    );
  }

  return usePart(
    handle,
    "root",
    {},
    { render: <List {...(listProps as ListProps)} ordered ref={list} />, children: rows },
    "ol",
  );
}

function SortableItem({
  itemKey,
  handle,
  onKeyDownCapture,
  children,
}: {
  itemKey: string;
  handle: ReturnType<typeof usePrimitive<typeof sortable>>;
  onKeyDownCapture?: (event: KeyboardEvent<HTMLElement>) => void;
  children: ReactNode;
}) {
  return usePart(
    handle,
    "item",
    { value: itemKey },
    {
      render: <SortableListItem data-sort-key={itemKey} onKeyDownCapture={onKeyDownCapture} />,
      children,
    },
    "li",
  );
}

/** A row, its empty place while it is dragged, and the copy of it under the pointer. */
function SortableListItem(props: React.ComponentPropsWithRef<"li">) {
  return (
    <li
      {...props}
      data-slot="list-item"
      className={cn(
        "relative isolate min-w-0 px-(--list-item-px) py-(--list-item-py)",
        "before:pointer-events-none before:absolute before:inset-0 before:-z-10 before:hidden before:rounded-lg",
        "data-dragging:before:block data-dragging:before:bg-muted data-dragging:*:opacity-0",
        "data-drag-preview:cursor-grabbing data-drag-preview:border-transparent! data-drag-preview:before:-inset-x-1.5 data-drag-preview:before:-inset-y-0.5 data-drag-preview:before:block data-drag-preview:before:bg-card data-drag-preview:before:shadow-raised data-drag-preview:before:ring-1 data-drag-preview:before:ring-primary",
      )}
    />
  );
}

/**
 * The start of a row in a `SortableList`: six dots that people drag, press or tap, then the row's
 * place when the list is numbered. Shows nothing where the row can't move and has no number.
 */
export function SortableHandle() {
  const intl = useIntl();
  const { name, index, total, canMove, disabled, numbered, dragging, startDrag, moveTo } =
    useSortableRow();
  const [open, setOpen] = useState(false);
  const place = numbered ? (
    <span
      data-sort-place=""
      className="min-w-5 shrink-0 text-center text-xs text-muted-foreground tabular-nums"
    >
      {index < 0 ? null : intl.formatNumber(index + 1)}
    </span>
  ) : null;
  if (!canMove) return place;

  const isFirst = index === 0;
  const isLast = index === total - 1;
  return (
    <span className="flex shrink-0 items-center">
      <DropdownMenu
        presentation="auto"
        open={open}
        onOpenChange={(next, details) => {
          // The press may become a drag. A click opens it instead.
          if (next && details.event?.type === "pointerdown") return;
          setOpen(next);
        }}
      >
        <Tooltip>
          <TooltipTrigger
            render={
              <DropdownMenuTrigger
                render={
                  <button
                    type="button"
                    data-slot="sortable-handle"
                    aria-label={intl.formatMessage(messages.handle, {
                      name,
                      position: index + 1,
                      total,
                    })}
                    aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                    aria-disabled={disabled || undefined}
                    onPointerDown={startDrag}
                    onClick={(event) => {
                      if (disabled) event.preventDefault();
                      // A key press has no click count, and the menu opens by itself.
                      else if (event.detail > 0) setOpen(!open);
                    }}
                    className={cn(
                      "touch-area relative grid h-7 w-5 shrink-0 cursor-grab touch-none place-items-center rounded-md text-muted-foreground outline-none select-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing data-open:bg-accent data-open:text-foreground",
                      disabled && "cursor-default opacity-50 active:cursor-default",
                    )}
                  >
                    <DotsSixVerticalIcon aria-hidden weight="bold" className="size-4" />
                  </button>
                }
              />
            }
          />
          {open || dragging ? null : (
            <TooltipContent>{intl.formatMessage(messages.handleHint)}</TooltipContent>
          )}
        </Tooltip>
        <DropdownMenuContent aria-label={intl.formatMessage(messages.menu, { name })} minWidth="xs">
          <MoveItem
            icon={<ArrowUpIcon />}
            label={messages.up}
            keys={SHORTCUTS.up}
            disabled={isFirst}
            onMove={(atOnce) => moveTo(index - 1, atOnce)}
          />
          <MoveItem
            icon={<ArrowDownIcon />}
            label={messages.down}
            keys={SHORTCUTS.down}
            disabled={isLast}
            onMove={(atOnce) => moveTo(index + 1, atOnce)}
          />
          <DropdownMenuSeparator />
          <MoveItem
            icon={<ArrowLineUpIcon />}
            label={messages.top}
            keys={SHORTCUTS.top}
            disabled={isFirst}
            onMove={(atOnce) => moveTo(0, atOnce)}
          />
          <MoveItem
            icon={<ArrowLineDownIcon />}
            label={messages.bottom}
            keys={SHORTCUTS.bottom}
            disabled={isLast}
            onMove={(atOnce) => moveTo(total - 1, atOnce)}
          />
        </DropdownMenuContent>
      </DropdownMenu>
      {place}
    </span>
  );
}

function MoveItem({
  icon,
  label,
  keys,
  disabled,
  onMove,
}: {
  icon: ReactNode;
  label: (typeof messages)[keyof typeof messages];
  keys: string;
  disabled: boolean;
  onMove: (atOnce: boolean) => void;
}) {
  const intl = useIntl();
  return (
    <DropdownMenuItem disabled={disabled} onClick={(event) => onMove(event.detail === 0)}>
      {icon}
      {intl.formatMessage(label)}
      {/* A phone has no keys to press. */}
      <span className="ms-auto pointer-coarse:hidden">
        <DropdownMenuShortcut>
          <Shortcut keys={keys} />
        </DropdownMenuShortcut>
      </span>
    </DropdownMenuItem>
  );
}

/** The up and down arrows of a row in a `SortableList`, before its other buttons. */
export function SortableArrows({
  size = "icon-sm",
}: {
  size?: "icon-xs" | "icon-compact" | "icon-sm";
}) {
  const intl = useIntl();
  const { name, index, total, canMove, disabled, moveTo } = useSortableRow();
  if (!canMove) return null;
  return (
    <span className="flex shrink-0 items-center">
      <Button
        type="button"
        variant="ghost"
        size={size}
        disabled={disabled || index === 0}
        focusableWhenDisabled
        aria-label={intl.formatMessage(messages.upNamed, { name })}
        onClick={(event) => moveTo(index - 1, event.detail === 0)}
      >
        <ArrowUpIcon />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size={size}
        disabled={disabled || index === total - 1}
        focusableWhenDisabled
        aria-label={intl.formatMessage(messages.downNamed, { name })}
        onClick={(event) => moveTo(index + 1, event.detail === 0)}
      >
        <ArrowDownIcon />
      </Button>
    </span>
  );
}

/** What a tall row hides while a row of its list is dragged. It stays mounted, with what people typed. */
export function SortableDetails({ children }: { children: ReactNode }) {
  return <div className={useSortableRow().folded ? "hidden" : "contents"}>{children}</div>;
}

/** What a tall row shows in one line while a row of its list is dragged. */
export function SortableSummary({ children }: { children: ReactNode }) {
  return useSortableRow().folded ? children : null;
}
