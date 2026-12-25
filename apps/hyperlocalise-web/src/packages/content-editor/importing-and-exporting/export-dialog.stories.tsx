/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent } from "storybook/test";

import { ContentEditorExportDialog } from "./export-dialog";

const meta = {
  title: "CAT/Export Dialog",
  component: ContentEditorExportDialog,
  args: {
    open: true,
    onOpenChange: fn(),
    filterLabel: "Untranslated",
    format: "xliff",
    onFormatChange: fn(),
    onDownload: fn(),
  },
} satisfies Meta<typeof ContentEditorExportDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Download" }));
    await expect(args.onDownload).toHaveBeenCalledWith("xliff");
  },
};

export const Downloading: Story = { args: { isDownloading: true } };
