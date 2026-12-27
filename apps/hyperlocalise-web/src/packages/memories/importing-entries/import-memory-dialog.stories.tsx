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

import { ImportMemoryDialog } from "./import-memory-dialog";

const meta = {
  title: "Packages/Memories/Importing entries/Dialog",
  component: ImportMemoryDialog,
  args: { open: true, onImport: fn(async () => undefined), onClose: fn() },
} satisfies Meta<typeof ImportMemoryDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

async function chooseFile() {
  const dialog = await screen.findByRole("dialog");
  const file = new File(["<tmx />"], "marketing.tmx", { type: "application/xml" });
  // The input is hidden behind the drop area, so it takes no clicks itself.
  await userEvent.upload(dialog.querySelector<HTMLInputElement>('input[type="file"]')!, file, {
    pointerEventsCheck: 0,
  });
  return within(dialog);
}

export const Default: Story = {
  play: async ({ args }) => {
    await chooseFile();
    await waitFor(() => expect(args.onClose).toHaveBeenCalled());
  },
};

export const Uploading: Story = {
  args: {
    onImport: fn(() => new Promise(() => {})),
    progress: { state: "sending", sent: 0.62 },
  },
  play: async () => {
    const dialog = await chooseFile();
    await expect(await dialog.findByText(/· 62%$/)).toBeInTheDocument();
    await expect(dialog.queryByRole("button", { name: "Choose file" })).toBeNull();
  },
};

export const NotUploaded: Story = {
  args: {
    onImport: fn(async () => {
      throw new Error("The connection was lost.");
    }),
  },
  play: async () => {
    const dialog = await chooseFile();
    await expect(await dialog.findByRole("alert")).toHaveTextContent("The connection was lost.");
  },
};
