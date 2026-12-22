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
import { Skeleton } from "./skeleton";

const meta = {
  title: "UI/Skeleton",
  component: Skeleton,
} satisfies Meta<typeof Skeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => (
    <div
      role="status"
      className="flex max-w-md flex-col gap-3 p-6"
      aria-label="Loading translation summary"
    >
      <Skeleton className="h-5 w-48" />
      <Skeleton className="h-24 w-full" />
      <div className="flex gap-2">
        <Skeleton className="size-10 rounded-full" />
        <Skeleton className="h-10 flex-1" />
      </div>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Loading translation summary")).toBeInTheDocument();
  },
};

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
