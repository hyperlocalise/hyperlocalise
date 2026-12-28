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
// @vitest-environment happy-dom

import { fireEvent, render, screen, within } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  GroupedTable,
  type GroupedTableColumn,
  type GroupedTableGroup,
  type GroupedTableQuery,
} from "./grouped-table";

type Row = { id: string; name: string; count?: number; languages?: string };

const rows: Row[] = [
  { id: "a", name: "Marketing", count: 1200, languages: "English, Japanese" },
  { id: "b", name: "Support", languages: "" },
];

const nameColumn: GroupedTableColumn<Row> = {
  id: "name",
  label: "Name",
  primary: true,
  cell: (row) => row.name,
};
const countColumn: GroupedTableColumn<Row> = {
  id: "count",
  label: "Segments",
  numeric: true,
  width: "compact",
  cell: (row) => row.count?.toLocaleString("en"),
};
const languagesColumn: GroupedTableColumn<Row> = {
  id: "languages",
  label: "Languages used across every connected translation project",
  width: "wide",
  overflow: "wrap",
  cell: (row) => row.languages,
};

const successQuery: GroupedTableQuery = {
  isLoading: false,
  isError: false,
  isSuccess: true,
  error: null,
};

function group(overrides: Partial<GroupedTableGroup<Row>> = {}) {
  return {
    id: "workspace",
    title: "Hyperlocalise",
    count: rows.length,
    items: rows,
    query: successQuery,
    emptyTitle: "Create your first memory",
    ...overrides,
  } satisfies GroupedTableGroup<Row>;
}

function renderTable(
  columns: GroupedTableColumn<Row>[],
  groups: GroupedTableGroup<Row>[] = [group()],
) {
  return render(
    <IntlProvider locale="en" messages={{}}>
      <GroupedTable
        ariaLabel="Translation memories"
        columns={columns}
        groups={groups}
        getRowId={(row) => row.id}
      />
    </IntlProvider>,
  );
}

/** A cell without the column's name, which only phones show. */
function cellValue(cell: HTMLElement) {
  return cell.querySelector("[data-slot=table-cell-value]") ?? cell;
}

/** The cells of a row in order. The one that names the row is its header. */
function cellsOf(row: HTMLElement) {
  return [...row.querySelectorAll<HTMLElement>("th, td")];
}

function cellTexts(rowName: string) {
  const row = screen.getByRole("row", { name: new RegExp(rowName) });
  return cellsOf(row).map((cell) => cellValue(cell).textContent);
}

describe("GroupedTable", () => {
  it("shows a group's icon without adding it to the button's name", () => {
    renderTable([nameColumn], [group({ icon: <img alt="" src="/logo.svg" /> })]);

    const header = screen.getByRole("button", { name: "Hyperlocalise 2" });
    expect(header.querySelector("img")).toHaveAttribute("src", "/logo.svg");
  });

  it("names the table and scopes each header to its column", () => {
    renderTable([nameColumn, countColumn, languagesColumn]);

    const table = screen.getByRole("table", { name: "Translation memories" });
    const headers = within(table).getAllByRole("columnheader");
    expect(headers.map((header) => header.textContent)).toEqual([
      "Name",
      "Segments",
      "Languages used across every connected translation project",
    ]);
    for (const header of headers) {
      expect(header).toHaveAttribute("scope", "col");
    }
  });

  it("leaves the name room beside the fixed columns", () => {
    renderTable([nameColumn, countColumn, languagesColumn]);
    // 12rem for the name, 9 for `compact` and 14 for `wide`.
    expect(screen.getByRole("table").style.getPropertyValue("--table-min-width")).toBe("35rem");
  });

  it("moves cells with their headings when columns are reordered", () => {
    const { unmount } = renderTable([nameColumn, countColumn, languagesColumn]);
    expect(cellTexts("Marketing")).toEqual(["Marketing", "1,200", "English, Japanese"]);
    unmount();

    renderTable([languagesColumn, nameColumn, countColumn]);
    const headers = screen.getAllByRole("columnheader").map((header) => header.textContent);
    expect(headers[0]).toBe("Languages used across every connected translation project");
    expect(cellTexts("Marketing")).toEqual(["English, Japanese", "Marketing", "1,200"]);
  });

  it("fills missing values with a placeholder without shifting other columns", () => {
    renderTable([nameColumn, countColumn, languagesColumn]);

    const cells = cellsOf(screen.getByRole("row", { name: /Support/ }));
    expect(cells).toHaveLength(3);
    expect(screen.getByRole("rowheader", { name: "Support" })).toBe(cells[0]);
    expect(within(cells[2]).getByRole("img", { name: "No value" })).toBeInTheDocument();
    expect(within(cells[1]).getByRole("img", { name: "No value" })).toHaveTextContent("—");
  });

  it("applies typed alignment, width and overflow to headers and cells alike", () => {
    renderTable([nameColumn, countColumn, languagesColumn]);

    const [nameHeader, countHeader, languagesHeader] = screen.getAllByRole("columnheader");
    expect(nameHeader).toHaveClass("text-start");
    expect(countHeader).toHaveClass("text-end", "w-36");
    expect(languagesHeader).toHaveClass("w-56", "break-words");

    const [nameCell, countCell, languagesCell] = cellsOf(
      screen.getByRole("row", { name: /Marketing/ }),
    );
    expect(nameCell).toHaveClass("font-medium", "text-foreground");
    expect(countCell).toHaveClass("text-end", "tabular-nums", "w-36");
    expect(cellValue(languagesCell).firstElementChild).toHaveClass("break-words");
    expect(nameCell.firstElementChild).toHaveClass("truncate");
  });

  it("keeps existing rows usable when a later update fails", () => {
    const refetch = vi.fn();
    renderTable(
      [nameColumn, countColumn],
      [
        group({
          query: {
            isLoading: false,
            isError: true,
            isSuccess: false,
            error: new Error("Provider timed out"),
            refetch,
          },
        }),
      ],
    );

    expect(screen.getByRole("row", { name: /Marketing/ })).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /Support/ })).toBeInTheDocument();
    expect(screen.getByText("Provider timed out")).toBeInTheDocument();
    const errorCell = screen.getByText("Provider timed out").closest("td");
    expect(errorCell).toHaveAttribute("colspan", "2");

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("renders loading, first-use and no-results content as table rows", () => {
    const { unmount } = renderTable(
      [nameColumn, countColumn],
      [group({ items: [], query: { ...successQuery, isLoading: true, isSuccess: false } })],
    );
    const table = screen.getByRole("table", { name: "Translation memories" });
    expect(table).toHaveAttribute("aria-busy", "true");
    expect(table.querySelectorAll("tbody tr")).toHaveLength(3);
    unmount();

    const { unmount: unmountEmpty } = renderTable(
      [nameColumn, countColumn],
      [group({ items: [], count: 0, noResults: { title: "Nothing matches" } })],
    );
    expect(screen.getByText("Create your first memory").closest("td")).toHaveAttribute(
      "colspan",
      "2",
    );
    expect(screen.queryByText("Nothing matches")).not.toBeInTheDocument();
    unmountEmpty();

    renderTable(
      [nameColumn, countColumn],
      [group({ items: [], count: 0, isFiltered: true, noResults: { title: "Nothing matches" } })],
    );
    expect(screen.getByText("Nothing matches").closest("td")).toHaveAttribute("colspan", "2");
    expect(screen.queryByText("Create your first memory")).not.toBeInTheDocument();
  });
});
