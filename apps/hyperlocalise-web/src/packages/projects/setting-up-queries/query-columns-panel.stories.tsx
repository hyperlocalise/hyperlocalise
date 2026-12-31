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
import { expect, fn, screen, within } from "storybook/test";

import type { IssueSheetColumn } from "@/packages/queries/answering-queries/issue-sheet-column-types";

import { QueryColumnsPanel } from "./query-columns-panel";

function column(input: Pick<IssueSheetColumn, "id" | "key" | "label"> & Partial<IssueSheetColumn>) {
  return {
    layer: "custom",
    type: "text",
    config: {},
    sortOrder: 0,
    hidden: false,
    icon: null,
    ...input,
  } satisfies IssueSheetColumn;
}

const meta = {
  title: "Packages/Projects/Setting up queries/Query columns",
  component: QueryColumnsPanel,
  args: {
    columns: [
      column({ id: "col_priority", key: "priority", label: "Priority", type: "select" }),
      column({ id: "col_area", key: "product_area", label: "Product area" }),
      column({ id: "col_contact", key: "contact", label: "Contact", type: "user" }),
      column({ id: "col_ticket", key: "ticket", label: "Client ticket", hidden: true }),
    ],
    isLoading: false,
    isError: false,
    renderCreateDialog: () => null,
    onRetry: fn(),
    onReload: fn(async () => {}),
    onChangeColumn: fn(async () => {}),
    onReorderColumns: fn(async () => {}),
    onDeleteColumn: fn(async () => {}),
  },
} satisfies Meta<typeof QueryColumnsPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const row = canvas.getByText("Contact").closest("li")!;
    await userEvent.click(within(row).getByRole("button", { name: "Move Contact up" }));
    await expect(args.onReorderColumns).toHaveBeenCalledWith([
      "col_priority",
      "col_contact",
      "col_area",
      "col_ticket",
    ]);
    await expect(await within(row).findByText("Moved")).toBeInTheDocument();
  },
};

export const DeleteFailed: Story = {
  args: { onDeleteColumn: fn(() => Promise.reject(new Error("Two views still use it."))) },
  play: async ({ canvas, userEvent }) => {
    const row = canvas.getByText("Contact").closest("li")!;
    await userEvent.click(within(row).getByRole("button", { name: /^Delete/ }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await userEvent.click(dialog.getByRole("button", { name: /^Delete/ }));
    await expect(await dialog.findByText("Two views still use it.")).toBeInTheDocument();
  },
};

export const LoadFailed: Story = { args: { columns: undefined, isError: true } };
