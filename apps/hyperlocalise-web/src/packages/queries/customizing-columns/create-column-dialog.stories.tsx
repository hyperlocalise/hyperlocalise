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

import { CreateColumnDialog } from "./create-column-dialog";

const meta = {
  title: "Packages/Queries/Customizing columns/Create Column Dialog",
  component: CreateColumnDialog,
  args: {
    open: true,
    onOpenChange: () => undefined,
    onCreate: fn(async () => {}),
  },
} satisfies Meta<typeof CreateColumnDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const NameMissing: Story = {
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: "Add column" }));
    await waitFor(() => expect(screen.getByText("Give the column a name.")).toBeVisible());
  },
};

async function chooseSelect() {
  await userEvent.type(await screen.findByRole("textbox", { name: "Column name" }), "Sprint");
  await userEvent.click(screen.getByRole("combobox", { name: "Type" }));
  await userEvent.click(await screen.findByRole("option", { name: /^Select/ }));
}

export const ChoicesMissing: Story = {
  play: async () => {
    await chooseSelect();
    await userEvent.click(screen.getByRole("button", { name: "Add column" }));
    await waitFor(() => expect(screen.getByText("Add at least one choice.")).toBeVisible());
  },
};

export const Failed: Story = {
  args: {
    onCreate: fn(async () => {
      throw new Error("Only project managers can add columns.");
    }),
  },
  play: async () => {
    await chooseSelect();
    await userEvent.type(
      screen.getByRole("textbox", { name: "Choices" }),
      "Backlog, Sprint 24, Blocked",
    );
    await userEvent.click(screen.getByRole("button", { name: "Add column" }));
    await waitFor(() => expect(screen.getByText("Couldn't add the column")).toBeVisible());
  },
};

export const Added: Story = {
  play: async ({ args }) => {
    await userEvent.type(await screen.findByRole("textbox", { name: "Column name" }), "Sprint");
    await userEvent.click(screen.getByRole("button", { name: "Add column" }));
    await waitFor(() =>
      expect(args.onCreate).toHaveBeenCalledWith({
        label: "Sprint",
        type: "text",
        icon: null,
        config: {},
      }),
    );
  },
};
