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
import { MatchScore } from "./match-score";

const meta = {
  title: "UI/Match Score",
  component: MatchScore,
  tags: ["autodocs"],
  args: { percent: 92 },
} satisfies Meta<typeof MatchScore>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Green for 100% and context matches, amber from 85%, grey below. A low match is not a mistake. */
export const Scores: Story = {
  render: () => (
    <Row spacing="1u" constrainChildren={false}>
      {[101, 100, 99.6, 92, 85, 84, 62].map((percent) => (
        <MatchScore key={percent} percent={percent} />
      ))}
    </Row>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("99%")).toBeVisible();
  },
};

/** `xs` fits a line of small text, such as a row of the content editor. */
export const Small: Story = { args: { size: "xs" } };
