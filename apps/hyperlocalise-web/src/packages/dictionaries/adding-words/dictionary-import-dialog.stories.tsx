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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { DictionaryImportDialog } from "./dictionary-import-dialog";

const meta = {
  title: "Packages/Dictionaries/Adding words/Import dialog",
  component: DictionaryImportDialog,
  args: {
    open: true,
    onOpenChange: fn(),
    locale: "en-US",
    existingLocales: ["en-US"],
    run: () => async () => {
      throw new Error("The server is busy.");
    },
    onDone: fn(),
    onPartlySaved: fn(),
  },
} satisfies Meta<typeof DictionaryImportDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

async function chooseFile(name: string, content: string) {
  const dialog = await screen.findByRole("dialog");
  const input = dialog.querySelector<HTMLInputElement>('input[type="file"]')!;
  await userEvent.upload(input, new File([content], name), {
    applyAccept: false,
    pointerEventsCheck: 0,
  });
  return within(dialog);
}

/** Before a file is chosen, it already says which locale the words go to. */
export const NoFile: Story = {};

/** A file with a locale column shows how many words go to each locale, and which are new. */
export const LocalesInFile: Story = {
  play: async () => {
    const rows = ["en-US", "en-US", "fr-FR", "ja-JP", "zh-Hant-TW", "pt-BR", "ar"].map(
      (locale, index) => `${locale},Product name ${index}`,
    );
    const dialog = await chooseFile(
      "hyperlocalise-brand-and-product-names-2026-Q4-final-v12.csv",
      ["locale,word", ...rows].join("\n"),
    );
    const list = await dialog.findByRole("list", { name: "Words per language" });
    await expect(within(list).getAllByRole("listitem")).toHaveLength(6);
    await expect(within(list).getAllByText("New")).toHaveLength(5);
    await userEvent.click(dialog.getByRole("combobox", { name: "Import into" }));
    await userEvent.click(await screen.findByRole("option", { name: /en-US only/ }));
    await waitFor(() => expect(list).not.toBeInTheDocument());
  },
};

/** A failed import is explained in the dialog. The file and the choice stay for another try. */
export const ImportFailed: Story = {
  play: async () => {
    const dialog = await chooseFile("brand-terms.csv", "locale,word\nen-US,Iris\nfr-FR,Paiement\n");
    await userEvent.click(await dialog.findByRole("button", { name: "Import words" }));
    await waitFor(() => expect(dialog.getByText("Couldn't import those words")).toBeVisible());
    await expect(dialog.getByText("brand-terms.csv")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Import words" })).toBeEnabled();
  },
};

/** A file that can't be imported is explained next to the button that replaces it. */
export const UnsupportedFile: Story = {
  play: async () => {
    const dialog = await chooseFile("words.pdf", "%PDF");
    await expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Choose a .txt, .csv or .dic file.",
    );
  },
};
