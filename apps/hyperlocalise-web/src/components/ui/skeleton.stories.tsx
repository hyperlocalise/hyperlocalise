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
import { Skeleton } from "./skeleton";

const meta = {
  title: "UI/Skeleton",
  component: Skeleton,
  tags: ["autodocs"],
  args: { shape: "block", width: 48, height: 24 },
  argTypes: {
    width: { control: "number" },
    height: { control: "number" },
    maxWidth: { control: "text" },
    aspectRatio: { control: "text" },
  },
  decorators: [
    (Story) => (
      <Box maxWidth="form">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof Skeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A number is a step of 4px. */
export const Default: Story = {};

/**
 * Copy the shape of what is loading, so nothing moves when it arrives. Say what is loading once, on
 * the group.
 */
export const LoadingCard: Story = {
  render: () => (
    <Rows spacing="1.5u" role="status" aria-label="Loading translation summary">
      <Skeleton height={5} width={48} />
      <Skeleton height={24} width="full" />
      <Row spacing="1u">
        <Skeleton shape="round" size={10} fixed />
        <Skeleton height={10} grow />
      </Row>
    </Rows>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveAccessibleName("Loading translation summary");
  },
};

/** `round` for text and avatars, `control` for buttons and fields, `tile` for tags. */
export const SizesAndShapes: Story = {
  render: () => (
    <Rows spacing="2u" role="status" aria-label="Loading members">
      <Row spacing="1.5u" alignY="center">
        <Skeleton data-testid="avatar" shape="round" size={10} fixed />
        <Rows spacing="0.75u">
          <Skeleton data-testid="line" shape="round" width={32} height={3} />
          <Skeleton shape="round" width={20} height={2.5} />
        </Rows>
      </Row>
      <Skeleton shape="control" width="full" height={9} />
      <Skeleton shape="tile" width="1/2" height={5} />
      <Skeleton width="80%" height={24} />
    </Rows>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId("avatar")).toHaveStyle({ width: "40px", height: "40px" });
    await expect(canvas.getByTestId("line")).toHaveStyle({ width: "128px", height: "12px" });
  },
};

/** Placeholders that follow their container: capped, growing, end-aligned and in proportion. */
export const Responsive: Story = {
  render: () => (
    <Rows spacing="2u" role="status" aria-label="Loading jobs">
      <Row spacing="1.5u" alignY="center">
        <Skeleton data-testid="capped" width={256} maxWidth="1/2" height={4} />
        <Skeleton data-testid="end" align="end" width={16} height={4} />
        <Skeleton hideBelow="small" width={10} height={4} />
      </Row>
      <Row spacing="1.5u" alignY="center">
        <Skeleton shape="round" size={6} fixed />
        <Skeleton data-testid="grow" shape="tile" height={4} grow />
      </Row>
      <Skeleton data-testid="video" shape="control" width="full" maxWidth={80} aspectRatio="16/9" />
    </Rows>
  ),
  play: async ({ canvas }) => {
    const box = (id: string) => canvas.getByTestId(id).getBoundingClientRect();
    const row = canvas.getByTestId("capped").parentElement!.getBoundingClientRect();
    await expect(box("capped").width).toBeLessThanOrEqual(row.width / 2 + 1);
    await expect(box("grow").width).toBeGreaterThan(row.width / 2);
    await expect(box("video").width / box("video").height).toBeCloseTo(16 / 9, 1);
  },
};
