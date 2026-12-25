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
import { useState } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import type { ProjectIcon } from "./project-icon";
import { ProjectIconPicker } from "./project-icon-picker";

const meta = {
  title: "Packages/Projects/Choosing project icons/Project Icon Picker",
  component: ProjectIconPicker,
  tags: ["autodocs"],
  argTypes: { value: { control: false } },
  args: {
    value: { type: "icon", name: "rocket", color: "mint" },
    isCustom: true,
    onChange: fn(),
    onReset: fn(),
  },
  render: function Picker(args) {
    const [value, setValue] = useState<ProjectIcon>(args.value);
    return (
      <ProjectIconPicker
        {...args}
        value={value}
        onChange={(icon) => {
          setValue(icon);
          args.onChange(icon);
        }}
      />
    );
  },
} satisfies Meta<typeof ProjectIconPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

async function openPicker(canvas: { getByRole: typeof screen.getByRole }) {
  await userEvent.click(canvas.getByRole("button", { name: "Change project icon" }));
  await waitFor(() => expect(screen.getByRole("searchbox")).toBeVisible());
}

/** Click the icon to pick another one. */
export const Default: Story = {};

/** For people who may not edit the project. */
export const Disabled: Story = { args: { disabled: true } };

export const PickIcon: Story = {
  tags: ["!autodocs"],
  play: async ({ args, canvas }) => {
    await openPicker(canvas);
    await userEvent.click(screen.getByRole("button", { name: "globe" }));
    await expect(args.onChange).toHaveBeenLastCalledWith({
      type: "icon",
      name: "globe",
      color: "mint",
    });
  },
};

export const PickEmoji: Story = {
  tags: ["!autodocs"],
  play: async ({ args, canvas }) => {
    await openPicker(canvas);
    await userEvent.click(screen.getByRole("tab", { name: "Emojis" }));
    await userEvent.type(screen.getByRole("searchbox"), "sushi");
    await userEvent.click(await screen.findByRole("button", { name: "sushi" }));
    await expect(args.onChange).toHaveBeenLastCalledWith({
      type: "emoji",
      emoji: "🍣",
      color: "mint",
    });
  },
};

export const NothingFound: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas }) => {
    await openPicker(canvas);
    await userEvent.type(screen.getByRole("searchbox"), "zzz");
    await waitFor(() => expect(screen.getByText("Nothing matches “zzz”")).toBeVisible());
  },
};

/** The automatic icon has nothing to reset. */
export const AutomaticIcon: Story = {
  tags: ["!autodocs"],
  args: { isCustom: false },
  play: async ({ canvas }) => {
    await openPicker(canvas);
    await expect(screen.queryByRole("button", { name: "Reset to default" })).toBeNull();
  },
};
