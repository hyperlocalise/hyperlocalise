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

import { VisuallyHidden } from "./visually-hidden";

const meta = {
  title: "UI/Visually hidden",
  component: VisuallyHidden,
  tags: ["autodocs"],
  args: { children: "Remove locale", tagName: "span" },
  argTypes: { children: { control: "text" } },
} satisfies Meta<typeof VisuallyHidden>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Names a button that shows only a symbol. */
export const Default: Story = {
  render: (args) => (
    <button type="button">
      <span aria-hidden="true">×</span>
      <VisuallyHidden {...args} />
    </button>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Remove locale" })).toBeInTheDocument();
    await expect(canvas.getByText("Remove locale")).toHaveStyle({ width: "1px" });
  },
};

/** `below` hides the text only in a narrow window, where a button keeps just its icon. */
export const OnlyInNarrowWindows: Story = {
  args: { below: "large", children: "History" },
};
