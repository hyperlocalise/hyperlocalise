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

import { JobUrgentBadge, UrgentBadge } from "./urgent-badge";

const meta = {
  title: "Packages/Jobs/Tracking jobs/Urgent Badge",
  component: JobUrgentBadge,
} satisfies Meta<typeof JobUrgentBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WholeJob: Story = { args: { job: { status: "waiting_for_review", urgent: true } } };

export const SomeFiles: Story = {
  args: { job: { status: "waiting_for_review", urgent: false, urgentFileCount: 2 } },
};

/** On a file inside a job. */
export const OneFile: Story = { args: WholeJob.args, render: () => <UrgentBadge /> };
