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
import { expect, fn, waitFor } from "storybook/test";

import { useTextSetting } from "@/components/settings/use-text-setting";

import { AccountDetails } from "./account-details";

function AccountDetailsDemo({ onSave }: { onSave: (value: string) => Promise<unknown> }) {
  const failed = "Couldn't save your name.";
  return (
    <AccountDetails
      email="ines.vasconcelos@example.com"
      firstName={useTextSetting({
        saved: "Inês",
        check: (value) => (value ? null : "Enter a first name."),
        onSave,
        failed,
      })}
      lastName={useTextSetting({ saved: "Vasconcelos", onSave, failed })}
    />
  );
}

const meta = {
  title: "Packages/Workspace/Setting preferences/Account details",
  component: AccountDetailsDemo,
  args: { onSave: fn(async () => undefined) },
} satisfies Meta<typeof AccountDetailsDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const field = canvas.getByRole("textbox", { name: "First name" });
    await userEvent.clear(field);
    await userEvent.type(field, "Noor{Enter}");
    await waitFor(() => expect(canvas.getByText("Saved")).toBeVisible());
    await expect(args.onSave).toHaveBeenCalledWith("Noor");
  },
};

/** What was typed stays, also when it is nothing. */
export const Empty: Story = {
  play: async ({ canvas, userEvent }) => {
    const field = canvas.getByRole("textbox", { name: "First name" });
    await userEvent.clear(field);
    await userEvent.keyboard("{Enter}");
    await expect(canvas.getByRole("alert")).toHaveTextContent("Enter a first name.");
    await expect(field).toHaveValue("");
  },
};

export const SaveFailed: Story = {
  args: { onSave: fn(() => Promise.reject(new Error("The name is managed by your company."))) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: "Last name" }), " Silva{Enter}");
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "The name is managed by your company.",
    );
  },
};
