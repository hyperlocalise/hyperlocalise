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

import { Calendar } from "./calendar";

// Fixed days, so the stories look the same on any date.
const day = (date: number) => new Date(2026, 10, date);

const month = { defaultMonth: day(1), today: day(12) };

const meta = {
  title: "UI/Calendar",
  component: Calendar,
  decorators: [
    (Story) => (
      <div className="p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Calendar>;

export default meta;
type Story = StoryObj;

export const Single: Story = {
  render: () => <Calendar {...month} mode="single" selected={day(18)} />,
};

export const Range: Story = {
  render: () => <Calendar {...month} mode="range" selected={{ from: day(9), to: day(20) }} />,
};

export const DisabledDays: Story = {
  render: () => (
    <Calendar
      {...month}
      mode="single"
      startMonth={day(1)}
      endMonth={day(1)}
      disabled={{ before: day(12) }}
    />
  ),
  play: async ({ canvasElement }) => {
    const disabledDays = canvasElement.querySelectorAll("td button:disabled");
    await expect(disabledDays).toHaveLength(11);
  },
};
