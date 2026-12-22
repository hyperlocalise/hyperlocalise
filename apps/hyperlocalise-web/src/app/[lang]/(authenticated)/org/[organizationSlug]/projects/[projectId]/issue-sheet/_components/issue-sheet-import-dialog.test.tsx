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

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { IssueSheetImportDialog } from "./issue-sheet-import-dialog";

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: {}, loading: false }),
}));

const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: toastError } }));

function renderDialog() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <IntlProvider locale="en" messages={{}}>
        <IssueSheetImportDialog
          open
          onOpenChange={() => undefined}
          organizationSlug="acme"
          projectId="project_1"
          columns={[{ id: "column_1", key: "product_area", label: "Product area", type: "text" }]}
          onImported={async () => undefined}
          format="csv"
        />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

function chooseFile(content: string) {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  fireEvent.change(input, { target: { files: [new File([content], "queries.csv")] } });
}

describe("IssueSheetImportDialog", () => {
  it("names what each column of the file becomes", async () => {
    renderDialog();
    chooseFile("Summary,Product area,Theme\nLabel is cut off,Checkout,Layout");

    const shown = async (header: string) => {
      const row = (await screen.findByRole("rowheader", { name: header })).closest("tr")!;
      return within(row)
        .getAllByRole("combobox")
        .map((select) => select.querySelector("[data-slot=select-value]")?.textContent);
    };
    expect(await shown("Summary")).toEqual(["Title"]);
    expect(await shown("Product area")).toEqual(["Product area"]);
    expect(await shown("Theme")).toEqual(["Create: Theme", "Select"]);
  });

  it("stays on the file step when a quote is never closed", async () => {
    renderDialog();
    chooseFile('Title\n"Label is cut off\nIcon is missing');

    await vi.waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("Could not parse the spreadsheet"),
    );
    expect(screen.queryByRole("button", { name: "Preview import" })).not.toBeInTheDocument();
  });
});
