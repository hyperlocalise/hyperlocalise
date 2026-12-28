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

import { EditTimeDialog } from "./edit-time-dialog";

const failedSave = (): Promise<never> =>
  Promise.reject(new Error("The server took too long to answer."));

const meta = {
  title: "Packages/Reports/Logging time/Edit Time Dialog",
  component: EditTimeDialog,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    entry: {
      id: "time_mina",
      workDate: "2026-10-20",
      minutes: 150,
      note: "Checked UI length limits",
    },
    today: reportsToday,
    onSave: () => Promise.resolve(),
    onDelete: (): Promise<unknown> => Promise.resolve(),
    onSaved: () => undefined,
    onClose: () => undefined,
  },
} satisfies Meta<typeof EditTimeDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Changes or deletes logged time. */
export const Default: Story = {};

/** Delete it to see what a failure looks like. */
export const DeleteFails: Story = {
  args: { onDelete: failedSave },
};
