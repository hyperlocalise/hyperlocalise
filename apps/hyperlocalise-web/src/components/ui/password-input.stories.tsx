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
import { expect } from "storybook/test";

import { KeyIcon } from "@phosphor-icons/react";
import { PasswordInput } from "./password-input";

const meta = {
  title: "UI/Password Input",
  component: PasswordInput,
  args: { showLabel: "Show key", hideLabel: "Hide key" },
} satisfies Meta<typeof PasswordInput>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: (args) => (
    <div className="flex max-w-sm flex-col gap-4 p-6">
      {(["compact", "sm", "default", "lg"] as const).map((size) => (
        <PasswordInput
          {...args}
          key={size}
          size={size}
          aria-label={`API key, ${size}`}
          placeholder="Enter your API key"
        />
      ))}
      <PasswordInput {...args} aria-invalid aria-label="Expired key" defaultValue="expired-key" />
      <PasswordInput {...args} icon={<KeyIcon aria-hidden />} aria-label="Key with an icon" />
      <PasswordInput {...args} disabled aria-label="Locked key" defaultValue="locked-key" />
    </div>
  ),
  play: async ({ canvas, userEvent }) => {
    const key = canvas.getByLabelText("API key, compact");
    await userEvent.type(key, "sample");
    await expect(key).toHaveAttribute("type", "password");
    await userEvent.click(canvas.getAllByRole("button", { name: "Show key" })[0]!);
    await expect(key).toHaveAttribute("type", "text");
    await userEvent.click(canvas.getByRole("button", { name: "Hide key" }));
    await expect(key).toHaveAttribute("type", "password");
    await expect(key).toHaveValue("sample");
    await expect(canvas.getAllByRole("button", { name: "Show key" }).at(-1)).toBeDisabled();
  },
};
