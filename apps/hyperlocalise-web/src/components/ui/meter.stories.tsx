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

import { Box } from "./layout/box";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import { Meter, MeterSwatch } from "./meter";
import { Text } from "./typography";

const meta = {
  title: "UI/Meter",
  component: Meter,
  subcomponents: { MeterSwatch },
  tags: ["autodocs"],
  args: { label: "AI credit used", value: 62, max: 100, tone: "primary", size: "medium" },
  argTypes: { value: { control: "number" }, segments: { control: false } },
  decorators: [
    (Story) => (
      <Box maxWidth="form">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof Meter>;
export default meta;

type Story = StoryObj<typeof Meter>;

/** `label` is for screen readers, so write the number beside the meter too. */
export const Default: Story = {};

/** Parts of one whole, with a legend. What is left over stays empty. */
export const Segments: Story = {
  render: () => (
    <Rows spacing="1u">
      <Meter
        label="French: 48% approved, 27% waiting for review"
        segments={[
          { value: 48, tone: "positive" },
          { value: 27, tone: "primary" },
        ]}
      />
      <Row spacing="2u" alignY="center" width="auto">
        <Text tagName="span" size="xsmall" tone="subtle">
          <MeterSwatch tone="positive" /> 48% approved
        </Text>
        <Text tagName="span" size="xsmall" tone="subtle">
          <MeterSwatch tone="primary" /> 27% waiting for review
        </Text>
      </Row>
    </Rows>
  ),
};

/** The bar keeps a gap until everything is done, and shows a start as soon as something is. */
export const AlmostDoneAndJustStarted: Story = {
  render: () => (
    <Rows spacing="1.5u">
      <Meter label="2,499 of 2,500 words" value={2499} max={2500} />
      <Meter label="2,500 of 2,500 words" value={2500} max={2500} />
      <Meter label="1 of 2,500 words" value={1} max={2500} />
    </Rows>
  ),
};

/** Pick the tone from the value, so that colour warns before the limit. */
export const Tones: Story = {
  render: () => (
    <Rows spacing="1.5u">
      <Meter label="Primary" value={40} tone="primary" />
      <Meter label="Positive" value={60} tone="positive" />
      <Meter label="Warning" value={90} tone="warning" />
      <Meter label="Critical" value={100} tone="critical" />
      <Meter label="Neutral" value={30} tone="neutral" />
    </Rows>
  ),
};

/** How thick the bar is. */
export const Sizes: Story = {
  render: () => (
    <Rows spacing="1.5u">
      <Meter label="Small" value={62} size="small" />
      <Meter label="Medium" value={62} size="medium" />
      <Meter label="Large" value={62} size="large" />
    </Rows>
  ),
};
