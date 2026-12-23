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
import { Rows } from "./layout/rows";
import { Sparkline } from "./sparkline";

const WORDS = [820, 1240, 980, 1610, 1430, 0, 1890];
const LABELS = WORDS.map((words, index) => `Dec ${index + 1}: ${words} words`);

const meta = {
  title: "UI/Sparkline",
  component: Sparkline,
  decorators: [
    (Story) => (
      <Box maxWidth="form" padding="3u">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof Sparkline>;

export default meta;
type Story = StoryObj;

/** With labels, a keyboard or a pointer can move through the points. */
export const Labelled: Story = {
  render: () => (
    <Rows spacing="3u">
      <Sparkline values={WORDS} label="Words translated" pointLabels={LABELS} size="large" />
      <Sparkline
        values={WORDS}
        label="Words translated each day"
        pointLabels={LABELS}
        shape="bars"
        tone="positive"
      />
    </Rows>
  ),
};

export const Decorative: Story = {
  render: () => (
    <Rows spacing="3u">
      <Sparkline values={WORDS} tone="neutral" size="small" />
      <Sparkline values={[96, 97, 97, 95, 98]} baseline="fit" tone="critical" />
    </Rows>
  ),
};
