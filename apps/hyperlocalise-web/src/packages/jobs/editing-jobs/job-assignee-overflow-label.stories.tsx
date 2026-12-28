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

import { JobAssigneeOverflowLabel } from "./job-assignee-overflow-label";

const meta = {
  title: "Packages/Jobs/Editing jobs/Job Assignee Overflow Label",
  component: JobAssigneeOverflowLabel,
  tags: ["autodocs"],
  args: { labels: ["Mina Chen", "Otto Berg", "Lena Ruiz"], emptyLabel: "Unassigned" },
} satisfies Meta<typeof JobAssigneeOverflowLabel>;

export default meta;

/** The first name, and how many more. The tooltip has them all. */
export const Default: StoryObj<typeof meta> = {};
