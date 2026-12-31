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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, screen, userEvent, waitFor } from "storybook/test";

import type { CatBilingualImportHandler } from "./bilingual-import";
import { ContentEditorImportDialog } from "./import-dialog";

const importMostRows: CatBilingualImportHandler = async () => ({
  matched: 142,
  imported: 131,
  unchanged: 4,
  skipped: 7,
  files: 1,
  tagMismatch: 2,
  tagMismatchKeys: ["checkout.terms.link", "checkout.cart.summary.free-shipping-threshold"],
  keptApproved: 4,
  qaMustFix: 1,
  qaMustFixKeys: ["checkout.pay"],
});

const meta = {
  title: "Content editor/Queue/Import bilingual file",
  component: ContentEditorImportDialog,
  args: {
    open: true,
    onOpenChange: () => undefined,
    locale: "fr-FR",
    onImport: importMostRows,
  },
} satisfies Meta<typeof ContentEditorImportDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

async function pickFile() {
  await waitFor(() => expect(screen.getByText("Import bilingual file")).toBeVisible());
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("file input missing");
  await userEvent.upload(input, new File(["key,source,target"], "checkout-review-fr-FR.xlsx"), {
    pointerEventsCheck: 0,
  });
}

export const Empty: Story = {
  play: async () => {
    await waitFor(() => expect(screen.getByRole("button", { name: "Import" })).toBeDisabled());
  },
};

export const FilePicked: Story = { play: pickFile };

/** The outline follows the bytes. The dialog stays until the server has read the file. */
export const Uploading: Story = {
  render: function ImportingFile(args) {
    const [isImporting, setIsImporting] = useState(false);
    return (
      <ContentEditorImportDialog
        {...args}
        isImporting={isImporting}
        onImport={(file, _status, _protections, onSent) => {
          setIsImporting(true);
          onSent?.(file.size / 2, file.size);
          return new Promise(() => undefined);
        }}
      />
    );
  },
  play: async () => {
    await pickFile();
    await userEvent.click(screen.getByRole("button", { name: "Import" }));
    await waitFor(() => expect(screen.getByText(/ of 17 B \u00b7 50%$/)).toBeVisible());
  },
};

/** It stays open and names the rows it did not save. */
export const SomeRowsNotSaved: Story = {
  play: async () => {
    await pickFile();
    await userEvent.click(screen.getByRole("button", { name: "Import" }));
    await waitFor(() => expect(screen.getByText(/checkout\.terms\.link/)).toBeVisible());
    await expect(screen.getByRole("button", { name: "Done" })).toBeVisible();
  },
};

export const Failed: Story = {
  args: {
    onImport: async () => {
      throw new Error("The file has no key column. Export the queue again and edit that file.");
    },
  },
  play: async () => {
    await pickFile();
    await userEvent.click(screen.getByRole("button", { name: "Import" }));
    await waitFor(() => expect(screen.getByText(/The file has no key column/)).toBeVisible());
  },
};
