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

import {
  hyperlabAudienceUsage,
  hyperlabFlagUsage,
} from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import { renderNamedLink } from "@/packages/hyperlab/showing-pages/loaded.fixture";

import { AudienceUsageTable } from "./audience-usage-table";

const meta = {
  title: "Packages/Hyperlab/Tracking usage/AudienceUsageTable",
  component: AudienceUsageTable,
  tags: ["autodocs"],
  args: { experiments: hyperlabAudienceUsage.experiments, renderExperimentLink: renderNamedLink },
} satisfies Meta<typeof AudienceUsageTable>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Japan checkout headline" })).toBeInTheDocument();
  },
};

export const OnlySomeVersions: Story = {
  args: { experiments: hyperlabFlagUsage.experiments },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/new-headline/)).toBeInTheDocument();
  },
};
