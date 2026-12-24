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

import { Box } from "./layout/box";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import { Progress, ProgressLabel, ProgressValue } from "./progress";
import { Text } from "./typography";

// Without this the table also lists every HTML attribute.
const OWN_PROPS = ["value", "size", "tone", "width", "max", "children"];

const meta = {
  title: "UI/Progress",
  component: Progress,
  subcomponents: { ProgressLabel, ProgressValue },
  tags: ["autodocs"],
  parameters: { controls: { include: OWN_PROPS }, docs: { controls: { include: OWN_PROPS } } },
  args: { value: 68, size: "medium", tone: "primary" },
  argTypes: { value: { control: "number" }, children: { control: false } },
  decorators: [
    (Story) => (
      <Box maxWidth="form">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof Progress>;

export default meta;
type Story = StoryObj<typeof meta>;

/** `ProgressLabel` names the task, and `ProgressValue` shows the percentage. */
export const Default: Story = {
  render: (args) => (
    <Progress {...args}>
      <ProgressLabel>Translation coverage</ProgressLabel>
      <ProgressValue />
    </Progress>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "68");
  },
};

/** `value={null}` while nobody knows how far the task is. */
export const Unknown: Story = {
  render: () => (
    <Progress value={null}>
      <ProgressLabel>Preparing files</ProgressLabel>
    </Progress>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("progressbar")).not.toHaveAttribute("aria-valuenow");
  },
};

/** `positive` for a finished task, `critical` for one that failed, `neutral` when an icon has the color. */
export const Tones: Story = {
  render: () => (
    <Rows spacing="2u">
      <Progress value={100} tone="positive">
        <ProgressLabel>German is done</ProgressLabel>
      </Progress>
      <Progress value={40} tone="critical">
        <ProgressLabel>French failed</ProgressLabel>
      </Progress>
      <Progress value={70} tone="neutral">
        <ProgressLabel>Japanese stopped</ProgressLabel>
      </Progress>
    </Rows>
  ),
};

/** How thick the bar is. */
export const Sizes: Story = {
  render: () => (
    <Rows spacing="2u">
      {(["medium", "large", "xlarge"] as const).map((size) => (
        <Progress key={size} value={68} size={size}>
          <ProgressLabel>{size}</ProgressLabel>
        </Progress>
      ))}
    </Rows>
  ),
};

/** `width="small"` is for a bar inside a row. */
export const InARow: Story = {
  render: () => (
    <Row spacing="1u" alignY="center">
      <Text size="small">Japanese</Text>
      <Progress value={68} size="medium" width="small" aria-label="Japanese" />
      <Text size="small" tone="subtle" numeric="tabular">
        34 of 50
      </Text>
    </Row>
  ),
};
