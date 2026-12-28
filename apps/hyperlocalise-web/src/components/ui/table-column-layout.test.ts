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
import { describe, expect, it } from "vite-plus/test";

import {
  tableColumnWidths,
  DEFAULT_TABLE_COLUMN_LAYOUT,
  isDefaultTableColumnLayout,
  moveColumn,
  nextSort,
  orderColumns,
  parseTableColumnLayout,
  showColumn,
  sortRowsBy,
  visibleColumns,
  type ArrangedColumn,
  type TableColumnLayout,
} from "./table-column-layout";

const columns = [
  { id: "name", primary: true },
  { id: "status" },
  { id: "project" },
  { id: "words" },
  { id: "menu", actions: true },
];
const ids = (list: readonly { id: string }[]) => list.map(({ id }) => id);

describe("orderColumns", () => {
  it("keeps the list's own order until somebody moves a column", () => {
    expect(ids(orderColumns(columns, []))).toEqual(["name", "status", "project", "words", "menu"]);
  });

  it("keeps the name first and the buttons last, whatever was saved", () => {
    expect(ids(orderColumns(columns, ["menu", "words", "name", "status", "project"]))).toEqual([
      "name",
      "words",
      "status",
      "project",
      "menu",
    ]);
  });

  it("puts a column that was added later after the one it follows, and forgets removed ones", () => {
    expect(ids(orderColumns(columns, ["words", "gone", "status", "words"]))).toEqual([
      "name",
      "words",
      "status",
      "project",
      "menu",
    ]);
  });
});

describe("visibleColumns", () => {
  it("never hides the name or the buttons", () => {
    const layout = { ...DEFAULT_TABLE_COLUMN_LAYOUT, hidden: ["name", "menu", "project"] };
    expect(ids(visibleColumns(columns, layout))).toEqual(["name", "status", "words", "menu"]);
  });
});

describe("an optional column", () => {
  const optional: ArrangedColumn[] = [
    { id: "name", primary: true },
    { id: "due" },
    { id: "words", optional: true },
  ];
  const shownIds = (layout: TableColumnLayout) => ids(visibleColumns(optional, layout));

  it("is off until somebody turns it on, and off again without a trace", () => {
    const [, due, words] = optional;
    expect(shownIds(DEFAULT_TABLE_COLUMN_LAYOUT)).toEqual(["name", "due"]);

    const on = {
      ...DEFAULT_TABLE_COLUMN_LAYOUT,
      ...showColumn(words!, DEFAULT_TABLE_COLUMN_LAYOUT, true),
    };
    expect(shownIds(on)).toEqual(["name", "due", "words"]);
    expect(isDefaultTableColumnLayout(on)).toBe(false);
    expect(parseTableColumnLayout(on)).toEqual(on);

    const off = { ...on, ...showColumn(words!, on, false) };
    expect(isDefaultTableColumnLayout(off)).toBe(true);
    // The other columns are listed while they are off.
    expect(showColumn(due!, off, false)).toEqual({ hidden: ["due"] });
    expect(showColumn(due!, { ...off, hidden: ["due"] }, true)).toEqual({ hidden: [] });
  });
});

describe("moveColumn", () => {
  const layout = DEFAULT_TABLE_COLUMN_LAYOUT;

  it("moves a column to either side of another", () => {
    expect(moveColumn(columns, layout, { id: "words", to: "status", after: false })).toEqual([
      "words",
      "status",
      "project",
    ]);
    expect(moveColumn(columns, layout, { id: "status", to: "project", after: true })).toEqual([
      "project",
      "status",
      "words",
    ]);
  });

  it("puts a column that is dropped on the name first", () => {
    expect(moveColumn(columns, layout, { id: "words", to: "name", after: true })).toEqual([
      "words",
      "status",
      "project",
    ]);
  });

  it("leaves the name where it is", () => {
    expect(moveColumn(columns, layout, { id: "name", to: "words", after: true })).toEqual([]);
  });
});

describe("nextSort", () => {
  it("sorts, turns around, then goes back to the list's order", () => {
    const first = nextSort(null, "words", true);
    expect(first).toEqual({ columnId: "words", descending: true });
    const second = nextSort(first, "words", true);
    expect(second).toEqual({ columnId: "words", descending: false });
    expect(nextSort(second, "words", true)).toBeNull();
  });

  it("starts again on another column", () => {
    expect(nextSort({ columnId: "words", descending: false }, "name", false)).toEqual({
      columnId: "name",
      descending: false,
    });
  });
});

describe("sortRowsBy", () => {
  it("keeps rows without a value last both ways", () => {
    const rows = [3, null, 1, undefined, 2];
    expect(sortRowsBy(rows, (row) => row, false)).toEqual([1, 2, 3, null, undefined]);
    expect(sortRowsBy(rows, (row) => row, true)).toEqual([3, 2, 1, null, undefined]);
  });

  it("sorts words in the language of the app, with numbers in them by size", () => {
    const rows = ["Page 10", "ångström", "page 2", "zebra"];
    expect(sortRowsBy(rows, (row) => row, false, "sv")).toEqual([
      "page 2",
      "Page 10",
      "zebra",
      "ångström",
    ]);
  });
});

describe("parseTableColumnLayout", () => {
  it("drops what isn't a layout", () => {
    expect(parseTableColumnLayout("words")).toEqual(DEFAULT_TABLE_COLUMN_LAYOUT);
    expect(
      parseTableColumnLayout({
        order: ["words", 3],
        widths: { words: 120, status: 4, name: "wide" },
        hidden: null,
      }),
    ).toEqual({ order: ["words"], widths: { words: 120 }, hidden: [] });
  });

  it("knows when nothing was changed", () => {
    expect(isDefaultTableColumnLayout(DEFAULT_TABLE_COLUMN_LAYOUT)).toBe(true);
    expect(isDefaultTableColumnLayout({ order: [], widths: { a: 90 }, hidden: [] })).toBe(false);
  });
});

describe("tableColumnWidths", () => {
  const list = [
    { id: "name", primary: true },
    { id: "languages", width: "medium", minRem: 8.25, maxRem: 18 },
    { id: "updated", width: "medium" },
  ] as const;

  it("lets only the columns that can give way follow the width of the list", () => {
    const [name, languages, updated] = tableColumnWidths(list, {}).columns;
    expect(name!.width).toBeUndefined();
    expect(languages!.width).toMatch(/^calc\(clamp\(8\.25rem, .*100cqi/);
    expect(updated!.width).toMatch(/^[\d.]+rem$/);
  });

  it("counts the narrowest widths and the checkbox before the list scrolls sideways", () => {
    const { total } = tableColumnWidths(list, {});
    const wide = tableColumnWidths(
      list.map((column) => ({ ...column, minRem: undefined })),
      {},
    );
    expect(total).toBeLessThan(wide.total);
    expect(tableColumnWidths(list, {}, { hasCheckbox: true }).total).toBeGreaterThan(total);
  });

  it("keeps a column at the width that somebody gave it", () => {
    const { columns } = tableColumnWidths(list, { languages: 320 });
    expect(columns[1]!.width).toBe("20rem");
  });
});
