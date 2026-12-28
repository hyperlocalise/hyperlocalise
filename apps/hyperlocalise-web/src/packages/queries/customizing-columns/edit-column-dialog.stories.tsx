"use client";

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
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { EditColumnDialog } from "./edit-column-dialog";

const meta = {
  title: "Packages/Queries/Customizing columns/Edit Column Dialog",
  component: EditColumnDialog,
  args: {
    open: true,
    onOpenChange: fn(),
    custom: true,
    column: {
      id: "column_1",
      key: "sprint",
      label: "Sprint",
      layer: "enrichment",
      type: "select",
      config: {
        options: [
          { id: "backlog", label: "Backlog" },
          { id: "sprint_24", label: "Sprint 24" },
        ],
      },
      sortOrder: 0,
      hidden: false,
      icon: "calendar",
    },
    onSave: fn(async () => {}),
  },
} satisfies Meta<typeof EditColumnDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args }) => {
    const name = await screen.findByRole("textbox", { name: "Column name" });
    await userEvent.clear(name);
    await userEvent.type(name, "Cycle");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(args.onSave).toHaveBeenCalledWith(expect.objectContaining({ label: "Cycle" })),
    );
  },
};

/** Every project has this column, so only its name can change. */
export const BuiltIn: Story = { args: { custom: false } };

export const NotSaved: Story = {
  args: {
    onSave: fn(async () => {
      throw new Error("Only project managers can change columns.");
    }),
  },
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(screen.getByText("Only project managers can change columns.")).toBeVisible(),
    );
  },
};
