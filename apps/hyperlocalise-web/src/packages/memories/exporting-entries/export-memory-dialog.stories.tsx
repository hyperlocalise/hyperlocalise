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
import { expect, fn, screen, userEvent, within } from "storybook/test";

import { ExportMemoryDialog } from "./export-memory-dialog";
import { initialMemoryExportOptions } from "./memory-export";

const meta = {
  title: "Packages/Memories/Exporting entries/Memory",
  component: ExportMemoryDialog,
  args: {
    open: true,
    options: initialMemoryExportOptions(["en-US", "fr-FR"]),
    onOptionsChange: fn(),
    localeCoverage: ["en-US", "fr-FR"],
    estimate: 1234,
    onExport: fn(async () => undefined),
    onClose: fn(),
  },
  render: function Render(args) {
    const [options, setOptions] = useState(args.options);
    return <ExportMemoryDialog {...args} options={options} onOptionsChange={setOptions} />;
  },
} satisfies Meta<typeof ExportMemoryDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args }) => {
    const dialog = within(await screen.findByRole("dialog"));
    await expect(dialog.getByText("About 1,234 entries")).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Download" }));
    await expect(args.onExport).toHaveBeenCalledWith(args.options);
  },
};

/** An XLIFF file holds one pair of locales, so there is no choice for all of them. */
export const OnePair: Story = {
  args: { options: { ...initialMemoryExportOptions(["en-US", "fr-FR"]), format: "xliff" } },
  play: async () => {
    const dialog = within(await screen.findByRole("dialog"));
    await expect(dialog.getByRole("button", { name: /^Target language:/ })).toBeInTheDocument();
  },
};

export const NotCounted: Story = { args: { estimate: "failed" } };

export const NotExported: Story = {
  args: {
    onExport: fn(async () => {
      throw new Error("Another export of this memory is still running.");
    }),
  },
  play: async () => {
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Download" }));
    await expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Another export of this memory is still running.",
    );
  },
};
