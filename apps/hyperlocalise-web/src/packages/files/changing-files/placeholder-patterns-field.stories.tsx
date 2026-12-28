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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent } from "storybook/test";

import { PlaceholderPatternsField } from "./placeholder-patterns-field";

const meta = {
  title: "Packages/Files/Changing files/Placeholder Patterns Field",
  component: PlaceholderPatternsField,
  parameters: { layout: "padded" },
  args: {
    label: "Custom placeholder patterns",
    hint: "One pattern on each line.",
    text: "\\[\\[\\w+\\]\\]",
  },
  render: function Example({ text: savedText, ...args }) {
    const [text, setText] = useState(savedText);
    return <PlaceholderPatternsField {...args} text={text} onTextChange={setText} />;
  },
} satisfies Meta<typeof PlaceholderPatternsField>;

export default meta;
type Story = StoryObj<typeof meta>;

export const TryPatterns: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByLabelText("Test your patterns"));
    await userEvent.paste("Hi [[name]], see [[link]]");
    await expect(canvas.getByText("2 placeholders: [[name]], [[link]]")).toBeVisible();
  },
};
export const ReadOnly: Story = { args: { readOnly: true } };
export const WrongPattern: Story = {
  args: { text: ":\\w+\n(?<=x)y" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent(/^Line 2 uses lookaround/);
  },
};
