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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";

import { HyperlabScheduleFields } from "./schedule-fields";

const meta = {
  title: "Packages/Hyperlab/Scheduling experiments/ScheduleFields",
  component: HyperlabScheduleFields,
  tags: ["autodocs"],
  args: {
    value: {
      timezone: "Europe/Paris",
      startDate: "2026-10-01",
      startTime: "09:00",
      startOccurrence: "earlier",
      endDate: "2026-12-15",
      endTime: "17:00",
      endOccurrence: "earlier",
    },
    onChange: fn(),
  },
  render: function Schedule(args) {
    const [value, setValue] = useState(args.value);
    return (
      <HyperlabScheduleFields
        {...args}
        value={value}
        onChange={(patch) => {
          setValue((current) => ({ ...current, ...patch }));
          args.onChange(patch);
        }}
      />
    );
  },
} satisfies Meta<typeof HyperlabScheduleFields>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Clocks go back over this time, so it happens twice. */
export const RepeatedTime: Story = {
  args: {
    value: {
      ...meta.args.value,
      timezone: "America/Los_Angeles",
      startDate: "2026-11-01",
      startTime: "01:30",
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("combobox")).toHaveLength(2);
  },
};

/** Clocks go forward over this time, so it never happens. */
export const MissingTime: Story = {
  args: {
    value: {
      ...meta.args.value,
      timezone: "America/Los_Angeles",
      startDate: "2026-03-08",
      startTime: "02:30",
    },
  },
};

export const EndsBeforeItStarts: Story = {
  args: { value: { ...meta.args.value, endDate: "2026-09-01" } },
};
