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

import { reportsToday } from "@/packages/reports/filtering-reports/report-settings.fixture";

import { TimeEntryFields } from "./time-entry-fields";

const meta = {
  title: "Packages/Reports/Logging time/Time Entry Fields",
  component: TimeEntryFields,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    workDate: "2026-10-20",
    today: reportsToday,
    time: "2h 30m",
    note: "",
    disabled: false,
    onWorkDateChange: () => undefined,
    onTimeChange: () => undefined,
    onNoteChange: () => undefined,
  },
} satisfies Meta<typeof TimeEntryFields>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The day, the time and a note. */
export const Default: Story = {};

/** The time couldn't be read. */
export const WrongTime: Story = { args: { time: "soon", timeError: "Enter a time like 1h 30m." } };
