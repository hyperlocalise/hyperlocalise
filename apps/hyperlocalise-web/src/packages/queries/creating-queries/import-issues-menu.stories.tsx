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
import { expect, fn, screen } from "storybook/test";

import { ImportIssuesMenu } from "./import-issues-menu";

const meta = {
  title: "Packages/Queries/Creating queries/Import Issues Menu",
  component: ImportIssuesMenu,
  tags: ["autodocs"],
  args: { onSelectFormat: fn() },
} satisfies Meta<typeof ImportIssuesMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Import" }));
    await userEvent.click((await screen.findAllByRole("menuitem"))[0]!);
    await expect(args.onSelectFormat).toHaveBeenCalledWith("csv");
  },
};
