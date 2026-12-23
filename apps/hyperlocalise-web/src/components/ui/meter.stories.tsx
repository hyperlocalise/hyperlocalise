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

import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import { Meter, MeterSwatch } from "./meter";
import { Text } from "./typography";

const meta = {
  title: "UI/Meter",
  component: Meter,
  args: { label: "AI credit used", value: 62 },
} satisfies Meta<typeof Meter>;
export default meta;

type Story = StoryObj<typeof meta>;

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

export const Sizes: Story = {
  render: () => (
    <Rows spacing="1.5u">
      <Meter label="Small" value={62} size="small" />
      <Meter label="Medium" value={62} size="medium" />
      <Meter label="Large" value={62} size="large" />
    </Rows>
  ),
};
