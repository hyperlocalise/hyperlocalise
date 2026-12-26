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

import { Label } from "./label";
import { Row } from "./layout/row";
import { Switch } from "./switch";

const meta = {
  title: "UI/Switch",
  component: Switch,
  tags: ["autodocs"],
  args: { size: "default", disabled: false },
  argTypes: {
    size: { control: "inline-radio", options: ["sm", "default"] },
    checked: { control: "boolean" },
  },
} satisfies Meta<typeof Switch>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Name it for what it turns on, not for what a press does, so the name stays true in both states. */
export const Default: Story = {
  render: (args) => (
    <Label>
      <Switch {...args} />
      Automated pull requests
    </Label>
  ),
  play: async ({ canvas, userEvent }) => {
    const toggle = canvas.getByRole("switch", { name: "Automated pull requests" });
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute("aria-checked", "true");
  },
};

/** `sm` is for toolbars and dense rows. */
export const Sizes: Story = {
  render: () => (
    <Row spacing="3u" alignY="center">
      <Switch aria-label="Default" defaultChecked />
      <Switch aria-label="Small" size="sm" defaultChecked />
    </Row>
  ),
};

/** Can't be changed. Say why beside it, because a disabled switch can't explain itself. */
export const Disabled: Story = {
  render: () => (
    <Row spacing="3u" alignY="center">
      <Switch aria-label="Off and locked" disabled />
      <Switch aria-label="On and locked" disabled defaultChecked />
    </Row>
  ),
};
