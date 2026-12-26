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

import { Row } from "./layout/row";
import { Spinner } from "./spinner";
import { Text } from "./typography";

const meta = {
  title: "UI/Spinner",
  component: Spinner,
  tags: ["autodocs"],
  args: { size: "md", tone: "inherit" },
  argTypes: { alt: { table: { disable: true } }, placement: { control: false } },
} satisfies Meta<typeof Spinner>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Screen readers hear "Loading". Pass `aria-label` to say what is loading. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveAccessibleName("Loading");
  },
};

/** From 12px to 20px. Match the text or the icons around it. */
export const Sizes: Story = {
  render: () => (
    <Row spacing="2u" alignY="center">
      {(["xs", "sm", "md", "lg"] as const).map((size) => (
        <Spinner key={size} size={size} />
      ))}
    </Row>
  ),
};

/** It takes the color of the text beside it. `subtle` is for a spinner on its own. */
export const Tones: Story = {
  render: () => (
    <Row spacing="2u" alignY="center">
      <Text tagName="span" size="small" tone="critical">
        <Spinner size="sm" />
      </Text>
      <Spinner tone="subtle" />
    </Row>
  ),
};
