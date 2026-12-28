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
import { useState } from "react";
import { expect, fn, screen, userEvent, within } from "storybook/test";

import { AutomationSourceFilesDialog } from "./automation-source-files-dialog";

const files = [
  "locales/en/checkout.json",
  "locales/en/emails/order-confirmation.html",
  "docs/getting-started.md",
  "ios/App/Resources/en.lproj/Localizable.strings",
  "packages/checkout/src/features/payment-methods/locales/en-US/payment-method-picker.json",
];

const meta = {
  title: "App/Automations/Source Files Dialog",
  component: AutomationSourceFilesDialog,
  args: {
    open: true,
    onOpenChange: fn(),
    search: "",
    onSearchChange: fn(),
    files,
    isLoading: false,
    selected: [],
    onSelectedChange: fn(),
    onRun: fn(),
  },
  render: function Dialog(args) {
    const [selected, setSelected] = useState(args.selected);
    const [search, setSearch] = useState(args.search);
    return (
      <AutomationSourceFilesDialog
        {...args}
        search={search}
        onSearchChange={setSearch}
        files={args.files.filter((path) => path.includes(search))}
        selected={selected}
        onSelectedChange={setSelected}
      />
    );
  },
} satisfies Meta<typeof AutomationSourceFilesDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A chosen file stays in the list when a search leaves it out. */
export const Default: Story = {
  play: async ({ args }) => {
    const dialog = await screen.findByRole("dialog", { name: "Select source files" });
    await userEvent.click(await within(dialog).findByRole("checkbox", { name: /checkout\.json/ }));
    await userEvent.type(within(dialog).getByRole("searchbox"), "docs{Enter}");
    await expect(args.onRun).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole("checkbox", { name: /getting-started/ }));
    await expect(within(dialog).getAllByRole("checkbox", { checked: true })).toHaveLength(2);
    await userEvent.click(within(dialog).getByRole("button", { name: "Run 2 files" }));
    await expect(args.onRun).toHaveBeenCalled();
  },
};

export const SomeChosen: Story = { args: { selected: files.slice(0, 2), onLoadMore: fn() } };

export const Loading: Story = { args: { files: [], isLoading: true } };

export const NotLoaded: Story = { args: { files: [], onRetry: fn() } };

export const NoFiles: Story = { args: { files: [] } };
