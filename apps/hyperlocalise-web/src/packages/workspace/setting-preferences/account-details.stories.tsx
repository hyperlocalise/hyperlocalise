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

import { AccountDetails } from "./account-details";

const meta = {
  title: "Packages/Workspace/Setting preferences/Account details",
  component: AccountDetails,
  args: {
    email: "ines.vasconcelos@example.com",
    firstName: "Inês",
    lastName: "Vasconcelos",
    onSave: fn(async (name: { firstName: string; lastName: string }) => name),
  },
} satisfies Meta<typeof AccountDetails>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Edit First name" }));
    const field = canvas.getByRole("textbox", { name: "First name" });
    await userEvent.clear(field);
    await userEvent.type(field, "Noor{Enter}");
    await expect(args.onSave).toHaveBeenCalledWith({ firstName: "Noor", lastName: "Vasconcelos" });
    await expect(await canvas.findByText("Noor")).toBeInTheDocument();
  },
};

export const SaveFailed: Story = {
  args: { onSave: fn(() => Promise.reject(new Error("The name is managed by your company."))) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Edit Last name" }));
    await userEvent.type(canvas.getByRole("textbox", { name: "Last name" }), " Silva{Enter}");
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "The name is managed by your company.",
    );
  },
};
