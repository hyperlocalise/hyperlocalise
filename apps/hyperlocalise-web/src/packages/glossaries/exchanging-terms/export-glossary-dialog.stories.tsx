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
import { expect, fn, screen, waitFor } from "storybook/test";

import { ExportGlossaryDialog } from "./export-glossary-dialog";

const meta = {
  title: "Packages/Glossaries/Exchanging terms/Export dialog",
  component: ExportGlossaryDialog,
  parameters: { layout: "fullscreen", pageText: { disable: true } },
  args: {
    open: true,
    onOpenChange: fn(),
    format: "tbx",
    onFormatChange: fn(),
    scope: "filtered",
    onScopeChange: fn(),
    canExportFiltered: true,
    filterCount: 2,
    pending: false,
    onExport: fn(),
  },
} satisfies Meta<typeof ExportGlossaryDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, userEvent }) => {
    const csv = await screen.findByRole("button", { name: "CSV" });
    await waitFor(() => expect(csv).toBeVisible());
    await userEvent.click(csv);
    await expect(args.onFormatChange).toHaveBeenCalledWith("csv");
  },
};

/** Without filters there is only everything to export. */
export const NothingFiltered: Story = {
  args: { scope: "complete", canExportFiltered: false, filterCount: 0 },
};
