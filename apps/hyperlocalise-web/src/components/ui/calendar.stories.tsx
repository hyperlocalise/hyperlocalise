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
import { useState, type ComponentProps } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import { Calendar } from "./calendar";

// Fixed days, so the stories look the same on any date.
const month = { defaultMonth: "2026-11-01", today: "2026-11-12" };

type SingleProps = Extract<ComponentProps<typeof Calendar>, { mode?: "single" }>;

function SingleCalendar(props: Omit<SingleProps, "mode" | "value" | "onValueChange">) {
  const [value, setValue] = useState<string | null>("2026-11-18");
  return <Calendar {...month} {...props} value={value} onValueChange={setValue} />;
}

function RangeCalendar() {
  const [value, setValue] = useState<[from: string, to: string]>(["2026-11-09", "2026-11-20"]);
  return <Calendar {...month} mode="range" months={2} value={value} onValueChange={setValue} />;
}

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

/** The arrow keys move by day, and Enter picks one. */
export const Single: Story = {
  render: () => <SingleCalendar />,
  play: async ({ canvas, userEvent }) => {
    const selected = canvas.getByRole("gridcell", { selected: true });
    await expect(selected).toHaveTextContent("18");
    selected.focus();
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await expect(canvas.getByRole("gridcell", { selected: true })).toHaveTextContent("25");
  },
};

export const Range: Story = {
  render: () => <RangeCalendar />,
};

export const DisabledDays: Story = {
  render: () => <SingleCalendar min="2026-11-12" max="2026-11-30" />,
  play: async ({ canvasElement }) => {
    await expect(
      canvasElement.querySelectorAll("[data-disabled]:not([data-outside])").length,
    ).toBeGreaterThanOrEqual(11);
  },
};
