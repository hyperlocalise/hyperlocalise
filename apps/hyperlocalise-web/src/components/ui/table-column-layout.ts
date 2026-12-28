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

/** What a column holds. It decides the words in its menu and which way it sorts first. */
/** `choice` is in the order that people gave its choices. */
export type TableColumnKind = "text" | "number" | "date" | "status" | "choice" | "yes-no";

export type TableSort = { columnId: string; descending: boolean };

/** How one person has set up the columns of a list. Empty until they change something. */
export type TableColumnLayout = {
  /** Column ids. A column that is missing here, such as a new one, keeps its usual place. */
  order: readonly string[];
  /** In pixels. A column that is missing here has its usual width. */
  widths: Readonly<Record<string, number>>;
  hidden: readonly string[];
  /** The `optional` columns that they turned on. Left out while there are none. */
  shown?: readonly string[];
};

export const DEFAULT_TABLE_COLUMN_LAYOUT: TableColumnLayout = { order: [], widths: {}, hidden: [] };

/** What arranging and sorting need to know about a column. */
export type ArrangedColumn = {
  id: string;
  /** Names the row. It comes first and can't be moved or hidden. */
  primary?: boolean;
  /** Has buttons rather than a value. It comes last and can't be moved, hidden or resized. */
  actions?: boolean;
  /** Off until somebody turns it on in the menu above the list. */
  optional?: boolean;
  /**
   * How narrow the column gets when the list has less room, in rem. Only for what still reads well
   * then, such as languages in a `ChipStack` or a name. Without it, the column keeps its width.
   */
  minRem?: number;
  /** How wide it gets when there is room to spare, in rem, to show more. */
  maxRem?: number;
};

export const TABLE_COLUMN_MIN_WIDTH = 72;
/** The widest that "Fit to content" makes a column. People can drag it wider. */
export const TABLE_COLUMN_MAX_FIT = 480;
/** How far one press of an arrow key resizes a column. */
export const TABLE_COLUMN_KEY_STEP = 16;

/** Every column in the person's order: the name first, buttons last, new columns where they belong. */
export function orderColumns<C extends ArrangedColumn>(
  columns: readonly C[],
  order: readonly string[],
): C[] {
  const movable = columns.filter((column) => !column.primary && !column.actions);
  const known = new Map(movable.map((column) => [column.id, column]));
  const arranged = [...new Set(order)].flatMap((id) => known.get(id) ?? []);
  movable.forEach((column, index) => {
    if (arranged.includes(column)) return;
    // After the column that comes before it in the list's own order.
    const before = movable[index - 1];
    arranged.splice(before ? arranged.indexOf(before) + 1 : 0, 0, column);
  });
  return [
    ...columns.filter((column) => column.primary),
    ...arranged,
    ...columns.filter((column) => column.actions && !column.primary),
  ];
}

/** Whether the person has this column on. */
export function isColumnShown(
  { id, primary, actions, optional }: ArrangedColumn,
  { hidden, shown }: TableColumnLayout,
) {
  if (primary || actions) return true;
  return optional ? (shown?.includes(id) ?? false) : !hidden.includes(id);
}

/** The change to a layout that turns a column on or off. */
export function showColumn(
  { id, optional }: ArrangedColumn,
  { hidden, shown = [] }: TableColumnLayout,
  isShown: boolean,
): Partial<TableColumnLayout> {
  const changed = optional ? shown : hidden;
  const rest = changed.filter((other) => other !== id);
  // An optional column is listed while it is on, and any other while it is off.
  const next = isShown === (optional ?? false) ? [...rest, id] : rest;
  return optional ? { shown: next } : { hidden: next };
}

export function visibleColumns<C extends ArrangedColumn>(
  columns: readonly C[],
  layout: TableColumnLayout,
): C[] {
  return orderColumns(columns, layout.order).filter((column) => isColumnShown(column, layout));
}

/** The order after moving one column next to another. */
export function moveColumn(
  columns: readonly ArrangedColumn[],
  layout: TableColumnLayout,
  move: { id: string; to: string; after: boolean },
): readonly string[] {
  const ids = orderColumns(columns, layout.order)
    .filter((column) => !column.primary && !column.actions)
    .map((column) => column.id);
  if (move.id === move.to || !ids.includes(move.id)) return layout.order;
  const rest = ids.filter((id) => id !== move.id);
  const target = rest.indexOf(move.to);
  // Next to the name is the first place.
  rest.splice(target === -1 ? 0 : target + (move.after ? 1 : 0), 0, move.id);
  return rest;
}

/** Figures start with the largest, dates with the newest and ticks with a tick. Words start with A. */
export function sortsDescendingFirst(kind: TableColumnKind = "text") {
  return kind === "number" || kind === "date" || kind === "yes-no";
}

/** What pressing a heading does: sort, then the other way round, then back to the list's order. */
export function nextSort(
  sort: TableSort | null,
  columnId: string,
  descendingFirst: boolean,
): TableSort | null {
  if (sort?.columnId !== columnId) return { columnId, descending: descendingFirst };
  return sort.descending === descendingFirst ? { columnId, descending: !descendingFirst } : null;
}

export type TableSortValue = string | number | null | undefined;

/** Sorts rows by a value. Rows without one come last both ways, and equal rows keep their order. */
export function sortRowsBy<T>(
  rows: readonly T[],
  valueOf: (row: T) => TableSortValue,
  descending: boolean,
  locale?: string,
): T[] {
  const words = new Intl.Collator(locale, { numeric: true, sensitivity: "base" });
  const isEmpty = (value: TableSortValue) => value === null || value === undefined || value === "";
  return rows
    .map((row) => ({ row, value: valueOf(row) }))
    .toSorted((left, right) => {
      if (isEmpty(left.value) || isEmpty(right.value)) {
        return Number(isEmpty(left.value)) - Number(isEmpty(right.value));
      }
      const order =
        typeof left.value === "number" && typeof right.value === "number"
          ? left.value - right.value
          : words.compare(String(left.value), String(right.value));
      return descending ? -order : order;
    })
    .map(({ row }) => row);
}

/** A layout as it was saved, without anything that isn't one. */
export function parseTableColumnLayout(value: unknown): TableColumnLayout {
  if (!value || typeof value !== "object") return DEFAULT_TABLE_COLUMN_LAYOUT;
  const { order, widths, hidden, shown } = value as Record<string, unknown>;
  const ids = (list: unknown) =>
    Array.isArray(list) ? list.filter((id): id is string => typeof id === "string") : [];
  const isWidth = (entry: [string, unknown]): entry is [string, number] =>
    typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] >= TABLE_COLUMN_MIN_WIDTH;
  const shownIds = ids(shown);
  return {
    order: ids(order),
    widths:
      widths && typeof widths === "object"
        ? Object.fromEntries(Object.entries(widths).filter(isWidth))
        : {},
    hidden: ids(hidden),
    ...(shownIds.length > 0 ? { shown: shownIds } : null),
  };
}

export function isDefaultTableColumnLayout({
  order,
  widths,
  hidden,
  shown = [],
}: TableColumnLayout) {
  return (
    order.length === 0 &&
    hidden.length === 0 &&
    shown.length === 0 &&
    Object.keys(widths).length === 0
  );
}

/** The widths of `Table`'s columns, in rem. A `fill` column has at least this much. */
export const TABLE_COLUMN_REM = {
  fill: 8,
  icon: 3,
  narrow: 7,
  compact: 9,
  /** For a `RelativeTime`. Use `TIME_COLUMN_SIZE`. */
  time: 10,
  medium: 12,
  wide: 14,
  /** For a long text that is as important as the name, such as a translation. Give it a `minRem`. */
  text: 20,
} as const;

/** A column with a `RelativeTime`. "Yesterday, 12:48 PM" is its longest text, and stays whole. */
export const TIME_COLUMN_SIZE = { width: "time", minRem: 9.25 } as const;

/** A column of languages, with a `LanguageList` that `collapses`. */
export const LANGUAGES_COLUMN_SIZE = { width: "medium", minRem: 8.25, maxRem: 18 } as const;

/** Beside its name, a row can show its second line. */
const NAME_REM = 20;
/** Once the other columns are as narrow as they get, the name gives way too. */
const NAME_MIN_REM = 12;
/** Room that the name takes before a column with a `maxRem` grows. */
const NAME_SPARE_REM = 10;
const NAME_SHARE = 0.7;

type SizedTableColumn = ArrangedColumn & { width?: keyof typeof TABLE_COLUMN_REM };

const round = (value: number) => Math.round(value * 10_000) / 10_000;

/**
 * The width of each column, in CSS. Columns with a `minRem` give way first, all at once, and then the
 * name. They follow the width of the list (`cqi`), so nothing has to be measured. A column that
 * people resized keeps that width, and the others don't move while they drag it.
 */
export function tableColumnWidths(
  columns: readonly SizedTableColumn[],
  widths: TableColumnLayout["widths"],
  { hasCheckbox = false }: { hasCheckbox?: boolean } = {},
) {
  const sized = columns.map(({ id, width = "fill", primary, minRem, maxRem }) => {
    const full = width === "fill" && primary ? NAME_REM : TABLE_COLUMN_REM[width];
    return {
      full,
      min: primary ? full : (minRem ?? full),
      max: maxRem ?? full,
      own: widths[id] === undefined ? undefined : widths[id] / 16,
    };
  });
  const checkbox = hasCheckbox ? TABLE_COLUMN_REM.icon : 0;
  const sum = (values: readonly number[]) => round(values.reduce((all, value) => all + value, 0));
  const narrowest = checkbox + sum(sized.map(({ min }) => min));
  const give = sum(sized.map(({ full, min }) => full - min));
  const grownFrom = narrowest + give + NAME_SPARE_REM;

  const css = sized.map(({ full, min, max, own }) => {
    if (own !== undefined) return `${own}rem`;
    const base =
      full === min
        ? `${full}rem`
        : `clamp(${min}rem, ${min}rem + (100cqi - ${narrowest}rem) * ${round((full - min) / give)}, ${full}rem)`;
    return full === max
      ? base
      : `calc(${base} + clamp(0rem, (100cqi - ${grownFrom}rem) * ${round(1 - NAME_SHARE)}, ${round(max - full)}rem))`;
  });
  // The name takes the room that is left, until somebody resizes a column.
  const nameFills = columns.some(({ id, primary }) => primary && widths[id] === undefined);
  return {
    /** The narrowest that the table gets, in rem. Below it, the list scrolls sideways. */
    total:
      checkbox +
      sum(
        sized.map(({ min, own }, index) => own ?? (columns[index]!.primary ? NAME_MIN_REM : min)),
      ),
    columns: columns.map(({ id, primary, actions }, index) => ({
      id,
      width: (primary && nameFills) || (actions && !nameFills) ? undefined : css[index],
    })),
    /** Nothing takes the room that is left, so an empty column does. */
    needsFiller: !nameFills && !columns.some(({ actions }) => actions),
  };
}
