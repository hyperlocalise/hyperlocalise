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

import type { CatBilingualImportHandler } from "@/lib/projects/content-editor/content-editor-bilingual-import";

import { ContentEditorImportDialog } from "./content-editor-import-dialog";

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
  );
  await userEvent.click(screen.getByRole("button", { name: "Import" }));
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("ContentEditorImportDialog", () => {
  it("keeps approved translations and sends changed rows to review by default", async () => {
    renderDialog();

    await chooseAndImport();

    expect(onImport).toHaveBeenCalledWith(expect.any(File), "needs_review", {
      allowEqualToSource: false,
      overwriteApproved: false,
    });
  });

  it("replaces approved translations and approves changed rows when an approver asks", async () => {
    renderDialog();
    await userEvent.click(screen.getByRole("button", { name: "Changed rows" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Replace approved translations" }));

    await chooseAndImport();

    expect(onImport).toHaveBeenCalledWith(expect.any(File), "approve_changed", {
      allowEqualToSource: false,
      overwriteApproved: true,
    });
  });

  it("offers someone who cannot approve neither approval nor replacing approved text", async () => {
    renderDialog(false);

    expect(screen.queryByRole("button", { name: "Changed rows" })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: "Replace approved translations" })).toBeNull();
    expect(
      screen.getByRole("checkbox", { name: "Import rows that match the source text" }),
    ).toBeTruthy();

    await chooseAndImport();

    expect(onImport).toHaveBeenCalledWith(expect.any(File), "needs_review", {
      allowEqualToSource: false,
      overwriteApproved: false,
    });
  });
});
