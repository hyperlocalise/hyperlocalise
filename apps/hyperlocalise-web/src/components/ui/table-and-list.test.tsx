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
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { DescriptionItem, DescriptionList } from "./description-list";
import { List, ListItem } from "./list";
import {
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
} from "./table";

function renderHead(head: ReactNode) {
  return render(
    <Table aria-label="Keywords">
      <TableHeader>
        <TableRow>{head}</TableRow>
      </TableHeader>
    </Table>,
  );
}

describe("Table", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps a closed detail row away from screen readers", () => {
    const table = (open: boolean) => (
      <Table aria-label="Languages">
        <TableBody>
          <TableRow>
            <TableRowHeader>French</TableRowHeader>
          </TableRow>
          <TableDetailRow colSpan={1} open={open}>
            12 strings left
          </TableDetailRow>
        </TableBody>
      </Table>
    );
    const { rerender } = render(table(false));
    expect(screen.getAllByRole("row")).toHaveLength(1);
    expect(screen.queryByText("12 strings left")).not.toBeInTheDocument();
    rerender(table(true));
    expect(screen.getByRole("cell", { name: "12 strings left" })).toBeInTheDocument();
  });

  it("names rows and columns for screen readers", () => {
    render(
      <Table aria-label="Languages">
        <TableHeader>
          <TableRow>
            <TableHead>Language</TableHead>
            <TableHead numeric>Strings</TableHead>
            <TableHead hideLabel>Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow selected>
            <TableRowHeader>French</TableRowHeader>
            <TableCell numeric>12</TableCell>
            <TableCell />
          </TableRow>
        </TableBody>
      </Table>,
    );

    expect(screen.getByRole("table", { name: "Languages" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Actions" })).toHaveAttribute("scope", "col");
    expect(screen.getByRole("rowheader", { name: "French" })).toHaveAttribute("scope", "row");
    expect(screen.getByRole("columnheader", { name: "Strings" })).toHaveClass("text-end");
    expect(screen.getByRole("cell", { name: "12" })).toHaveClass("text-end", "tabular-nums");
  });

  // Browsers drop these roles from table elements whose `display` changes, so they must be explicit.
  it("states its roles and labels its cells when its rows can stack", () => {
    render(
      <Table aria-label="Languages" stackBelow="medium">
        <TableHeader>
          <TableRow>
            <TableHead>Language</TableHead>
            <TableHead>Strings</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableRowHeader>French</TableRowHeader>
            <TableCell label="Strings">12</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
    );

    expect(screen.getByRole("table")).toHaveAttribute("role", "table");
    for (const role of ["rowgroup", "row", "columnheader", "rowheader", "cell"]) {
      for (const element of screen.getAllByRole(role)) {
        expect(element).toHaveAttribute("role", role);
      }
    }
    expect(screen.getByRole("cell")).toHaveTextContent("Strings12");
  });

  it("leaves native roles alone when its rows cannot stack", () => {
    renderHead(<TableHead>Volume</TableHead>);

    expect(screen.getByRole("table")).not.toHaveAttribute("role");
    expect(screen.getByRole("columnheader")).not.toHaveAttribute("role");
  });

  it("sorts from a button in the header and reports the direction", () => {
    const onSort = vi.fn();
    const { rerender } = renderHead(
      <TableHead sort="none" onSort={onSort}>
        Volume
      </TableHead>,
    );

    expect(screen.getByRole("columnheader")).toHaveAttribute("aria-sort", "none");
    fireEvent.click(screen.getByRole("button", { name: "Volume" }));
    expect(onSort).toHaveBeenCalledTimes(1);

    rerender(
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead sort="descending" onSort={onSort}>
              Volume
            </TableHead>
          </TableRow>
        </TableHeader>
      </Table>,
    );
    expect(screen.getByRole("columnheader")).toHaveAttribute("aria-sort", "descending");
  });

  it("does not mark ordinary headers as sortable", () => {
    renderHead(<TableHead>Intent</TableHead>);

    expect(screen.getByRole("columnheader")).not.toHaveAttribute("aria-sort");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("matches loading placeholders to the columns and hides them from screen readers", () => {
    render(
      <Table busy aria-label="Projects">
        <TableBody>
          <TableLoadingRows columns={[{}, { numeric: true, width: "compact" }]} rows={2} />
        </TableBody>
      </Table>,
    );

    const table = screen.getByRole("table");
    expect(table).toHaveAttribute("aria-busy", "true");
    expect(within(table).queryAllByRole("row")).toHaveLength(0);
    const rows = table.querySelectorAll("tbody tr");
    expect(rows).toHaveLength(2);
    expect(rows[0]!.children).toHaveLength(2);
    expect(rows[0]!.children[1]).toHaveClass("text-end", "w-36");
  });

  it("shows a state and its action across every column", () => {
    render(
      <Table>
        <TableBody>
          <TableStateRow
            colSpan={4}
            title="No matches"
            description="Try another word."
            action={<button type="button">Reset</button>}
          />
        </TableBody>
      </Table>,
    );

    expect(screen.getByRole("cell")).toHaveAttribute("colspan", "4");
    expect(screen.getByText("Try another word.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reset" })).toBeInTheDocument();
  });

  it("collapses a group from its header", () => {
    const onToggle = vi.fn();
    render(
      <Table>
        <TableBody>
          <TableGroupRow colSpan={2} count={3} collapsed onToggle={onToggle}>
            en.json
          </TableGroupRow>
        </TableBody>
      </Table>,
    );

    const toggle = screen.getByRole("button", { name: /en\.json/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("adds a tab stop only while the table overflows", () => {
    let notify = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          notify = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    render(
      <Table aria-label="Wide table">
        <TableBody />
      </Table>,
    );
    const container = screen.getByRole("table").parentElement!;
    const scrollWidth = vi.spyOn(container, "scrollWidth", "get").mockReturnValue(0);

    act(() => notify());
    expect(container).not.toHaveAttribute("tabindex");

    scrollWidth.mockReturnValue(900);
    act(() => notify());
    expect(container).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("group", { name: "Wide table" })).toBe(container);
  });
});

describe("List", () => {
  it("keeps list semantics without markers", () => {
    render(
      <List variant="divided" frame="outline" aria-label="Files">
        <ListItem>en.json</ListItem>
        <ListItem>fr.json</ListItem>
      </List>,
    );

    const list = screen.getByRole("list", { name: "Files" });
    expect(list.tagName).toBe("UL");
    expect(list).toHaveAttribute("role", "list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
  });

  it("renders an ordered list", () => {
    render(
      <List ordered marker="decimal">
        <ListItem>Upload</ListItem>
      </List>,
    );

    expect(screen.getByRole("list").tagName).toBe("OL");
  });
});

describe("DescriptionList", () => {
  it("pairs each label with its value", () => {
    render(
      <DescriptionList>
        <DescriptionItem label="Format">JSON</DescriptionItem>
      </DescriptionList>,
    );

    expect(screen.getByText("Format").tagName).toBe("DT");
    expect(screen.getByText("Format").nextElementSibling).toBe(screen.getByText("JSON"));
    expect(screen.getByText("JSON").tagName).toBe("DD");
  });
});
