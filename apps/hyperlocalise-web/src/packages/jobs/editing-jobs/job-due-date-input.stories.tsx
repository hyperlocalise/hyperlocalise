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
import { fn } from "storybook/test";

import { JobDueDateInput } from "./job-due-date-input";

const meta = {
  title: "Packages/Jobs/Editing jobs/Job Due Date Input",
  component: JobDueDateInput,
  tags: ["autodocs"],
  args: { dueAt: "2099-06-20T12:00:00.000Z", onSave: fn(), onClear: fn() },
} satisfies Meta<typeof JobDueDateInput>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The date opens a calendar. */
export const Default: Story = {};

/** In a side panel, where the date has no label beside it. */
export const Pill: Story = { args: { appearance: "pill" } };

/** No date yet. */
export const Empty: Story = { args: { appearance: "pill", dueAt: null } };
