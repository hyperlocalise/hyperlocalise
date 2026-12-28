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

import { Rows } from "./layout/rows";
import { ExactTime, RelativeTime } from "./relative-time";

const NOW = Date.parse("2026-06-10T12:00:00Z");
const MOMENTS = [
  "2026-06-10T11:59:30Z",
  "2026-06-10T11:48:00Z",
  "2026-06-10T04:00:00Z",
  "2026-06-09T09:20:00Z",
  "2026-06-07T12:00:00Z",
  "2026-05-20T12:00:00Z",
  "2025-11-02T12:00:00Z",
];

const meta = {
  title: "UI/RelativeTime",
  component: RelativeTime,
  subcomponents: { ExactTime },
  tags: ["autodocs"],
  args: {
    value: MOMENTS[2],
    now: NOW,
    format: "long",
    inSentence: false,
    showTooltip: true,
  },
  argTypes: { value: { control: "text" }, now: { control: false } },
} satisfies Meta<typeof RelativeTime>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Hover the time to see its full date. */
export const Default: Story = {};

/** Minutes and hours today, yesterday with its time, then the day. The year shows only when it is another. */
export const Long: Story = {
  render: () => (
    <Rows spacing="1u">
      {MOMENTS.map((value) => (
        <span key={value}>
          <RelativeTime value={value} now={NOW} />
        </span>
      ))}
    </Rows>
  ),
};

/** `format="compact"` for narrow rows, such as the Inbox. After a week it is the day. */
export const Compact: Story = {
  render: () => (
    <Rows spacing="1u">
      {MOMENTS.map((value) => (
        <span key={value}>
          <RelativeTime value={value} format="compact" now={NOW} />
        </span>
      ))}
    </Rows>
  ),
};

/** `inSentence` after other words. */
export const InSentence: Story = {
  render: () => (
    <span>
      Synced <RelativeTime value={MOMENTS[3]} inSentence now={NOW} />
    </span>
  ),
};

/** `ExactTime` for a record that people look up later. `seconds` is for the steps of a run. */
export const Exact: Story = {
  render: () => (
    <Rows spacing="1u">
      <ExactTime value={MOMENTS[2]} />
      <ExactTime value={MOMENTS[2]} show="time" seconds />
    </Rows>
  ),
};

/** `fallback` shows where there is no time. */
export const NoTime: Story = { args: { value: null } };
