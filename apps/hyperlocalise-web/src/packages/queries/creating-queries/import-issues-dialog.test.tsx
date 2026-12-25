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

import { fireEvent, render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { ImportIssuesDialog } from "./import-issues-dialog";

const onImport = vi.fn();

function renderDialog() {
  render(
    <IntlProvider locale="en" messages={{}}>
      <ImportIssuesDialog
        open
        onOpenChange={() => undefined}
        columns={[{ id: "column_1", key: "product_area", label: "Product area", type: "text" }]}
        onImport={onImport}
        onImported={async () => undefined}
        format="csv"
      />
    </IntlProvider>,
  );
}

function chooseFile(content: string) {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  fireEvent.change(input, { target: { files: [new File([content], "queries.csv")] } });
}

describe("ImportIssuesDialog", () => {
  it("names what each column of the file becomes", async () => {
    renderDialog();
    chooseFile("Summary,Product area,Theme\nLabel is cut off,Checkout,Layout");

    expect(await screen.findByRole("button", { name: "Summary becomes: Title" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Product area becomes: Product area" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Theme becomes: Create: Theme" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Column type for Theme" }).textContent).toContain(
      "Select",
    );
    expect(screen.getByText("Example: Label is cut off")).toBeTruthy();
    expect(screen.getByText("3 columns, 1 row")).toBeTruthy();
  });

  it("asks for the title before it previews", async () => {
    renderDialog();
    chooseFile("Theme\nLayout");

    expect(await screen.findByText("Choose which column is the title")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Preview import" })).toHaveProperty("disabled", true);
  });

  it("shows what will happen, then what happened", async () => {
    const answer = {
      totalRows: 3,
      created: 1,
      skippedDuplicates: 1,
      skippedInvalid: 1,
      columnsCreated: [],
      warnings: [],
      errors: [{ row: 3, message: "Title is required" }],
    };
    onImport.mockResolvedValue(answer);
    renderDialog();
    chooseFile("Title,Theme\nLabel is cut off,Layout");

    fireEvent.click(await screen.findByRole("button", { name: "Preview import" }));
    expect(await screen.findByText("1 query to import")).toBeTruthy();
    expect(screen.getByText("1 row can't be imported")).toBeTruthy();
    expect(screen.getByText("Row 3: Title is required")).toBeTruthy();
    expect(onImport).toHaveBeenLastCalledWith(expect.objectContaining({ dryRun: true }));

    fireEvent.click(screen.getByRole("button", { name: "Import 1 query" }));
    expect(await screen.findByText("Imported 1 query")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
    expect(onImport).toHaveBeenLastCalledWith(expect.objectContaining({ dryRun: false }));
  });

  it("says in the dialog why the preview failed", async () => {
    onImport.mockRejectedValueOnce(new Error("offline"));
    renderDialog();
    chooseFile("Title\nLabel is cut off");

    fireEvent.click(await screen.findByRole("button", { name: "Preview import" }));
    expect(await screen.findByText("Couldn't import the queries")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Title becomes: Title" })).toBeTruthy();
  });

  it("stays on the file step when a quote is never closed", async () => {
    renderDialog();
    chooseFile('Title\n"Label is cut off\nIcon is missing');

    expect(await screen.findByText(/^Couldn't read the spreadsheet/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Preview import" })).toHaveProperty("disabled", true);
  });
});
