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
import { expect, fn } from "storybook/test";

import { LivePreviewSettings } from "./live-preview-settings";

const meta = {
  title: "Packages/Projects/Setting editor behavior/Live website previews",
  component: LivePreviewSettings,
  args: {
    sites: ["https://staging.example.com/{locale}", "http://localhost:3000"],
    loadFailed: false,
    canManage: true,
    onRetry: fn(),
    onSave: fn(async () => {}),
  },
} satisfies Meta<typeof LivePreviewSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Empty: Story = { args: { sites: [] } };

export const Saved: Story = {
  args: { sites: [] },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(
      canvas.getByRole("textbox", { name: "Staging websites" }),
      "https://staging.example.com",
    );
    await userEvent.click(canvas.getByRole("button", { name: /^Save/ }));
    await expect(args.onSave).toHaveBeenCalledWith(["https://staging.example.com"]);
    await expect(await canvas.findByText("Saved")).toBeInTheDocument();
  },
};

/** Nothing is red while people type. Save says what is wrong in each line. */
export const InvalidAddress: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(
      canvas.getByRole("textbox", { name: "Staging websites" }),
      "\nstaging.example.com",
    );
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: /^Save/ }));
    await expect(canvas.getByRole("alert")).toHaveTextContent("Line 3");
    await expect(args.onSave).not.toHaveBeenCalled();
  },
};

export const ReadOnly: Story = { args: { canManage: false } };

export const Loading: Story = { args: { sites: undefined } };

export const LoadFailed: Story = { args: { sites: undefined, loadFailed: true } };
