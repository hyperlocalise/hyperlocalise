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
  title: "App/Dictionaries/Import dialog",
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
  await userEvent.upload(input, new File([content], name), { applyAccept: false });
  return within(dialog);
}

/** A failed import is a notification. The file and the locale choice stay for another try. */
export const ImportFailed: Story = {
  play: async () => {
    const dialog = await chooseFile("brand-terms.csv", "locale,word\nen-US,Iris\nfr-FR,Paiement\n");
    await userEvent.click(await dialog.findByRole("button", { name: "Import words" }));
    await waitFor(() => expect(screen.getByText("Could not import those words.")).toBeVisible());
    await waitFor(() => expect(dialog.getByText("brand-terms.csv")).toBeVisible());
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
