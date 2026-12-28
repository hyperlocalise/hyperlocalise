"use client";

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

import { JobTmsComments } from "./job-tms-comments";

const meta = {
  title: "Packages/Jobs/Viewing jobs/Job Tms Comments",
  component: JobTmsComments,
  tags: ["autodocs"],
  args: {
    comments: [
      {
        id: "1",
        userId: "1204",
        text: "Please preserve the product name casing.",
        createdAt: "2026-12-20T09:00:00.000Z",
        timeSpentSeconds: null,
      },
      {
        id: "2",
        userId: "77",
        text: "Done.\nThe footer needed a shorter label.",
        createdAt: "2026-12-21T14:30:00.000Z",
        timeSpentSeconds: 5400,
      },
    ],
  },
} satisfies Meta<typeof JobTmsComments>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Loading: Story = { args: { comments: [], isLoading: true } };

export const NotLoaded: Story = { args: { comments: [], loadFailed: true } };

export const Empty: Story = { args: { comments: [] } };
