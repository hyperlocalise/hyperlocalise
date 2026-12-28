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

import { HyperlabAllocationBar } from "./allocation-bar";

const meta = {
  title: "Packages/Hyperlab/Splitting traffic/AllocationBar",
  component: HyperlabAllocationBar,
  tags: ["autodocs"],
  args: {
    rolloutPercentage: 10000,
    variants: [
      { key: "control", isControl: true, rolloutPercentage: 5000 },
      { key: "new-headline", isControl: false, rolloutPercentage: 5000 },
    ],
  },
} satisfies Meta<typeof HyperlabAllocationBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The rest of the audience sees no version. */
export const PartOfTheTraffic: Story = { args: { rolloutPercentage: 4000 } };

export const FourVersions: Story = {
  args: {
    variants: [
      { key: "control", isControl: true, rolloutPercentage: 2500 },
      { key: "short-headline", isControl: false, rolloutPercentage: 2500 },
      { key: "long-headline", isControl: false, rolloutPercentage: 2500 },
      { key: "question", isControl: false, rolloutPercentage: 2500 },
    ],
  },
};
