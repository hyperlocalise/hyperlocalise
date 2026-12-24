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
import { Rows } from "./layout/rows";
import { StatusDot, type StatusDotTone } from "./status-dot";
import { Text } from "./typography";

const meta = {
  title: "UI/StatusDot",
  component: StatusDot,
  tags: ["autodocs"],
  args: { tone: "success", appearance: "fill", size: "medium", align: "center" },
} satisfies Meta<typeof StatusDot>;

export default meta;
type Story = StoryObj<typeof meta>;

const STATES: { tone: StatusDotTone; name: string }[] = [
  { tone: "success", name: "Reviewed" },
  { tone: "warning", name: "Needs review" },
  { tone: "destructive", name: "Failed" },
  { tone: "primary", name: "Admitted" },
  { tone: "info", name: "In progress" },
  { tone: "neutral", name: "Archived" },
];

/** Beside the name of the state. */
export const Default: Story = {
  render: (args) => (
    <Row spacing="1u" alignY="center">
      <StatusDot {...args} />
      <Text size="small">Reviewed</Text>
    </Row>
  ),
};

/** The tone says how good or bad a state is. */
export const Tones: Story = {
  render: () => (
    <Rows spacing="1u">
      {STATES.map(({ tone, name }) => (
        <Row key={tone} spacing="1u" alignY="center">
          <StatusDot tone={tone} />
          <Text size="small">{name}</Text>
        </Row>
      ))}
    </Rows>
  ),
};

/** `ring` is for something not started or not saved, and `small` for dense rows. */
export const Ring: Story = {
  render: () => (
    <Rows spacing="1u">
      <Row spacing="1u" alignY="center">
        <StatusDot appearance="ring" />
        <Text size="small">Not started</Text>
      </Row>
      <Row spacing="1u" alignY="center">
        <StatusDot appearance="ring" size="small" tone="warning" />
        <Text size="small">Not saved</Text>
      </Row>
    </Rows>
  ),
};

/** Without text beside it, the dot needs a label. */
export const Labelled: Story = {
  args: { tone: "category-3", label: "Unsaved changes" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("img", { name: "Unsaved changes" })).toBeInTheDocument();
  },
};
