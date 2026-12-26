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

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { CatBilingualImportHandler } from "./bilingual-import";

import { ContentEditorImportDialog } from "./import-dialog";

const onImport = vi.fn<CatBilingualImportHandler>(async () => ({
  matched: 1,
  imported: 1,
  unchanged: 0,
  skipped: 0,
  files: 1,
  tagMismatch: 0,
  tagMismatchKeys: [],
}));

function renderDialog(canApprove?: boolean) {
  render(
    <IntlProvider locale="en" messages={{}}>
      <ContentEditorImportDialog
        open
        onOpenChange={() => undefined}
        locale="fr-FR"
        canApprove={canApprove}
        onImport={onImport}
      />
    </IntlProvider>,
  );
}

async function chooseAndImport() {
  const input = document.querySelector('input[type="file"]');
  expect(input).toBeInstanceOf(HTMLInputElement);
  await userEvent.upload(
    input as HTMLInputElement,
    new File(["key,source,target"], "queue.csv", { type: "text/csv" }),
    // The file input is hidden behind its button.
    { pointerEventsCheck: 0 },
  );
  await userEvent.click(screen.getByRole("button", { name: "Import" }));
}

async function choose(row: string, option: string) {
  await userEvent.click(screen.getByRole("combobox", { name: row }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
}

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("ContentEditorImportDialog", () => {
  it("keeps approved translations and sends changed rows to review by default", async () => {
    renderDialog();

    await chooseAndImport();

    expect(onImport).toHaveBeenCalledWith(
      expect.any(File),
      "needs_review",
      {
        allowEqualToSource: false,
        overwriteApproved: false,
      },
      expect.any(Function),
    );
  });

  it("names the rows it did not save, and counts the ones it does not list", async () => {
    onImport.mockResolvedValueOnce({
      matched: 4,
      imported: 1,
      unchanged: 0,
      skipped: 3,
      files: 1,
      tagMismatch: 0,
      tagMismatchKeys: [],
      qaMustFix: 3,
      qaMustFixKeys: ["cart.pay", "cart.save"],
    });
    renderDialog();

    await chooseAndImport();

    expect(
      await screen.findByText(
        "Did not save 3 rows that fail a QA check the project requires fixing: cart.pay, cart.save and 1 more.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Imported 1 translation.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Import" })).toBeNull();
  });

  it("says why an import failed and keeps the file", async () => {
    onImport.mockRejectedValueOnce(new Error("The file has no key column."));
    renderDialog();

    await chooseAndImport();

    expect(await screen.findByText("The file has no key column.")).toBeTruthy();
    expect(screen.getByText("queue.csv")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Import" })).toHaveProperty("disabled", false);
  });

  it("replaces approved translations and approves changed rows when an approver asks", async () => {
    renderDialog();
    await choose("Approve", "Changed rows");
    await choose("Approved text", "Replace it");

    await chooseAndImport();

    expect(onImport).toHaveBeenCalledWith(
      expect.any(File),
      "approve_changed",
      {
        allowEqualToSource: false,
        overwriteApproved: true,
      },
      expect.any(Function),
    );
  });

  it("offers someone who cannot approve neither approval nor replacing approved text", async () => {
    renderDialog(false);

    expect(screen.queryByRole("combobox", { name: "Approve" })).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Approved text" })).toBeNull();
    expect(screen.getByRole("combobox", { name: "Same as source" })).toBeTruthy();

    await chooseAndImport();

    expect(onImport).toHaveBeenCalledWith(
      expect.any(File),
      "needs_review",
      {
        allowEqualToSource: false,
        overwriteApproved: false,
      },
      expect.any(Function),
    );
  });
});
