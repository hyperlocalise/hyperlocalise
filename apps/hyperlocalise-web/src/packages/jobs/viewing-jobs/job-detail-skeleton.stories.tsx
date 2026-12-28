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

import { JobDetailSkeleton } from "./job-detail-skeleton";

const meta = {
  title: "Packages/Jobs/Viewing jobs/Job Detail Skeleton",
  component: JobDetailSkeleton,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof JobDetailSkeleton>;

export default meta;

/** The job page while its job loads. */
export const Default: StoryObj<typeof meta> = {};
