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
import { expect, fn } from "storybook/test";

import { liveDistribution } from "@/packages/releases/browsing-distributions/distribution.fixture";
import { ReleasesLoadingRows } from "@/packages/releases/browsing-distributions/releases-states";

import { ReleaseComparison, ReleaseNotFound } from "./release-comparison";
import { comparisonFixture } from "./release-comparisons.fixture";

const meta = {
  title: "Packages/Releases/Comparing releases/Comparison",
  component: ReleaseComparison,
  args: {
    distribution: liveDistribution,
    comparison: comparisonFixture,
    instead: null,
    onBack: fn(),
  },
} satisfies Meta<typeof ReleaseComparison>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("maintenant", { selector: "ins" })).toBeInTheDocument();
    await expect(canvas.getAllByText("Not published")).toHaveLength(2);
  },
};

export const FilesMissing: Story = {
  args: { comparison: { ...comparisonFixture, missingSequences: [23], diff: null } },
};

export const Loading: Story = {
  args: { comparison: undefined, instead: <ReleasesLoadingRows /> },
};

export const NotFound: Story = { render: ({ onBack }) => <ReleaseNotFound onBack={onBack} /> };
