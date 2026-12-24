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
import { Rows } from "./layout/rows";
import { PasswordInput } from "./password-input";

const meta = {
  title: "UI/Password Input",
  component: PasswordInput,
  tags: ["autodocs"],
  args: {
    "aria-label": "API key",
    placeholder: "Enter your API key",
    showLabel: "Show key",
    hideLabel: "Hide key",
    disabled: false,
  },
  argTypes: {
    size: { control: "inline-radio", options: ["compact", "sm", "default", "lg"] },
    icon: { control: false },
  },
} satisfies Meta<typeof PasswordInput>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A secret, hidden until someone asks to see it. Name both states of the button after the secret. */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    const key = canvas.getByLabelText("API key");
    await userEvent.type(key, "sample");
    await expect(key).toHaveAttribute("type", "password");
    await userEvent.click(canvas.getByRole("button", { name: "Show key" }));
    await expect(key).toHaveAttribute("type", "text");
    await userEvent.click(canvas.getByRole("button", { name: "Hide key" }));
    await expect(key).toHaveAttribute("type", "password");
    await expect(key).toHaveValue("sample");
  },
};

/** Match the size of the controls beside it. */
export const Sizes: Story = {
  render: (args) => (
    <Rows spacing="2u">
      {(["compact", "sm", "default", "lg"] as const).map((size) => (
        <PasswordInput {...args} key={size} size={size} aria-label={`API key, ${size}`} />
      ))}
    </Rows>
  ),
};

/** Not valid, and disabled. A disabled secret can't be shown either. */
export const States: Story = {
  render: (args) => (
    <Rows spacing="2u">
      <PasswordInput {...args} aria-invalid aria-label="Expired key" defaultValue="expired-key" />
      <PasswordInput {...args} disabled aria-label="Locked key" defaultValue="locked-key" />
    </Rows>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("button", { name: "Show key" }).at(-1)).toBeDisabled();
  },
};

/** An icon before the text says what kind of secret it is. */
export const WithIcon: Story = {
  args: { icon: <KeyIcon aria-hidden /> },
};
